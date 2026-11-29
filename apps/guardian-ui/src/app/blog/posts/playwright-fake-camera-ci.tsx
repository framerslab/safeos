/**
 * Post: Playwright fake camera: testing a webcam app in CI
 *
 * How SafeOS's web app is walked in a browser on GitHub's runners: a CC0
 * clip turned into Chromium's fake camera and microphone, a canvas handed to
 * the page in place of getUserMedia, the Lost and Found walks and probe,
 * measurements with the processor slowed through the DevTools protocol, a
 * test that holds the public pages' words to the code, contrast read from
 * screenshots' pixels, the checks around each deploy, and what no test covers.
 *
 * This post was read at a later commit than How it works: the workflows and
 * scripts it quotes changed after that page's commit, so its code links and
 * quoted lines are pinned to its own commit, AT, below.
 *
 * @module app/blog/posts/playwright-fake-camera-ci
 */

import Link from 'next/link';
import { REPOSITORY, Out } from '@/app/how-it-works/code';
import { D6, Flow } from '@/app/how-it-works/diagrams';
import { N, listOf } from '@/app/how-it-works/numbers';
import type { PostEntry } from './parts';

const SLUG = 'playwright-fake-camera-ci';
const TITLE = 'Playwright fake camera: testing a webcam app in CI';

/** The commit this post's words and line numbers were read at. */
const AT = '19a286c6e0701e14e4e421df3d034037f7108842';

/** A file, or lines of it, at this post's commit: "~/" is the web app's folder. */
function at(file: string, from?: number, to?: number): string {
  const path = file.startsWith('~/') ? 'apps/guardian-ui/' + file.slice(2) : file;
  const lines = from === undefined ? '' : to === undefined || to === from ? `#L${from}` : `#L${from}-L${to}`;
  return `${REPOSITORY}/blob/${AT}/${path}${lines}`;
}

/** A file's name in code type, linked to its lines at this post's commit. */
function Code({ file, from, to }: { file: string; from?: number; to?: number }) {
  return (
    <a href={at(file, from, to)} target="_blank" rel="noopener noreferrer">
      <code>{file.split('/').pop()}</code>
    </a>
  );
}

/** Lines of a file, quoted as they stand at this post's commit, with the link that opens them there. */
function Excerpt({ file, from, to, children }: { file: string; from: number; to: number; children: string }) {
  return (
    <figure className="my-6">
      <pre className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 font-mono text-sm text-slate-200 overflow-x-auto">
        <code>{children}</code>
      </pre>
      <figcaption className="mt-2 text-sm text-slate-400">
        <a href={at(file, from, to)} target="_blank" rel="noopener noreferrer">
          <code>{file.split('/').pop()}</code>, lines {from}&ndash;{to}
        </a>{' '}
        at commit <code>{AT.slice(0, 7)}</code>
      </figcaption>
    </figure>
  );
}

const CHROMIUM_MEDIA_SWITCHES = 'https://chromium.googlesource.com/chromium/src/+/main/media/base/media_switches.cc';
const CHROMIUM_CONTENT_SWITCHES = 'https://chromium.googlesource.com/chromium/src/+/main/content/public/common/content_switches.cc';
const MDN_CAPTURE_STREAM = 'https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream';
const PW_GRANT = 'https://playwright.dev/docs/api/class-browsercontext#browser-context-grant-permissions';
const PW_FIREFOX_GRANTS =
  'https://github.com/microsoft/playwright/blob/v1.57.0/packages/playwright-core/src/server/firefox/ffBrowser.ts#L303-L316';
const PW_CDP = 'https://playwright.dev/docs/api/class-browsercontext#browser-context-new-cdp-session';
const PW_ROUTE_WS = 'https://playwright.dev/docs/api/class-page#page-route-web-socket';
const CDP_THROTTLE = 'https://chromedevtools.github.io/devtools-protocol/tot/Emulation/#method-setCPUThrottlingRate';
const WCAG = 'https://www.w3.org/TR/WCAG22/';
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';

export const post: PostEntry = {
  slug: SLUG,
  title: TITLE,
  description:
    'How SafeOS feeds Chromium’s fake camera and microphone a CC0 clip in CI, hands the page a canvas in place of getUserMedia, slows the processor with CDP, and what no test covers.',
  date: 'November 28, 2026',
  author: 'Frame.dev Team',
  readTime: '10 min read',
  tags: ['playwright', 'testing', 'getusermedia', 'github-actions'],
  content: (
    <>
      <p className="lead">
        SafeOS’s web app reads a camera and a microphone, so its tests need both on GitHub’s runners, which have
        neither. On every pull request, Chromium plays a committed clip as its camera and microphone, the pages run their
        own camera code against it, and the walks check what a person would see. This post shows the flags, the
        stand-ins and the measurements, and ends with what no test covers.
      </p>

      <p>
        The short version, beside the rest of SafeOS, is the last section of{' '}
        <Link href="/how-it-works/#built-and-tested">how SafeOS watches a room in your browser</Link>. The path from a
        pull request to the live site:
      </p>

      <Flow spec={D6} />

      <h2>A CC0 clip as the camera and the microphone</h2>

      <p>
        The repository holds one sample clip, 28.2 seconds of a kitten grooming itself at 640 by 480 and 15 frames a
        second, with a separate recording of a dog out of view mixed in from 6 to 9 seconds. Both sources are under CC0
        1.0, and the clip’s record lists every change made to them (
        <Code file="~/public/home/sample-clip.json" />; <Out href={CC0}>CC0 1.0</Out>). Chromium’s fake camera reads a{' '}
        <code>.y4m</code> file and its fake microphone a <code>.wav</code> file, so CI makes both from the clip and never
        commits them:
      </p>

      <Excerpt file=".github/workflows/ci.yml" from={240} to={248}>{`- name: Make the fake camera's files from the sample clip
  id: clip
  if: always() && steps.ffmpeg.outcome == 'success'
  run: |
    ffmpeg -nostdin -v error -y -i public/home/sample-clip.mp4 -an -pix_fmt yuv420p "$RUNNER_TEMP/sample-clip.y4m"
    ffmpeg -nostdin -v error -y -i public/home/sample-clip.mp4 -vn -ac 1 -ar 48000 -c:a pcm_s16le "$RUNNER_TEMP/sample-clip.wav"
    ls -l "$RUNNER_TEMP"/sample-clip.*
    echo "SAMPLE_CLIP_Y4M=$RUNNER_TEMP/sample-clip.y4m" >> "$GITHUB_ENV"
    echo "SAMPLE_CLIP_WAV=$RUNNER_TEMP/sample-clip.wav" >> "$GITHUB_ENV"`}</Excerpt>

      <p>The walks launch Chromium with these arguments:</p>

      <Excerpt file="~/e2e/helpers/alert-pictures.ts" from={476} to={488}>{`export function sampleClipLaunch(): string[] {
  const video = process.env.SAMPLE_CLIP_Y4M;
  const audio = process.env.SAMPLE_CLIP_WAV;
  return [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    // Without the clip's files the fake devices play Chromium's own pattern;
    // the walks that need the clip fail in requireSampleClip.
    ...(video ? [\`--use-file-for-fake-video-capture=\${video}\`] : []),
    ...(audio ? [\`--use-file-for-fake-audio-capture=\${audio}\`] : []),
    '--autoplay-policy=no-user-gesture-required',
  ];
}`}</Excerpt>

      <p>
        Chromium’s source says what each flag does. <code>--use-fake-device-for-media-stream</code> uses a fake device
        “to replace actual camera and microphone”; <code>--use-file-for-fake-video-capture</code> plays “an .y4m file …
        as the webcam”; <code>--use-file-for-fake-audio-capture</code> plays “a .wav file as the microphone”, looping
        unless the path ends in <code>%noloop</code>, and must be used with the fake device flag or the flag that
        turns audio input off (
        <Out href={CHROMIUM_MEDIA_SWITCHES}>media_switches.cc</Out>). <code>--use-fake-ui-for-media-stream</code>{' '}
        bypasses the permission prompt by selecting the default device (
        <Out href={CHROMIUM_CONTENT_SWITCHES}>content_switches.cc</Out>). The test file also grants the camera and
        the microphone through Playwright (<Code file="~/e2e/alert-pictures.spec.ts" from={66} to={74} />). With those
        in place, the Motion and sound page calls <code>getUserMedia</code> as it would on a phone, and its frame
        differencing, its sound meter and its alerts run on the clip.
      </p>

      <h2>A canvas in place of the camera</h2>

      <p>
        A recorded clip plays what it plays. For a walk that needs a picture to change in a known way, a third of the
        frame redrawn in four greys for instance, the test replaces <code>getUserMedia</code> before the page loads (
        <Code file="~/e2e/helpers/alert-pictures.ts" from={358} to={366} />). The stand-in paints a canvas every 40 ms and
        hands the page the canvas’s stream:
      </p>

      <Excerpt file="~/e2e/helpers/alert-pictures.ts" from={428} to={447}>{`draw();
const timer = setInterval(draw, 40);
stream = canvas.captureStream(25);
window.__streams = [...(window.__streams ?? []), stream];
if (constraints && constraints.audio) {
  audio = new AudioContext();
  const microphone = audio.createMediaStreamDestination();
  if (live.tone) {
    const tone = audio.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.value = 440;
    const gain = audio.createGain();
    gain.gain.value = 1;
    tone.connect(gain).connect(microphone);
    tone.start();
  }
  void audio.resume();
  for (const track of microphone.stream.getAudioTracks()) stream.addTrack(track);
}
return stream;`}</Excerpt>

      <p>
        <code>captureStream()</code> returns a <code>MediaStream</code> with “a real-time video capture of the canvas’s
        contents” (<Out href={MDN_CAPTURE_STREAM}>MDN, Mozilla Contributors, CC BY-SA 2.5</Out>), and a Web Audio destination node adds a
        microphone track, silent or a sawtooth tone at 440 Hz. The page reads that stream the way it reads a real camera.
        The fake device flags stay on even then, because the page lists the browser’s cameras before it asks for one,
        and the fake device gives it one to list (
        <Code file="~/e2e/alerts-repeat.spec.ts" from={445} to={456} />). The camera’s own change is described in the
        helper, so a walk can say what the page should report: <code>LEFT_THIRD</code> redraws the left third of a 320
        by 240 picture at grey levels 0, 85, 170 and 255 on a grey of 128 (
        <Code file="~/e2e/helpers/alert-pictures.ts" from={452} to={459} />).
      </p>

      <p>
        Both camera walks run in desktop Chromium only, and skip under every other project in the config (
        <Code file="~/e2e/alerts-repeat.spec.ts" from={457} to={465} />,{' '}
        <Code file="~/e2e/alert-pictures.spec.ts" from={76} to={81} />). Playwright warns that supported permissions
        “differ between browsers, and even between different versions of the same browser” (
        <Out href={PW_GRANT}>BrowserContext.grantPermissions</Out>), and in Playwright 1.57, the version the web app
        locks (<Code file="~/package-lock.json" from={2406} to={2407} />), Firefox grants only geolocation, persistent
        storage, push and notifications and throws “Unknown permission: camera” for the camera (
        <Out href={PW_FIREFOX_GRANTS}>ffBrowser.ts</Out>). CI’s Firefox step runs one check of Firefox’s own,
        which needs no camera: Settings, Notifications says that Firefox shows a notification’s words without its
        picture (<Code file=".github/workflows/ci.yml" from={273} to={288} />,{' '}
        <Code file="~/e2e/notification-picture-firefox.spec.ts" from={1} to={20} />). The config lists WebKit and two
        phone projects too (<Code file="~/playwright.config.ts" from={26} to={47} />); no workflow runs them.
      </p>

      <h2>The Lost and Found walks and the probe</h2>

      <p>
        Lost and Found needs a camera that shows the pet it was given. Its walks write their own <code>.y4m</code>: grey
        stripes, 640 by 480, drifting sideways one period and looping, and a still of the same stripes to enrol, so the
        walks need no clip in the repository and no ffmpeg (
        <Code file="~/e2e/helpers/striped-subject.ts" from={1} to={27} />). One job builds the site once and runs
        fourteen spec files against it in Chromium: the enrolment, the watch, the sounds, the settings that change what
        the watch does, and a possible sighting’s entry with the camera’s picture beside the pet’s photo (
        <Code file=".github/workflows/ci.yml" from={303} to={367} />).
      </p>

      <p>
        The Pictures workflow then probes Lost and Found on the sample clip at the app’s default settings. It enrols a
        pet named Toffee through the Lost and Found page twice, each time on a new browser: once from the three example
        photos (set A) and once from photo 1 alone (set B). Each time it watches the clip for 85 seconds, three plays,
        reading what the watch kept every two seconds, and the step fails when either set raises nothing (
        <Code file="~/scripts/lost-found-probe.mjs" from={1} to={25} />,{' '}
        <Code file=".github/workflows/pictures.yml" from={413} to={436} />). The record of its tries holds a run in which
        each set raised a possible sighting, 0.3 and 0.4 seconds after the watch went live (
        <Code file="~/public/home/lost-found/photos.json" />). Photos 2 and 3 are stills from the recording the clip comes
        from, so the probe shows how the comparison works, not how well it works on another pet in another room.
      </p>

      <h2>Slowing the processor {listOf(N.slowdowns.map((s) => `${s}`))} times</h2>

      <p>
        A runner is not a phone. The Measure workflow, which runs on each push to master and records without judging (
        <Code file=".github/workflows/measure.yml" from={1} to={13} />), plays the same clip through the fake camera
        into two device classes: a phone class at 390 by 844 CSS pixels, three device pixels to each, touch and the
        mobile flag, slowed 4 and 6 times; and a laptop class at 1280 by 800, slowed 1 and 2 times (
        <Code file="~/scripts/measure-devices.mjs" from={83} to={96} />). The slowing is one call of the Chrome DevTools
        Protocol on each page:
      </p>

      <Excerpt file="~/scripts/measure-devices.mjs" from={246} to={251}>{`async function slowedPage(context, rate) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  return { page, cdp };
}`}</Excerpt>

      <p>
        The protocol defines the rate as “a slowdown factor (1 is no throttle, 2 is 2x slowdown, etc)” (
        <Out href={CDP_THROTTLE}>Emulation.setCPUThrottlingRate</Out>), and Playwright supports CDP sessions in
        Chromium-based browsers only (<Out href={PW_CDP}>BrowserContext.newCDPSession</Out>). The script’s own summary
        says what that is worth: “the slow-down is an approximation of a slower device, not a named phone” (
        <Code file="~/scripts/measure-devices.mjs" from={673} to={678} />). For each class and factor it times the
        watch’s timers from inside the page for 60 seconds, runs the detection model once and then up to 40 more times,
        within 2 minutes, on a 320 by 240 copy of the camera’s frame, and times Lost and Found’s comparisons for 30 seconds (
        <Code file="~/scripts/measure-devices.mjs" from={16} to={37} />,{' '}
        <Code file="~/scripts/measure-devices.mjs" from={98} to={101} />,{' '}
        <Code file="~/scripts/measure-devices.mjs" from={522} to={528} />).
      </p>

      <p>
        The figures here come from Measure’s <Out href={N.measure.run}>run on commit{' '}
        <code>{N.measure.commit.slice(0, 7)}</code></Out>, on its runner: {N.measure.runner}. The model ran on the{' '}
        {N.measure.backend} backend, and one check took a median of {N.laptopInferenceS} s in the laptop class at a
        factor of 1 and {N.phoneSlowestInferenceS} s in the phone class at a factor of 6. On one server computer with no
        graphics card, its processor slowed to stand in for a phone. No real phone was measured.
      </p>

      <p>
        One part of Measure does fail the run. Its Wildlife probe opens the real Wildlife page with the model already
        in the browser’s cache, presses Start Monitoring and watches the clip twice, counting the page’s canvas reads and
        finished model checks without changing them (
        <Code file="~/scripts/measure-devices.mjs" from={541} to={547} />,{' '}
        <Code file="~/scripts/wildlife-probe.mjs" from={1} to={2} />,{' '}
        <Code file="~/scripts/wildlife-probe.mjs" from={76} to={99} />). Unless Wildlife got through its motion gate,
        finished a model check and saved a cat on both plays, the run fails (
        <Code file="~/scripts/wildlife-shortfall.mjs" />,{' '}
        <Code file="~/scripts/measure-devices.mjs" from={773} to={776} />).
      </p>

      <h2>A test that holds the pages’ words to the code</h2>

      <p>
        One unit test reads the source of every public page and of the components they render, the README’s product
        sections, the security policy, the quick start and the changelog’s Unreleased section, with code comments left
        out (<Code file="~/tests/public-pages-say-what-is-true.test.ts" from={1} to={18} />,{' '}
        <Code file="~/tests/public-pages-say-what-is-true.test.ts" from={73} to={90} />). It collapses the whitespace, so
        a phrase split over JSX lines still matches, and runs each file against two lists of phrases:
      </p>

      <Excerpt file="~/tests/public-pages-say-what-is-true.test.ts" from={470} to={483}>{`function findPhrases(phrases: Phrase[], files: string[] = [...SCANNED, README, CHANGELOG, SECURITY, QUICKSTART]): Hit[] {
  const hits: Hit[] = [];
  for (const file of files) {
    const { text, lineOf } = collapse(readable(file));
    for (const { pattern, why } of phrases) {
      const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
      for (const match of Array.from(text.matchAll(global))) {
        const at = match.index ?? 0;
        hits.push(\`\${rel(file)}:\${lineOf[at]} "\${match[0]}" (\${why})\`);
      }
    }
  }
  return hits;
}`}</Excerpt>

      <p>
        Every entry carries its reason: the file and the behaviour that make the phrase untrue (
        <Code file="~/tests/public-pages-say-what-is-true.test.ts" from={207} to={390} />). A page that names a model the
        server does not select, a buffer the browser does not keep, or a privacy promise the code does not keep fails
        with that reason beside the line. The test runs with the others in CI’s Web app tests job (
        <Code file=".github/workflows/ci.yml" from={155} to={177} />). This post sits in a folder the test reads.
      </p>

      <h2>Contrast read from pixels</h2>

      <p>
        The Pictures workflow captures the site’s pages at four widths in the light and the dark look, for the pull
        request and for its base commit (<Code file=".github/workflows/pictures.yml" from={1} to={8} />). For the home
        page it then measures readability from the screenshots themselves (
        <Code file=".github/workflows/pictures.yml" from={178} to={194} />). The sampler crops each box the page
        reported, takes the most common colour as the ground, keeps the pixels that stand out from it as ink, and
        compares them with these floors:
      </p>

      <Excerpt file="~/scripts/contrast-sample.py" from={13} to={31}>{`FLOORS = {"body": (12, 18), "label": (7, 16), "poster": (7, 14), "glyph": (4.5, 0), "edge": (4.5, 0)}
DISCLOSURES = ("motion", "sound", "people-animals", "lost-found", "offline", "storage")


def linear(channel):
    value = channel / 255
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


LUMINANCE = [linear(channel) for channel in range(256)]


def luminance(rgb):
    return sum(LUMINANCE[channel] * weight for channel, weight in zip(rgb, (0.2126, 0.7152, 0.0722)))


def contrast(first, second):
    return (max(first, second) + 0.05) / (min(first, second) + 0.05)
`}</Excerpt>

      <p>
        The luminance and the ratio are WCAG 2.2’s: “(L1 + 0.05) / (L2 + 0.05), where L1 is the relative luminance of
        the lighter of the colors” (<Out href={WCAG}>WCAG 2.2</Out>). The body floor of 12:1 is well above the 4.5:1 that
        WCAG’s Contrast (Minimum) asks of text. Each box also states its CSS size, so a word under 18 px in body text
        fails (<Code file="~/scripts/contrast-sample.py" from={63} to={80} />).
      </p>

      <h2>Before and after each deploy</h2>

      <p>
        Before the deploy uploads the export, a check in Chromium visits only the home page, goes offline and opens the
        Wildlife page it never visited (<Code file=".github/workflows/deploy-pages.yml" from={98} to={104} />);{' '}
        <Link href="/blog/how-a-pwa-works-offline/">the post on how the app works offline</Link> takes it apart. After
        the deploy, a last job reads the live home page up to six times. It compares the SHA-256 of the served HTML with
        the build’s, compares the recorded runs’ list and files with the commit’s, and plays each recorded run (
        <Code file=".github/workflows/deploy-pages.yml" from={91} to={96} />,{' '}
        <Code file=".github/workflows/deploy-pages.yml" from={137} to={165} />,{' '}
        <Code file="~/scripts/check-published-home.mjs" from={60} to={100} />).
      </p>

      <h2>What no test covers</h2>

      <ul>
        <li>
          People’s watch with the real model. The pull request’s pictures run People and Wildlife with a canvas that
          flashes between two dark colours, a stand-in graph in place of the model that returns fixed boxes and scores,
          and the motion line set to zero or nearly, so they show the alert screens without testing the gate or the
          model (<Code file="~/scripts/watch-page-captures.mjs" from={1} to={36} />,{' '}
          <Code file="~/scripts/watch-page-captures.mjs" from={39} to={67} />). The unit tests replace the model with
          fixed answers (<Code file="~/tests/person-detection.test.ts" from={32} to={40} />,{' '}
          <Code file="~/tests/animal-detection.test.ts" from={18} to={25} />). Only Measure’s probe runs the real model
          behind the real gate, on Wildlife.
        </li>
        <li>
          The server. The walk that connects one answers the page’s WebSocket itself through Playwright’s{' '}
          <code>routeWebSocket</code> (<Out href={PW_ROUTE_WS}>Page.routeWebSocket</Out>), greets the page’s session and
          records what it sends (<Code file="~/e2e/helpers/alert-pictures.ts" from={1063} to={1084} />). It checks that
          frames are sent and that they carry no kept picture (
          <Code file="~/e2e/alert-pictures.spec.ts" from={1586} to={1621} />), not that the real server accepts them.
          At this commit the real server refuses them, as{' '}
          <Link href="/blog/self-hosted-camera-ai-ollama/">the post on the self-hosted server</Link> shows.
        </li>
        <li>Safari, WebKit and Firefox’s camera path, and any real phone.</li>
        <li>How often People, Wildlife or Lost and Found is right or wrong. Nothing measures it.</li>
      </ul>

      <p>
        SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the
        camera, so stay within reach.
      </p>

      <p>
        Next: <Link href="/blog/object-detection-in-the-browser/">object detection in the browser with COCO-SSD on
        TensorFlow.js</Link>, the model these walks never run on People.
      </p>

      <p className="text-sm text-slate-400">
        Playwright, Chromium, Chrome, Firefox, Safari, WebKit and GitHub are named to describe what SafeOS is tested
        with. Product names belong to their owners; SafeOS is not affiliated with them.
      </p>
    </>
  ),
};
