/**
 * Post: Self-hosted camera AI with Ollama, Moondream and LLaVA
 *
 * What SafeOS's optional server runs and how it starts, the message a frame
 * must arrive in, what the server checks and keeps and for how long, the two
 * vision models it asks through Ollama, the cloud providers it tries when
 * Ollama is down, how an alert goes out, and which pages may call it. It also
 * says what the Motion and sound page sends at the commit described, which the
 * server refuses. Numbers in sentences are read through app/how-it-works/numbers;
 * quoted code is the code at the commit app/how-it-works/code names.
 *
 * @module app/blog/posts/self-hosted-camera-ai-ollama
 */

import Link from 'next/link';
import { Code, Out } from '@/app/how-it-works/code';
import { Flow, type FlowSpec } from '@/app/how-it-works/diagrams';
import { N } from '@/app/how-it-works/numbers';
import { Excerpt, type PostEntry } from './parts';

const SLUG = 'self-hosted-camera-ai-ollama';
const TITLE = 'Self-hosted camera AI with Ollama, Moondream and LLaVA';

const DOCKER_FIREWALL = 'https://docs.docker.com/engine/network/packet-filtering-firewalls/#docker-and-ufw';
const SHARP_CONSTRUCTOR = 'https://unpkg.com/sharp@0.33.5/lib/constructor.js';
const OLLAMA_API = 'https://github.com/ollama/ollama/blob/main/docs/api.md';
const OLLAMA_MOONDREAM = 'https://ollama.com/library/moondream';
const OLLAMA_LLAVA = 'https://ollama.com/library/llava';
const MOONDREAM = 'https://huggingface.co/vikhyatk/moondream2';
const LLAVA = 'https://github.com/haotian-liu/LLaVA';
const CORS_README = 'https://unpkg.com/cors@2.8.5/README.md';
const MDN_CORS = 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS';

/** The server's path for a frame that arrives in the shape it reads. */
const SERVER_PATH: FlowSpec = {
  id: 'post-server-path',
  title: 'A frame through the SafeOS server',
  summary:
    'A frame that names a stream its sender owns is decoded, kept for a limited time, queued when its readings are high, read by Moondream and then LLaVA, and can raise an alert.',
  steps: [
    { text: 'A client with a session sends a frame message that names an active stream it owns.', check: true },
    { text: 'The server refuses anything that is not one JPEG, PNG or WebP within its size and pixel limits.' },
    { text: `It keeps the frame ${N.serverBufferMinutes} minutes, then deletes it.` },
    {
      text: `Motion ${N.serverQueueMotion} or more, or sound ${N.serverQueueSound} or more? Then it queues the frame.`,
      check: true,
    },
    { text: 'Moondream looks first; when it reports a concern, llava:7b looks closer.' },
    { text: 'If Ollama is down or fails and a cloud key is set: OpenRouter, then OpenAI, then Anthropic.' },
    { text: 'A result of medium or higher becomes an alert, sent by the channels its owner set up.' },
  ],
};

export const post: PostEntry = {
  slug: SLUG,
  title: TITLE,
  description:
    'What SafeOS’s optional server runs, the message a frame must arrive in, how long it keeps one, how Moondream and LLaVA read it through Ollama, and when a cloud provider sees it.',
  date: 'November 28, 2026',
  author: 'Frame.dev Team',
  readTime: '11 min read',
  tags: ['ollama', 'self-hosted', 'computer-vision', 'docker'],
  content: (
    <>
      <p className="lead">
        SafeOS has an optional server you run on your own machine with Docker. It takes camera frames over a
        WebSocket, keeps each one for {N.serverBufferMinutes} minutes, and asks two vision models about them through
        Ollama: Moondream first, then <code>llava:7b</code> when Moondream reports a concern. This post follows a
        frame through the server’s code, and says where the web app’s side of that path stops at the commit it
        describes.
      </p>

      <p>
        The short version, beside the rest of SafeOS, is the server section of{' '}
        <Link href="/how-it-works/#server">how SafeOS watches a room in your browser</Link>. The path, from the message
        the server reads:
      </p>

      <Flow spec={SERVER_PATH} />

      <h2>What the server runs, and how to start it</h2>

      <p>
        The server is TypeScript on Node.js 20, run from its sources by <code>tsx</code> inside an Alpine image (
        <Code file="Dockerfile" from={18} to={21} />, <Code file="Dockerfile" from={36} to={53} />). It is Express for
        HTTP, <code>ws</code> for the WebSocket, <code>cors</code> for the origin check and <code>sharp</code> for
        decoding pictures (<Code file="src/api/server.ts" from={9} to={14} />), and it keeps its records in SQLite
        through <code>@framers/sql-storage-adapter</code>, trying better-sqlite3 first and sql.js after it (
        <Code file="src/db/index.ts" from={51} to={55} />). The compose file at the repository’s root starts it:
      </p>

      <Excerpt file="docker-compose.yml" from={1} to={17}>{`# SafeOS Guardian - full local stack.
#
#   cp .env.example .env        # optional: fill in only the keys you want
#   docker compose up -d --build
#
# Startup order is enforced by health/completion gates:
#   ollama (healthy) -> ollama-pull (models cached) -> api (healthy) -> ui
#
# NVIDIA GPU:  docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
# With Redis:  docker compose --profile with-redis up -d --build
#
# Values written as \${VAR:-default} are read from ./.env automatically.
#
# This stack is for one machine. The UI, the API and Ollama are published on
# 127.0.0.1 only (open http://localhost:3000 on the same machine); Redis is
# not published. To serve other machines, use docker-compose.prod.yml, where
# only the Caddy proxy is published (docs/DEPLOYMENT.md).`}</Excerpt>

      <p>
        The order is held by health checks. Ollama starts first; a one-shot container then pulls the models named in{' '}
        <code>OLLAMA_MODELS</code>, <code>moondream</code> and <code>llava:7b</code> unless you set others, into a
        volume that keeps them between restarts (<Code file="docker-compose.yml" from={50} to={73} />); the API waits
        for that container to finish, and the web app waits for the API. Ollama lists the two models at{' '}
        {N.moondreamGB} GB and {N.llavaGB} GB (<Out href={OLLAMA_MOONDREAM}>moondream</Out>,{' '}
        <Out href={OLLAMA_LLAVA}>llava</Out>), so the first start downloads both before the API comes up.
      </p>

      <p>
        Each published port is bound to 127.0.0.1: the web app on 3000, the API on 3001 and Ollama on 11434 (
        <Code file="docker-compose.yml" from={29} to={33} />, <Code file="docker-compose.yml" from={85} to={86} />,{' '}
        <Code file="docker-compose.yml" from={148} to={149} />). Redis starts only with the <code>with-redis</code>{' '}
        profile and is never published (<Code file="docker-compose.yml" from={156} to={178} />). Loopback matters with
        Docker in particular: Docker’s own documentation says traffic to a published port is routed “before the
        firewall rules can be applied, effectively ignoring your firewall configuration” for ufw (
        <Out href={DOCKER_FIREWALL}>Docker, Packet filtering and firewalls</Out>). So a CI job resolves every compose
        file in the repository and fails one that publishes a port beyond loopback, except the Caddy proxy of the
        production file, and checks that its own reject fixtures fail (
        <Code file="scripts/check-compose-ports.sh" from={1} to={10} />,{' '}
        <Code file=".github/workflows/ci.yml" from={413} to={441} />). To serve other machines, the production compose
        file publishes only that proxy.
      </p>

      <p>
        You do not have to build anything: every push to master that touches code builds{' '}
        <code>safeos-api</code> and <code>safeos-ui</code> for linux/amd64 and linux/arm64 and pushes them to
        ghcr.io, so a 64-bit Raspberry Pi pulls the same tags as a PC (
        <Code file=".github/workflows/docker-publish.yml" from={1} to={10} />,{' '}
        <Code file=".github/workflows/docker-publish.yml" from={93} to={100} />).
      </p>

      <h2>What the browser sends, and when</h2>

      <p>
        In the web app, only the Motion and sound page opens the server’s WebSocket to send frames (
        <Code file="~/src/app/monitor/page.tsx" from={380} to={387} />); People and Wildlife send it nothing. The
        page connects only when a server address is saved in this browser and the server has given it a session (
        <Code file="~/src/lib/env.ts" from={55} to={57} />, <Code file="~/src/lib/websocket.ts" from={95} to={106} />
        ), and its first message is that session’s token (<Code file="~/src/lib/websocket.ts" from={120} to={122} />
        ). The server closes a connection that sends anything else first, or nothing within five seconds (
        <Code file="src/api/server.ts" from={271} to={271} />, <Code file="src/api/server.ts" from={296} to={303} />).
      </p>

      <p>
        With the processing mode on Settings, Models set to anything but Local instant, the camera part of the page
        checks once each analysis interval, at least {N.shortestIntervalMs} ms apart, whether a check is over its line,
        and only then encodes a frame (<Code file="~/src/app/monitor/page.tsx" from={1650} to={1650} />):
      </p>

      <Excerpt file="~/src/components/CameraFeed.tsx" from={570} to={587}>{`// Only send frames when there's significant activity
if (motion < motionGateThreshold && audio < audioGateThreshold && !pixelTriggered) {
  return;
}

// Capture and send frame
if (canvasRef.current && onFrameRef.current) {
  const imageData = canvasRef.current.toDataURL('image/jpeg', 0.7);
  onFrameRef.current({
    imageData,
    motionScore: motion,
    audioLevel: audio,
    timestamp: Date.now(),
    hasCrying: crying,
    pixelChangePercent: lastPixelResultRef.current?.difference,
    pixelChangedPixelCount: lastPixelResultRef.current?.changedPixelCount,
    pixelTriggeredBy: lastPixelResultRef.current?.triggeredBy,
  });`}</Excerpt>

      <p>
        The frame is the page’s canvas as a JPEG at quality {N.serverFrameQuality}, with the motion and sound readings
        beside it. The default setting, {N.defaultPresetName}, uses the Hybrid mode and an interval of{' '}
        {N.analysisIntervalS} s, so saving a server address is enough to start (
        <Code file="~/src/stores/settings-store.ts" from={342} to={359} />,{' '}
        <Code file="~/src/stores/settings-store.ts" from={685} to={685} />). The page then sends it like this:
      </p>

      <Excerpt file="~/src/app/monitor/page.tsx" from={748} to={760}>{`const handleFrame = (data: { imageData: string; motionScore: number; audioLevel: number }) => {
  if (!isStreaming || !captureRequestedRef.current || !serverRequestedRef.current || !wsConnected ||
    useSettingsStore.getState().globalSettings.processingMode === 'local') return;

  sendMessage({
    type: 'frame',
    payload: {
      frame: data.imageData,
      motionScore: data.motionScore,
      audioLevel: data.audioLevel,
    },
  });
};`}</Excerpt>

      <p>Before the server reads a frame message at all, it checks the stream the message names:</p>

      <Excerpt file="src/api/server.ts" from={408} to={414}>{`private async handleWSMessage(client: WSClient, message: WSMessage): Promise<void> {
  if (['join_stream', 'frame', 'audio_level', 'offer', 'answer', 'ice-candidate'].includes(message.type)) {
    if (!await this.ownsStream(client, message.streamId)) {
      this.streamForbidden(client);
      return;
    }
  }`}</Excerpt>

      <p>
        Those two do not meet at this commit. The page’s message carries no <code>streamId</code>, and its picture is
        under <code>frame</code> where the server reads <code>imageData</code> (
        <Code file="src/api/server.ts" from={511} to={516} />). The page never creates a stream on the server: it sends
        a <code>start-stream</code> message, which the server’s message switch has no case for (
        <Code file="~/src/app/monitor/page.tsx" from={727} to={735} />,{' '}
        <Code file="src/api/server.ts" from={480} to={481} />), and nothing in the web app calls{' '}
        <code>POST /api/streams</code>. So the server answers each frame with <code>STREAM_FORBIDDEN</code>, “Stream
        unavailable”, and keeps none of them. The web app’s WebSocket hook holds a <code>sendFrame</code> that sends
        the shape the server reads (<Code file="~/src/lib/websocket.ts" from={227} to={246} />), and the monitor does not
        call it. The server’s own tests create a stream with <code>POST /api/streams</code> and send frames in that
        shape (<Code file="tests/integration/server-hardening.test.ts" from={39} to={39} />,{' '}
        <Code file="tests/integration/server-hardening.test.ts" from={103} to={104} />). Everything below is what
        happens to a frame that arrives that way, from the web app once it sends that shape or from a client of your
        own.
      </p>

      <h2>What the server checks, and how long it keeps a frame</h2>

      <p>
        Each profile gets {N.serverFramesPerMinute} frame attempts a minute, shared by all its sockets and counted
        before any decoding, so a second connection buys no more (
        <Code file="src/api/server.ts" from={491} to={509} />). The picture may come as a data URL or as plain base64,
        and must be canonical base64 of at most {N.serverFrameMiB} MiB (
        <Code file="src/api/server.ts" from={511} to={531} />). At most two pictures decode at once in the whole process,
        and a third gets “Frame decoder busy” (<Code file="src/api/server.ts" from={532} to={538} />). Then sharp decodes
        it:
      </p>

      <Excerpt file="src/api/server.ts" from={539} to={554}>{`try {
  if (bytes.toString('base64') !== imageData) throw new Error('Invalid base64');
  const image = sharp(bytes, { limitInputPixels: MAX_FRAME_PIXELS, failOn: 'warning' });
  const metadata = await image.metadata();
  if (!['jpeg', 'png', 'webp'].includes(metadata.format || '') || (metadata.pages || 1) !== 1) {
    throw new Error('Unsupported image');
  }
  // Statistics scan the decoded pixels without returning a full bitmap
  // to JavaScript. Metadata alone cannot establish image integrity.
  await image.stats();
} catch {
  this.frameError(client, 'INVALID_FRAME');
  return;
} finally {
  activeFrameDecodes--;
}`}</Excerpt>

      <p>
        <code>limitInputPixels</code> stops sharp before it processes a picture with more pixels than the limit, here{' '}
        {N.serverFrameMegapixels} million, and <code>failOn: &apos;warning&apos;</code> is the most sensitive of its
        four levels for invalid pixel data (<Out href={SHARP_CONSTRUCTOR}>sharp’s constructor documentation</Out>). The
        format must be JPEG, PNG or WebP, with one page, and <code>stats()</code> reads every decoded pixel, because a
        file’s header alone says nothing about the rest of it. Anything that fails gets one error, “Use a decodable JPEG,
        PNG or WebP up to 2 MiB and 16 megapixels” (<Code file="src/api/server.ts" from={485} to={489} />), and is not
        kept.
      </p>

      <p>
        The server checks the session and the stream once more after the decode, since a decode takes time, and only
        then writes the frame into the <code>frame_buffer</code> table with its two readings (
        <Code file="src/api/server.ts" from={555} to={571} />). That table is a buffer of {N.serverBufferMinutes}{' '}
        minutes. Once when the server starts, and every second after, it runs:
      </p>

      <Excerpt file="src/db/index.ts" from={444} to={448}>{`export async function cleanupOldFrames(db: Database): Promise<void> {
  const threshold = new Date(Date.now() - BUFFER_MINUTES * 60 * 1000).toISOString();

  await db.run('DELETE FROM frame_buffer WHERE created_at <= ?', [threshold]);
}`}</Excerpt>

      <p>
        <code>BUFFER_MINUTES</code> is {N.serverBufferMinutes} (<Code file="src/db/index.ts" from={26} to={26} />;{' '}
        <Code file="src/api/server.ts" from={688} to={698} />). A queued job reads its frame back only while it is
        younger than that, so a job that waited longer finds nothing and stops (
        <Code file="src/queues/analysis-queue.ts" from={255} to={263} />). What outlives the frame is what was learned
        from it: the analysis result, with the model’s description, and any alert.
      </p>

      <p>
        Not every kept frame is read by a model. The server queues a frame when its motion reading is{' '}
        {N.serverQueueMotion} or more or its sound reading {N.serverQueueSound} or more, and gives a frame with motion
        over 50 the higher priority (<Code file="src/api/server.ts" from={573} to={592} />). It runs{' '}
        {N.serverAnalysesAtOnce} analyses at once and gives each job three tries (
        <Code file="src/queues/analysis-queue.ts" from={55} to={58} />,{' '}
        <Code file="src/queues/analysis-queue.ts" from={224} to={239} />).
      </p>

      <h2>A first look, then a closer one</h2>

      <p>Each job asks Ollama whether it is up, then:</p>

      <Excerpt file="src/queues/analysis-queue.ts" from={274} to={293}>{`if (ollamaAvailable) {
  // Local analysis with Ollama
  try {
    // Step 1: Quick triage with Moondream
    const triageResult = await this.ollamaClient.triage(
      imageData,
      TRIAGE_PROMPTS[scenario]
    );
    modelUsed = 'moondream';

    const triageConcern = this.parseConcernLevel(triageResult);

    // Step 2: If concern detected, do detailed analysis with LLaVA
    if (triageConcern !== 'none') {
      const analysisResult = await this.ollamaClient.analyze(
        imageData,
        ANALYSIS_PROMPTS[scenario]
      );
      modelUsed = 'llava:7b';
`}</Excerpt>

      <p>
        Moondream, the small model, answers a short prompt chosen by the stream’s scenario that ends by asking for a
        concern level from none to critical. Only when its answer is not “none” does <code>llava:7b</code> get the frame
        with a longer prompt (<Code file="src/queues/analysis-queue.ts" from={63} to={67} />). Both calls go to
        Ollama’s <code>/api/generate</code> at <code>OLLAMA_HOST</code>, <code>http://localhost:11434</code> unless set
        otherwise, with the frame as base64 in <code>images</code>, <code>stream: false</code>, a temperature of 0.2,
        at most 500 tokens and a two-minute timeout (<Code file="src/lib/ollama/client.ts" from={43} to={49} />,{' '}
        <Code file="src/lib/ollama/client.ts" from={199} to={245} />). Ollama’s API takes <code>images</code> as “a list
        of base64-encoded images (for multimodal models such as <code>llava</code>)”, and with <code>stream</code>{' '}
        false it returns one response object rather than a stream of them (<Out href={OLLAMA_API}>Ollama API</Out>).
      </p>

      <p>
        A result of medium, high or critical becomes an alert; none and low are stored as results and go no further (
        <Code file="src/queues/analysis-queue.ts" from={363} to={365} />). Nothing measures how often either model’s
        answer is right.
      </p>

      <p>
        Moondream is under the Apache License 2.0, as its makers list it (
        <Out href={MOONDREAM}>moondream2</Out>), and LLaVA’s makers add usage notices for its training data and base
        model (<Out href={LLAVA}>LLaVA</Out>). Ollama pulls both on your own server.
      </p>

      <h2>When Ollama is down</h2>

      <p>
        When Ollama does not answer its health check, or the local analysis throws, the job goes to the cloud
        fallback instead (<Code file="src/queues/analysis-queue.ts" from={316} to={323} />):
      </p>

      <Excerpt file="src/lib/analysis/cloud-fallback.ts" from={77} to={105}>{`const openrouter = getOpenRouterClient();
if (openrouter) {
  try {
    return await analyzeWithOpenRouter(openrouter, imageBase64, prompt);
  } catch (error) {
    console.warn('OpenRouter analysis failed, trying OpenAI:', error);
  }
}

const openai = getOpenAIClient();
if (openai) {
  try {
    return await analyzeWithOpenAI(openai, imageBase64, prompt);
  } catch (error) {
    console.warn('OpenAI analysis failed, trying Anthropic:', error);
  }
}

const anthropic = getAnthropicClient();
if (anthropic) {
  try {
    return await analyzeWithAnthropic(anthropic, imageBase64, prompt);
  } catch (error) {
    console.error('Anthropic analysis failed:', error);
    throw error;
  }
}

throw new Error('No cloud LLM providers available');`}</Excerpt>

      <p>
        Each provider is tried only when its key is set in the server’s environment (
        <Code file="src/lib/analysis/cloud-fallback.ts" from={39} to={61} />,{' '}
        <Code file="docker-compose.yml" from={100} to={103} />). With no key set, the job fails and is retried, and no
        frame goes anywhere. With a key set, the frame goes to the first provider the server has a key for and, if
        that one fails, to the next, and whoever runs that provider receives it. Leave the three keys empty to keep
        every frame on the machine that runs the server.
      </p>

      <h2>How an alert goes out</h2>

      <p>
        An alert is saved against the stream’s owner, and its channels depend on its severity: medium goes to browser
        push, Telegram and email, and high and critical add SMS (
        <Code file="src/lib/alerts/notification-manager.ts" from={67} to={73} />). Three rules hold it back:
      </p>

      <ul>
        <li>
          Quiet hours hold low and medium alerts only, and only with a saved time zone, so a high or critical alert is
          sent at any hour (<Code file="src/lib/alerts/notification-manager.ts" from={80} to={93} />).
        </li>
        <li>
          A cooldown of {N.serverCooldownMinutes} minutes: an alert is not sent while the same stream has an
          unacknowledged alert of the same or a higher severity that was raised in that time and delivered. A delivery that failed
          or is still pending starts no cooldown (
          <Code file="src/queues/analysis-queue.ts" from={490} to={505} />).
        </li>
        <li>
          At most 32 deliveries run at once in the process, and a critical alert passes that limit (
          <Code file="src/queues/analysis-queue.ts" from={59} to={61} />,{' '}
          <Code file="src/queues/analysis-queue.ts" from={474} to={476} />).
        </li>
      </ul>

      <p>
        Each channel has 15 seconds, and a slow one never holds up another (
        <Code file="src/lib/alerts/notification-manager.ts" from={148} to={163} />). The keys for Twilio, Telegram,
        Resend and web push are optional environment variables of the API container (
        <Code file="docker-compose.yml" from={104} to={118} />).
      </p>

      <h2>Which pages may call it</h2>

      <p>
        The HTTP side answers browser pages from a list of origins. With <code>SAFEOS_ALLOWED_ORIGINS</code> empty, the
        list is safeos.sh, the phone app shells and plain http on localhost, 127.0.0.1 and [::1] at any port; set it, and
        only the origins it names are allowed:
      </p>

      <Excerpt file="src/api/server.ts" from={117} to={133}>{`function allowedOrigins(value: string | undefined): (origin: string) => boolean {
  const entries = (value ?? '').split(',').map((origin) => origin.trim().replace(/\\/+$/, '')).filter(Boolean);
  const listed = entries.map(asBrowserSendsIt);
  const notOrigins = entries.filter((origin) => !AN_ORIGIN.test(origin.toLowerCase()));
  if (notOrigins.length) {
    console.warn(
      \`SAFEOS_ALLOWED_ORIGINS: \${notOrigins.map((origin) => \`"\${origin}"\`).join(', ')} \` +
        'can never be allowed: an origin is a scheme and a host, with a port if any, such as https://safeos.example.com'
    );
  }
  if (listed.length) {
    const allowed = new Set(listed);
    return (origin) => allowed.has(origin);
  }
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  return (origin) => allowed.has(origin) || LOCAL_DEVELOPMENT_ORIGIN.test(origin);
}`}</Excerpt>

      <p>
        Each entry is compared as a browser sends it, in small letters and without the default port, and an entry that
        is not an origin is reported when the server starts (
        <Code file="src/api/server.ts" from={85} to={115} />). The function goes to the <code>cors</code> middleware as
        its <code>origin</code> option, whose callback takes an error and a yes or no (
        <Code file="src/api/server.ts" from={195} to={198} />; <Out href={CORS_README}>cors README</Out>). An answer to
        any other page carries no <code>Access-Control-Allow-Origin</code> header, and a browser shares a cross-origin
        response with a page’s script only when the server opts in with that header (
        <Out href={MDN_CORS}>MDN on CORS</Out>). The WebSocket reads no origin; it rests on the session token, which a
        browser sends as its first message and a native client may send in a header (
        <Code file="src/api/server.ts" from={272} to={300} />).
      </p>

      <h2>What to keep in mind</h2>

      <ul>
        <li>
          At this commit the Motion and sound page’s frames do not reach the server’s buffer, as the second section
          shows.
        </li>
        <li>
          A frame stays {N.serverBufferMinutes} minutes. Its analysis, the model’s description and any alert stay after
          it.
        </li>
        <li>With a cloud key set, frames can reach that cloud provider.</li>
        <li>Nothing measures the server models’ answers or how long they take.</li>
      </ul>

      <p>
        SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the
        camera, so stay within reach.
      </p>

      <p>
        Next: <Link href="/blog/playwright-fake-camera-ci/">Playwright fake camera: testing a webcam app in CI</Link>, how
        the web app’s camera paths are walked in a browser on every pull request, and what those walks leave out.
      </p>

      <p className="text-sm text-slate-400">
        Docker and the Docker logo are trademarks or registered trademarks of Docker, Inc. in the United States and/or
        other countries. Ollama, OpenRouter, OpenAI, Anthropic, Telegram, Twilio, Resend, GitHub and Raspberry Pi are
        named to describe what SafeOS works with. Product names belong to their owners; SafeOS is not affiliated with
        them.
      </p>
    </>
  ),
};
