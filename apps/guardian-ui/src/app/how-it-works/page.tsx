/**
 * How it works
 *
 * One article on how SafeOS watches a room in the browser of the device that
 * watches: the object-detection model People and Wildlife run, the motion
 * and sound checks, Lost and Found's comparison of a pet's photos, what works
 * offline and where things are kept, what the optional server adds, and how
 * the code is built and tested. Each section opens with a short answer, then
 * its diagram and the list that says the diagram in words, then the details,
 * the code at one commit and its limits. Every number is read from the app's
 * own constants or the facts file (./numbers), never typed here.
 *
 * @module app/how-it-works/page
 */

import Link from 'next/link';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ArticleFrame } from '@/components/article/ArticleFrame';
import { DeviceConnections } from '@/components/DeviceConnections';
import { articleGraph, jsonLd } from '@/lib/article-structured-data';
import { PAGE_LAST_CHANGED } from '@/lib/page-last-changed';
import { pageMetadata } from '@/lib/page-metadata';
import { Code, CODE_COMMIT, Out, REPOSITORY, codeUrl } from './code';
import { D0, D1, D2B, D3A, D3B, D4A, D5, D6, Flow, TwoFrames } from './diagrams';
import { N, listOf } from './numbers';
import { StorageTable } from './StorageTable';

const PATH = '/how-it-works/';
const TITLE = 'How it works: a camera monitor that runs in your browser';
const HEADLINE = 'How SafeOS watches a room in your browser';
const DESCRIPTION = `SafeOS compares camera frames, reads the microphone’s level and runs an ${N.modelMb} MB object-detection model in your browser. Every step, with its code and its limits.`;

/** The day the page was first published. */
const PUBLISHED = '2026-11-28';
const LAST_CHANGED = PAGE_LAST_CHANGED['/how-it-works'];

const SECTIONS = [
  { id: 'models', title: 'The object-detection model in your browser' },
  { id: 'motion-and-sound', title: 'How the motion and sound checks work' },
  { id: 'lost-and-found', title: 'How Lost and Found compares a pet’s photos' },
  { id: 'offline-and-storage', title: 'What works offline, and where things are kept' },
  { id: 'server', title: 'What the optional server adds' },
  { id: 'built-and-tested', title: 'How it is built and tested' },
] as const;

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: PATH,
  type: 'article',
  publishedTime: `${PUBLISHED}T00:00:00Z`,
  authors: ['Frame.dev Team'],
});

const dayLine = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );

const doc = (name: string) => codeUrl(`docs/${name}`);
const blog = (slug: string) => `/blog/${slug}/`;
const measureRun = N.measure.run;
const timingCaveat = 'On one server computer with no graphics card, its processor slowed to stand in for a phone. No real phone was measured.';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-20">
      <h2 id={`${id}-heading`}>{title}</h2>
      {children}
    </section>
  );
}

function ReadMore({ href, title }: { href: string; title: string }) {
  return (
    <p>
      <strong>Read more:</strong> <Link href={href}>{title}</Link>
    </p>
  );
}

export default function HowItWorksPage() {
  const graph = articleGraph({
    path: PATH,
    types: ['TechArticle', 'Article'],
    headline: HEADLINE,
    description: DESCRIPTION,
    published: PUBLISHED,
    modified: LAST_CHANGED,
    sections: SECTIONS.map((s) => s.title),
    trail: [
      { name: 'Home', path: '/' },
      { name: 'How it works', path: PATH },
    ],
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(graph) }} />
      <ArticleFrame
        trail={[{ name: 'Home', href: '/' }, { name: 'How it works' }]}
        title={HEADLINE}
        dateLine={`Last changed ${dayLine(LAST_CHANGED)}`}
        dateTime={LAST_CHANGED}
        lead={
          <>
            <p className="type-body text-slate-200 mb-4">
              SafeOS turns the camera and microphone of a phone, tablet or laptop into alerts, and the browser on that
              device does the watching: it compares frames, reads the sound level and, on the People and Wildlife
              pages, runs an object-detection model. A server is your own choice: run one, and the Motion and sound
              page sends it frames.
            </p>
            <p className="text-slate-200 mb-6">
              SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or
              drop the camera, so stay within reach.
            </p>
          </>
        }
      >
        <Flow spec={D0} />

        <nav aria-label="On this page">
          <ol>
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`}>{s.title}</a>
              </li>
            ))}
            <li>
              <a href="#credits">Credits and licences</a>
            </li>
          </ol>
        </nav>

        {/* ------------------------------------------------------------------ */}
        <Section id="models" title={SECTIONS[0].title}>
          <p className="lead">
            People and Wildlife run one pretrained object-detection model, COCO-SSD (SSDLite on MobileNetV2), through
            TensorFlow.js in the page. It downloads only after you agree to {N.modelMb} MB from Google’s storage, and
            it runs only when part of the picture changes enough.
          </p>

          <Flow spec={D1} />

          <h3>The file and where it comes from</h3>
          <p>
            Both pages load the model through one loader, <Code file="~/src/lib/detection-model.ts" from={76} to={106} />,
            and share it once it is loaded. Lost and Found loads it through the same loader once you have agreed, and
            works without it. The Motion and sound checks load no model. The download
            is a manifest of {N.manifestBytes} bytes and weight files of {N.weightsBytes} bytes, together{' '}
            {N.modelMb} MB (<Code file="~/src/lib/detection-model-facts.ts" from={13} to={28} />).
          </p>
          <p>
            The file is TensorFlow’s own TF.js conversion of the <code>ssdlite_mobilenet_v2_coco</code> checkpoint,
            published by TensorFlow under the Apache License 2.0 (
            <Out href="https://www.kaggle.com/models/tensorflow/ssdlite-mobilenet-v2">TensorFlow’s listing</Out>), and
            loaded through the <code>@tensorflow-models/coco-ssd</code> package, which calls itself “a TensorFlow.js
            port of the COCO-SSD model” (
            <Out href="https://github.com/tensorflow/tfjs-models/tree/master/coco-ssd">its README</Out>). Its graph holds
            about {N.weightsMillions} million 32-bit weights in {N.graphNodes} nodes, and resizes whatever it is given
            to {N.inputSize} by {N.inputSize} pixels before it looks. It knows {N.classes} classes; SafeOS keeps{' '}
            <code>person</code> and {N.animals} animals: {listOf(N.animalNames)} (
            <Code file="~/src/lib/animal-kinds.ts" from={15} to={29} />).
          </p>

          <h3>A download after a yes, kept on the device</h3>
          <p>
            Nothing downloads until setup is done and you press the download key; the yes is kept in localStorage, so
            the next visit does not ask again (<Code file="~/src/lib/detection-model.ts" from={108} to={127} />). Each
            file is written to the Cache Storage cache <code>{N.modelCache}</code> before it is used, where the browser lets
            it store files (
            <Code file="~/src/lib/detection-model.ts" from={42} to={59} />), and the page says the model is on this
            device only when every weight file the manifest lists is there (
            <Code file="~/src/lib/model-on-device.ts" from={30} to={47} />). An app update keeps the model, because the
            service worker deletes only its own build caches (<Code file="~/public/sw.js" from={102} to={118} />);
            Clear all data on this device deletes it with the rest (
            <Code file="~/src/lib/local-data.ts" from={54} to={57} />).
          </p>

          <h3>The graphics chip, or the processor</h3>
          <p>
            The loader asks for TensorFlow’s WebGL backend, which runs the model on the graphics chip where the browser
            allows it and on the processor where it does not, with no message on the page (
            <Code file="~/src/lib/detection-model.ts" from={86} to={87} />). TensorFlow.js answers <code>false</code>{' '}
            when a backend will not start and then readies the next by priority, WebGL first and the processor second (
            <Out href="https://unpkg.com/@tensorflow/tfjs-core@4.22.0/dist/engine.js">tfjs-core 4.22.0</Out>), and its
            WebGL backend refuses a context the browser marks as slow, such as software rendering (
            <Out href="https://unpkg.com/@tensorflow/tfjs-backend-webgl@4.22.0/dist/canvas_util.js">
              <code>failIfMajorPerformanceCaveat</code>
            </Out>
            ). TensorFlow’s guide calls the WebGL backend “up to 100x faster than the vanilla CPU backend” (
            <Out href="https://www.tensorflow.org/js/guide/platform_environment">TensorFlow, CC BY 4.0</Out>). On
            CI’s Measure run of {dayLine(N.measure.date)}, WebGL would not start, so the model ran on the processor:
            one run took about {N.laptopInferenceS} s at the processor’s own speed and about {N.phoneSlowestInferenceS}{' '}
            s slowed six times (<Out href={measureRun}>the run</Out>). {timingCaveat}
          </p>

          <h3>The gate before the model</h3>
          <p>
            Each check draws the video into a {N.canvasWidth} by {N.canvasHeight} canvas, whatever size the camera
            gives (<Code file="~/src/lib/person-detection.ts" from={216} to={228} />). The canvas is cut into{' '}
            {N.gateColumns} by {N.gateRows} cells of {N.gateCell} by {N.gateCell} pixels. A cell’s change is the mean
            of the absolute red, green and blue differences from the last check, on a scale of 0 to 100, and the model
            runs when the largest cell reaches {N.gateLine} (
            <Code file="~/src/lib/subject-motion-gate.ts" from={1} to={36} />,{' '}
            <Code file="~/src/lib/person-detection.ts" from={230} to={240} />). So People finds people, and
            Wildlife {N.animals} kinds of animal, only after a part of the picture changes that much: something small
            or far away changes a cell less and does not start the model. While a People alert is on, the model also
            runs every five seconds, whatever moved (
            <Code file="~/src/app/security/page.tsx" from={426} to={432} />).
          </p>
          <p>
            The arithmetic, as an example: a cell whose pixels change by {N.exampleLevels} of 255 levels in each colour
            over half its area reads {N.exampleHalf} and opens the gate; over a third of its area it reads{' '}
            {N.exampleThird} and stays shut. Both pages start the line at {N.gateLine}. Wildlife lets you move it from{' '}
            {N.wildlifeMovementMin} to {N.wildlifeMovementMax} with Movement to start the check (
            <Code file="~/src/app/wildlife/page.tsx" from={683} to={702} />); People shows no control for it and keeps{' '}
            {N.gateLine} (<Code file="~/src/stores/security-store.ts" from={83} to={88} />). People checks every{' '}
            {N.peopleIntervalMs} ms by default, and never more often than every {N.shortestIntervalMs} ms (
            <Code file="~/src/app/security/page.tsx" from={410} to={416} />); Wildlife checks every{' '}
            {N.wildlifeIntervalS} s (<Code file="~/src/app/wildlife/page.tsx" from={320} to={327} />).
          </p>

          <h3>What comes out</h3>
          <p>
            The model returns boxes, each with a class name and a score, at most {N.maxBoxes} a check. The package keeps
            one box where several overlap, by a single suppression for all classes (
            <Out href="https://unpkg.com/@tensorflow-models/coco-ssd@2.2.3/dist/index.js">coco-ssd 2.2.3</Out>), and
            SafeOS keeps boxes that score {N.scoreLine} or more (
            <Code file="~/src/lib/person-detection.ts" from={252} to={265} />). Wildlife’s Alert line moves that score
            line from {N.wildlifeScoreMin} to {N.wildlifeScoreMax} hundredths (
            <Code file="~/src/app/wildlife/page.tsx" from={665} to={682} />). People counts the shapes the model calls a
            person and raises the alert when there are more than the number you allow. It does not know who anyone is:
            what it keeps is a count and the boxes. Everything runs on the page’s main thread; the app starts no worker.
          </p>

          <ReadMore href={blog('object-detection-in-the-browser')} title="Object detection in the browser: COCO-SSD on TensorFlow.js" />
          <p>
            Also: <Link href={blog('how-safeos-guardian-works')}>How SafeOS Guardian checks for motion before it runs a model</Link>.
            Code: <Code file="~/src/lib/detection-model.ts" />, <Code file="~/src/lib/subject-motion-gate.ts" />,{' '}
            <Code file="~/src/lib/person-detection.ts" />, <Code file="~/src/lib/animal-detection.ts" />. The document:{' '}
            <Out href={doc('MODELS-AND-OFFLINE.md')}>
              <code>docs/MODELS-AND-OFFLINE.md</code>
            </Out>
            .
          </p>

          <h3>Limits</h3>
          <p>Nothing measures how often People, Wildlife or Lost and Found is right or wrong.</p>
          <p>
            TensorFlow publishes a score for the original network in its{' '}
            <Out href="https://github.com/tensorflow/models/blob/master/research/object_detection/g3doc/tf1_detection_zoo.md">
              model table
            </Out>
            ; that table measures another program at another size, not SafeOS, so this page prints no figure from it.
            Something small or far away can change less than one cell’s line. A change of light counts as change. The
            timings above come from a server with its processor slowed; no phone was measured.
          </p>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section id="motion-and-sound" title={SECTIONS[1].title}>
          <p className="lead">
            The Motion and sound page compares camera frames {N.checksPerSecond} times a second and reads the
            microphone’s level {N.readsPerSecond} times a second, with arithmetic and no model. An alert starts when a
            reading stays over the line you set.
          </p>

          <TwoFrames />

          <h3>Motion</h3>
          <p>
            The camera is asked for {N.cameraWidth} by {N.cameraHeight} (
            <Code file="~/src/lib/camera-constraints.ts" from={10} to={16} />). Every {N.motionMs} ms the page draws
            the video into a canvas of the video’s own size and reads its pixels (
            <Code file="~/src/components/CameraFeed.tsx" from={452} to={514} />). The motion check reads one pixel in{' '}
            {N.downsample} along each axis, one in {N.samplesShare} in all, takes each one’s grey as (R + G + B) / 3,
            and counts a sample when the two greys differ by more than {N.greyStep}. Its reading is the share of the
            samples that changed (<Code file="~/src/lib/motion-detection.ts" from={70} to={117} />), or the busiest
            zone’s share where you drew zones.
          </p>
          <p>
            The line is 100 minus the sensitivity (<Code file="~/src/app/monitor/page.tsx" from={828} to={828} />). The
            default setting, {N.defaultPresetName}, has a motion sensitivity of {N.defaultMotionSensitivity}, so its line
            is {N.defaultMotionLine} per cent of the samples, between frames {N.motionMs} ms apart (
            <Code file="~/src/stores/settings-store.ts" from={342} to={359} />). A {N.regionColumns} by {N.regionRows}{' '}
            grid places the box round the cells that changed (
            <Code file="~/src/lib/motion-detection.ts" from={234} to={288} />).
          </p>

          <h3>Picture change</h3>
          <p>
            Picture change is a second check on the same frames, over every pixel by default. It weighs each pixel’s change in red, green and blue as{' '}
            {N.luminance.r} R + {N.luminance.g} G + {N.luminance.b} B, the weights of brightness, and counts a pixel whose weighted change is more than (100
            minus the sensitivity) × 2.55 levels: {N.pictureLevel} under {N.defaultPresetName} (
            <Code file="~/src/lib/pixel-detection.ts" from={67} to={76} />,{' '}
            <Code file="~/src/lib/pixel-detection.ts" from={318} to={319} />,{' '}
            <Code file="~/src/app/monitor/page.tsx" from={1653} to={1653} />). It says yes when {N.pictureShare} per
            cent of the picture has changed, and an {N.pictureGrid} by {N.pictureGrid} grid marks where. It reads its
            store of frames before it adds the new one, so it compares the new frame with the frame two back,{' '}
            {N.pictureBackMs} ms earlier (<Code file="~/src/lib/pixel-detection.ts" from={133} to={160} />,{' '}
            <Code file="~/src/lib/pixel-detection.ts" from={272} to={282} />). A picture-change alert is medium, high or
            critical at {listOf([N.pictureRatios.medium, N.pictureRatios.high, N.pictureRatios.critical])} times its
            line (<Code file="~/src/app/monitor/page.tsx" from={1376} to={1392} />).
          </p>

          <h3>Sound</h3>
          <p>
            The microphone feeds a Web Audio <code>AnalyserNode</code> with an <code>fftSize</code> of{' '}
            {N.analyserSize}, which gives {N.bins} frequency bins; every {N.audioMs} ms the page reads them (
            <Code file="~/src/components/CameraFeed.tsx" from={411} to={418} />,{' '}
            <Code file="~/src/components/CameraFeed.tsx" from={519} to={545} />). A pitch range you choose reads{' '}
            {N.pitchAnalyserSize} instead, for finer bins (<Code file="~/src/lib/audio-levels.ts" from={104} to={115} />).
            The level is the root mean square of the bins’ byte values, over 255 (
            <Code file="~/src/lib/audio-levels.ts" from={172} to={188} />). Those bytes are decibels the browser clips
            between its <code>minDecibels</code> and <code>maxDecibels</code> and scales to 0 to 255 (
            <Out href="https://webaudio.github.io/web-audio-api/">the Web Audio specification</Out>), −100 and −30 dB
            by default, smoothed at 0.8, defaults SafeOS leaves as they are (
            <Out href="https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/smoothingTimeConstant">MDN</Out>
            ). So the number is the level the browser reads, and a different microphone reads the same room
            differently. The page keeps no recording of the microphone: it reads a level, and a server you connect
            receives that level as a number beside the frame (
            <Code file="~/src/app/monitor/page.tsx" from={748} to={760} />). Before the first watch on a device, the
            notice about alert pictures says: “Ask before you watch or listen to another adult or the people you live
            with. Laws on recording sound differ by place” (
            <Code file="~/src/components/alert-pictures/PicturesNotice.tsx" from={56} to={56} />,{' '}
            <Code file="~/src/lib/alert-pictures/words.ts" from={211} to={211} />).
          </p>

          <Flow spec={D2B} />

          <h3>From a reading to an alert</h3>
          <p>
            A reading must stay over the line for a set window before an alert starts, and a repeat waits for the
            longer of the severity’s cooldown and your Cooldown Period, while a rise to a higher severity waits only for
            that severity’s cooldown (
            <Code file="~/src/lib/alert-event.ts" from={155} to={202} />). Severity is how far over the line the reading
            is: {N.severityPoints.medium}, {N.severityPoints.high} and {N.severityPoints.critical} points give medium,
            high and critical (<Code file="~/src/app/monitor/page.tsx" from={916} to={922} />). An alert nobody
            acknowledges climbs {N.escalationLevels} levels, {listOf(N.escalationWaits.map((s) => `${s}`))} seconds
            apart, so they start at {listOf(N.escalationStarts.map((s) => `${s}`))} seconds (
            <Code file="~/src/stores/settings-store.ts" from={517} to={557} />,{' '}
            <Code file="~/src/components/AlertPanel.tsx" from={97} to={112} />). Stillness is off until you turn it on;
            you set its minutes from {N.stillnessMin} to {N.stillnessMax}, and the page checks it every{' '}
            {N.stillnessCheckS} s (<Code file="~/src/lib/stillness-bounds.ts" from={11} to={14} />,{' '}
            <Code file="~/src/app/monitor/page.tsx" from={1464} to={1469} />).
          </p>
          <p>
            Each motion, picture change and sound alert keeps a picture, up to {N.frameEdge} px on the long edge at JPEG
            quality {N.frameQuality}, and where it has a box a close-up of up to {N.closeUpEdge} px at {N.closeUpQuality};
            a stillness alert keeps none. A picture is marked dark when its mean brightness is under{' '}
            {N.darkMean} of 255 (<Code file="~/src/lib/alert-pictures/rules.ts" from={32} to={39} />,{' '}
            <Code file="~/src/lib/alert-pictures/capture.ts" from={52} to={53} />,{' '}
            <Code file="~/src/app/monitor/page.tsx" from={1481} to={1488} />). Pictures are kept{' '}
            {N.keepDays} days unless you choose {listOf(N.keepChoices, 'or')} days, or to keep them until you delete them. The
            alert sounds are tones the browser makes with an oscillator, so they need no sound file (
            <Code file="~/src/lib/sound-manager.ts" from={1240} to={1252} />).
          </p>

          <ReadMore href={blog('webcam-motion-detection-javascript')} title="Webcam motion detection in JavaScript, plus sound levels" />
          <p>
            Code: <Code file="~/src/components/CameraFeed.tsx" />, <Code file="~/src/lib/motion-detection.ts" />,{' '}
            <Code file="~/src/lib/pixel-detection.ts" />, <Code file="~/src/lib/audio-levels.ts" />,{' '}
            <Code file="~/src/lib/alert-event.ts" />. The document:{' '}
            <Out href={doc('MONITORING.md')}>
              <code>docs/MONITORING.md</code>
            </Out>
            .
          </p>

          <h3>Limits</h3>
          <p>
            Light, a camera’s exposure and a moving background count as change. The sound number is not a decibel
            reading. A hidden tab’s timers run slower, which the offline section covers.
          </p>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section id="lost-and-found" title={SECTIONS[2].title}>
          <p className="lead">
            Lost and Found turns each photo of your pet into a summary: its colours, an {N.edgeGrid} by {N.edgeGrid}{' '}
            grid of edges and a size share. The site calls this summary a visual fingerprint: a summary of colours, an
            edge grid and a size, not a mark that identifies one animal. The browser compares parts of the camera’s
            picture with it, up to twice a second, and a part that comes close enough raises a possible sighting for
            you to check. Once you agree to the object-detection model’s download, Lost and Found runs it on each
            picture it compares and on each photo: every part where it boxes a person is left out, and for a dog or a
            cat only the dogs or cats it boxes are compared, each photo cut to its own box.
          </p>

          <Flow spec={D3A} />

          <h3>One photo becomes a summary</h3>
          <p>
            You add {N.petPhotosMin} to {N.petPhotosMax} photos, each under {N.petPhotoMb} MB; the browser keeps each at
            up to {N.petPhotoEdge} px at JPEG quality {N.petPhotoQuality} (
            <Code file="~/src/lib/pet-photo-limits.ts" from={1} to={3} />,{' '}
            <Code file="~/src/components/LostFoundSetup.tsx" from={91} to={105} />). A photo is read at up to{' '}
            {N.readSize} by {N.readSize} pixels (<Code file="~/src/lib/visual-fingerprint.ts" from={209} to={231} />,{' '}
            <Code file="~/src/lib/visual-fingerprint.ts" from={603} to={610} />), then:
          </p>
          <ul>
            <li>
              Colours: each of red, green and blue is cut into {N.histogramLevels} levels, so there are up to{' '}
              {N.histogramBuckets} buckets, and the {N.histogramKept} largest are kept with their shares (
              <Code file="~/src/lib/visual-fingerprint.ts" from={173} to={190} />,{' '}
              <Code file="~/src/lib/visual-fingerprint.ts" from={236} to={281} />).
            </li>
            <li>
              Main colours: {N.mainColours}, by k-means over one pixel in four, from a fixed start, for{' '}
              {N.kmeansRounds} rounds, so the same photo always gives the same colours (
              <Code file="~/src/lib/visual-fingerprint.ts" from={284} to={351} />).
            </li>
            <li>
              Edges: an {N.edgeGrid} by {N.edgeGrid} grid. Each cell averages, over every second pixel each way, the
              length of two steps, to the pixel on the right and to the pixel below, each summed over red, green and
              blue. It is a plain difference between neighbours, with no smoothing (<Code file="~/src/lib/visual-fingerprint.ts" from={400} to={476} />).
            </li>
            <li>
              Size: the share of the photo that is unlike its four corners, pixels more than {N.backgroundDistance} away
              from the corners’ colour. A busy background counts as subject (
              <Code file="~/src/lib/visual-fingerprint.ts" from={500} to={561} />).
            </li>
          </ul>
          <p>
            The summaries of every photo of the pet merge into one (
            <Code file="~/src/lib/visual-fingerprint.ts" from={736} to={806} />).
          </p>

          <Flow spec={D3B} />

          <h3>Comparing a camera picture</h3>
          <p>
            The Motion and sound page compares the camera’s picture every {N.compareMs} ms, or {N.compareOtherMs} ms in
            Lost and Found’s hybrid setting, one comparison at a time (
            <Code file="~/src/app/monitor/page.tsx" from={324} to={335} />). A quick check of the whole picture comes
            first: its average colour counts {N.quick.average} and the closest of its three main colours{' '}
            {N.quick.dominant}, and under {N.quickStop}, half the save line, the comparison stops there (
            <Code file="~/src/lib/subject-matcher.ts" from={366} to={380} />,{' '}
            <Code file="~/src/lib/visual-fingerprint.ts" from={1165} to={1191} />). Then an {N.scanGrid} by{' '}
            {N.scanGrid} grid gives {N.regions} overlapping regions of 2 by 2 cells, and only the regions touching a
            cell that changed by more than {N.movedLevels} levels since the last picture are scored; on the first
            picture, all of them are (<Code file="~/src/lib/subject-matcher.ts" from={640} to={702} />,{' '}
            <Code file="~/src/lib/subject-matcher.ts" from={804} to={840} />). Adaptive lighting first moves a brighter
            or darker frame back toward the scene’s settled brightness, by at most {N.lightingLevels} levels (
            <Code file="~/src/lib/subject-matcher.ts" from={121} to={122} />).
          </p>
          <p>
            Each region is scored against the pet’s summary: colours {N.weights.color}, main colours{' '}
            {N.weights.dominant}, edges {N.weights.edge} and size {N.weights.size} (
            <Code file="~/src/lib/visual-fingerprint.ts" from={948} to={992} />). The best region at {N.sightingLine}{' '}
            or more raises a possible sighting. {N.saveLine} is the lowest score a region can show, and no frame is
            saved at it: the code that would save one has no caller (
            <Code file="~/src/lib/subject-matcher.ts" from={74} to={83} />,{' '}
            <Code file="~/src/lib/subject-matcher.ts" from={915} to={922} />). A colour sensitivity of{' '}
            {N.colourSensitivity} leaves the score as it is, a lower one raises it and a higher one lowers near scores (
            <Code file="~/src/lib/subject-matcher.ts" from={864} to={882} />). The score is a line on a scale, not a
            likelihood. A possible sighting is a History entry with your pet’s name and the camera’s picture of the
            moment, and the gallery shows the kept sightings (
            <Code file="~/src/app/monitor/page.tsx" from={270} to={313} />,{' '}
            <Code file="~/src/lib/client-db.ts" from={1864} to={1872} />).
          </p>

          <h3>People left out, and a dog or a cat by its own box</h3>
          <p>
            Once you agree to the model’s {N.modelMb} MB download, Lost and Found runs it too, after the same
            agreement as People and Wildlife. On each picture it compares, the model first reads its boxes on that very
            picture, and every region that overlaps a box it draws round a person is skipped. After each read the
            model rests as long as the read took, so a slow device compares fewer pictures a second. For a pet saved as a dog
            or a cat, the regions give way to the model’s own dog or cat boxes, each grown by a tenth on every side,
            and only those are compared: the quick check of the whole picture is skipped, and a picture with no such
            box raises nothing. Each photo goes through the model when you add it. A photo is not kept when its only
            boxes are people, or when a person’s box covers half of it or more and the model boxes no animal; a dog’s
            or a cat’s photo is cut to the box of its kind the model is surest of; and every person box in what is
            kept is made see-through, so its colours, outline and size are not read, except the pet’s own box, so a
            cat in its owner’s arms keeps its own pixels. Another animal and a thing
            keep the regions, with people left out. Until the model is ready, or when it cannot load, every region
            that moved is compared, people included, photos are kept as they are, and the watch says so. The boxes
            are read in memory and never kept.
          </p>

          <ReadMore href={blog('image-similarity-by-colour-and-edges')} title="Image similarity by colour histogram, k-means and edges" />
          <p>
            Code: <Code file="~/src/lib/visual-fingerprint.ts" />, <Code file="~/src/lib/subject-matcher.ts" />,{' '}
            <Code file="~/src/lib/lost-found-words.ts" from={1} to={8} />.
          </p>

          <h3>Limits</h3>
          <p>
            Another animal, or without the model a cushion or a bag in similar colours, can raise a possible sighting.
            A part where the model misses a person is compared like the rest, and a dog or a cat the model does not
            box, far away, at night or half hidden, is missed. The background in a photo counts. Lost and Found is for pets only. Nothing measures how often it is right. Up to twice a second
            holds on a fast device: on the Measure run, Lost and Found compared {N.laptopLostFound} pictures a second at
            the processor’s own speed and {N.phoneSlowestLostFound} a second slowed six times (
            <Out href={measureRun}>the run</Out>). {timingCaveat}
          </p>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section id="offline-and-storage" title={SECTIONS[3].title}>
          <p className="lead">
            safeos.sh is a set of static files, and a service worker stores its pages, scripts, styles and everyday images on your first visit.
            After that the pages, the motion and sound checks and Lost and Found open with no connection, and People
            and Wildlife do once their model is saved. What the app keeps stays in this browser’s storage until you
            clear it or the browser deletes it.
          </p>

          <Flow spec={D4A} />

          <h3>The build and the service worker</h3>
          <p>
            The site is a static export: every page is a file, and GitHub Pages serves them (
            <Code file="~/next.config.js" from={5} to={6} />,{' '}
            <Code file=".github/workflows/deploy-pages.yml" from={115} to={136} />). After the export, a script lists
            every file to keep and writes the list, with one SHA-256 digest of all of them, into the first line of the
            service worker. It leaves out the home page’s recordings and their posters (the worker saves the posters later, on
            their own), and the capture pictures, the social card, the screenshots and the Lost and Found example (
            <Code file="~/scripts/generate-offline-manifest.mjs" from={17} to={49} />).
          </p>
          <p>
            The worker stores the whole list or nothing, then takes over (
            <Code file="~/public/sw.js" from={56} to={73} />): <code>cache.addAll</code> fails when any one file does
            not answer with a success (
            <Out href="https://developer.mozilla.org/en-US/docs/Web/API/Cache/addAll">MDN</Out>). On taking over it keeps
            the build that ran last, deletes the older ones and takes the open pages (
            <Code file="~/public/sw.js" from={102} to={118} />). It answers from the build’s cache first, finds a page
            by its path, and with no connection answers a page with <code>/offline.html</code> and any other file with
            an error (<Code file="~/public/sw.js" from={142} to={183} />). Every page registers the worker when it loads
            (<Code file="~/src/app/layout.tsx" from={206} to={214} />), this one included, so in a browser that runs
            service workers this visit has started storing the app’s files. Before each deploy, a check in Chromium opens only the home page, goes offline and
            opens the Wildlife page it never visited (
            <Code file="~/scripts/check-offline-start.mjs" from={46} to={51} />); it runs no watch, and no phone was
            tried.
          </p>

          <h3>Where things are kept</h3>
          <p>
            The app keeps its records in the IndexedDB database <code>{N.dbName}</code>, version {N.dbVersion} (
            <Code file="~/src/lib/client-db.ts" from={314} to={320} />,{' '}
            <Code file="~/src/lib/client-db.ts" from={356} to={475} />), in localStorage and in Cache Storage:
          </p>
          <StorageTable />
          <p>
            Clear all data on this device empties both databases, deletes the caches whose names start with{' '}
            <code>safeos</code> and removes the app’s keys from localStorage (
            <Code file="~/src/lib/local-data.ts" from={21} to={66} />). Tabs agree that one watch runs on a device
            through a BroadcastChannel named <code>safeos</code> (
            <Code file="~/src/lib/tab-channel.ts" from={75} to={75} />), which carries messages between pages of the
            same origin inside the browser (
            <Out href="https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel">MDN</Out>).
          </p>

          <h3>What leaves the device</h3>
          <p>
            Four connections, each with when it happens, who sees what and how to stop it. The privacy page shows the
            same table from the same component (<Code file="~/src/components/DeviceConnections.tsx" from={29} to={54} />
            ).
          </p>
          <DeviceConnections />
          <p>
            GitHub’s own words on Pages: “the visitor’s IP address is logged and stored for security purposes” (
            <Out href="https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages">
              GitHub Docs
            </Out>
            ). Spoken alerts use a voice on this device unless you chose an online one (
            <Code file="~/src/lib/tts-alerts.ts" from={98} to={121} />); a browser marks each voice as on the device or
            a remote service (
            <Out href="https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService">MDN</Out>).
          </p>

          <h3>Limits</h3>
          <ul>
            <li>
              What a browser keeps for a site is best-effort, and the app does not ask for persistent storage. Safari, with
              cross-site tracking prevention on, deletes a site’s storage after seven days of browser use with no
              interaction with the site (
              <Out href="https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria">MDN</Out>
              ).
            </li>
            <li>
              Browsers slow the timers of a tab you cannot see; Firefox for Android waits at least 15 minutes in an
              inactive tab (<Out href="https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout">MDN</Out>).
              Keep the watching page open and in front.
            </li>
            <li>
              The app keeps no screen awake: it does not use the Screen Wake Lock API (
              <Out href="https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API">MDN</Out>).
            </li>
            <li>
              Notifications come from the open page. The app makes no push subscription, so nothing alerts with the
              browser closed; the worker’s push handler has nothing that subscribes to it (
              <Code file="~/public/sw.js" from={185} to={190} />).
            </li>
          </ul>

          <ReadMore href={blog('how-a-pwa-works-offline')} title="How a PWA works offline: precaching and browser storage" />
          <p>
            Code: <Code file="~/public/sw.js" />, <Code file="~/scripts/generate-offline-manifest.mjs" />,{' '}
            <Code file="~/scripts/check-offline-start.mjs" />, <Code file="~/src/lib/client-db.ts" />. Documents:{' '}
            <Out href={doc('LOCAL-DATA.md')}>
              <code>docs/LOCAL-DATA.md</code>
            </Out>
            ,{' '}
            <Out href={doc('MODELS-AND-OFFLINE.md')}>
              <code>docs/MODELS-AND-OFFLINE.md</code>
            </Out>
            , and the <Link href="/privacy/">privacy page</Link>.
          </p>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section id="server" title={SECTIONS[4].title}>
          <p className="lead">
            You can run the SafeOS server on your own machine with Docker. In the Hybrid and AI queue modes, the Motion
            and sound page sends it a frame while a check is over its line. At this commit that message names no
            stream, so the server refuses it, and its models read none of the web app’s frames. A frame on a stream the
            server holds is described with vision models through Ollama, and the server can send alerts by email, SMS,
            Telegram or push. safeos.sh itself has no server of Frame’s behind it.
          </p>

          <Flow spec={D5} />

          <h3>What it runs on</h3>
          <p>
            The server is Node.js 20 with Express and <code>ws</code>, run from its TypeScript sources through{' '}
            <code>tsx</code>, and keeps its records in SQLite through <code>@framers/sql-storage-adapter</code>, with
            better-sqlite3 first (<Code file="Dockerfile" from={18} to={26} />,{' '}
            <Code file="src/api/server.ts" from={9} to={13} />, <Code file="src/db/index.ts" from={51} to={55} />).{' '}
            <code>docker compose</code> starts Ollama, a step that pulls the models, the API and the web app, and
            publishes their ports on 127.0.0.1 only; Redis starts only with the <code>with-redis</code> profile and is
            not published (<Code file="docker-compose.yml" from={21} to={178} />); a CI job
            fails a compose file in which a service other than the Caddy proxy publishes a port beyond this machine (
            <Code file=".github/workflows/ci.yml" from={418} to={432} />). Images of the API and the web app are
            published to ghcr.io from master (<Code file=".github/workflows/docker-publish.yml" from={5} to={6} />,{' '}
            <Code file=".github/workflows/docker-publish.yml" from={72} to={72} />).
          </p>

          <h3>What reaches it, and what it keeps</h3>
          <p>
            Only the Motion and sound page sends frames, and only in the Hybrid or AI queue mode on Settings, Models,
            with a saved server address, while motion, sound or picture change is over its line. The default setting,{' '}
            {N.defaultPresetName}, uses Hybrid, so saving a server address is enough to start (
            <Code file="~/src/app/monitor/page.tsx" from={727} to={760} />,{' '}
            <Code file="~/src/stores/settings-store.ts" from={342} to={359} />). A frame is a JPEG at quality{' '}
            {N.serverFrameQuality}, sent at most once each analysis interval, {N.analysisIntervalS} s under{' '}
            {N.defaultPresetName} (<Code file="~/src/components/CameraFeed.tsx" from={555} to={592} />). People and
            Wildlife send nothing to it.
          </p>
          <p>
            The page’s message carries no <code>streamId</code> and puts its picture under <code>frame</code>, where the
            server reads <code>imageData</code>, so the server answers each one with <code>STREAM_FORBIDDEN</code> and
            keeps none (<Code file="~/src/app/monitor/page.tsx" from={748} to={760} />,{' '}
            <Code file="src/api/server.ts" from={408} to={414} />). For a frame on a stream it holds, the server takes a
            decodable JPEG, PNG or WebP of up to {N.serverFrameMiB} MiB and{' '}
            {N.serverFrameMegapixels} megapixels, and up to {N.serverFramesPerMinute} frames a minute from one profile (
            <Code file="src/api/server.ts" from={72} to={75} />, <Code file="src/api/server.ts" from={485} to={512} />).
            It keeps a frame for {N.serverBufferMinutes} minutes (<Code file="src/db/index.ts" from={26} to={26} />,{' '}
            <Code file="src/db/index.ts" from={442} to={448} />), and queues it for a look when its motion is{' '}
            {N.serverQueueMotion} or more or its sound {N.serverQueueSound} or more (
            <Code file="src/api/server.ts" from={573} to={590} />). It answers pages from listed origins only: safeos.sh,
            the phone apps and local addresses, or the ones you set in <code>SAFEOS_ALLOWED_ORIGINS</code> (
            <Code file="src/api/server.ts" from={96} to={132} />).
          </p>

          <h3>How it reads a frame</h3>
          <p>
            Moondream takes a first look; when it reports a concern, <code>llava:7b</code> takes a closer one (
            <Code file="src/queues/analysis-queue.ts" from={271} to={302} />). Ollama lists them at {N.moondreamGB} GB
            and {N.llavaGB} GB (<Out href="https://ollama.com/library/moondream">moondream</Out>,{' '}
            <Out href="https://ollama.com/library/llava">llava</Out>). Only when Ollama is down or fails, and only with
            cloud keys set, the server tries OpenRouter, then OpenAI, then Anthropic, each with the frame, until one
            answers (<Code file="src/lib/analysis/cloud-fallback.ts" from={72} to={106} />). Alerts go to
            the channels you set up, browser push, Telegram, SMS and email, with quiet hours and a{' '}
            {N.serverCooldownMinutes}-minute cooldown, and the server runs {N.serverAnalysesAtOnce} analyses at once (
            <Code file="src/queues/analysis-queue.ts" from={55} to={58} />,{' '}
            <Code file="src/lib/alerts/notification-manager.ts" from={9} to={12} />).
          </p>
          <p>
            Moondream is under the Apache License 2.0, as its makers list it (
            <Out href="https://huggingface.co/vikhyatk/moondream2">moondream2</Out>), and LLaVA’s makers add usage
            notices for its training data and base model (
            <Out href="https://github.com/haotian-liu/LLaVA">LLaVA</Out>). Ollama pulls both on your own server.
          </p>

          <ReadMore href={blog('self-hosted-camera-ai-ollama')} title="Self-hosted camera AI with Ollama, Moondream and LLaVA" />
          <p>
            Code: <Code file="src/api/server.ts" />, <Code file="src/queues/analysis-queue.ts" />,{' '}
            <Code file="src/lib/analysis/cloud-fallback.ts" />. Documents:{' '}
            <Out href={doc('DOCKER.md')}>
              <code>docs/DOCKER.md</code>
            </Out>
            ,{' '}
            <Out href={doc('DEPLOYMENT.md')}>
              <code>docs/DEPLOYMENT.md</code>
            </Out>
            .
          </p>

          <h3>Limits</h3>
          <p>
            At this commit the server refuses the Motion and sound page’s frames. A frame it accepts stays{' '}
            {N.serverBufferMinutes} minutes, and its analysis and alerts stay after it. With a cloud key set, frames
            can reach a cloud provider. Nothing measures the server models’ answers.
          </p>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <Section id="built-and-tested" title={SECTIONS[5].title}>
          <p className="lead">
            Every pull request runs the server and web checks, browser walks that feed Chromium’s fake camera a clip
            in the public domain, and screenshots of the public pages in both looks. Every push to master is then
            measured on slowed processors, deploys only after an offline start check passes, and the live home page is
            compared with the build.
          </p>

          <Flow spec={D6} />

          <h3>The workflows</h3>
          <p>
            Every workflow runs on GitHub’s <code>ubuntu-24.04</code> runners. CI runs on pull requests and master (
            <Code file=".github/workflows/ci.yml" from={12} to={16} />) with these jobs: server type check and lint,
            server tests, server build, web app type check and lint, web app tests, the alert walk, the Lost and Found
            walks, compose ports and account form pictures (
            <Code file=".github/workflows/ci.yml" from={34} to={450} />). Pictures runs on pull requests (
            <Code file=".github/workflows/pictures.yml" from={39} to={52} />); Measure runs on master (
            <Code file=".github/workflows/measure.yml" from={10} to={13} />); Deploy builds on pull requests and
            deploys from master (<Code file=".github/workflows/deploy-pages.yml" from={17} to={22} />,{' '}
            <Code file=".github/workflows/deploy-pages.yml" from={120} to={136} />).
          </p>

          <h3>A fake camera fed a real clip</h3>
          <p>
            The alert walk turns the committed sample clip, under CC0 1.0 (
            <Out href={codeUrl('apps/guardian-ui/public/home/sample-clip.json')}>its record</Out>), into a{' '}
            <code>.y4m</code> file for Chromium’s fake camera and a <code>.wav</code> file for its fake microphone (
            <Code file=".github/workflows/ci.yml" from={231} to={242} />). It walks the repeating alert, the alert
            pictures and their box and the notifications in Chromium; under Firefox those camera walks skip, and
            Firefox runs one check of its own, on Settings, Notifications (
            <Code file=".github/workflows/ci.yml" from={215} to={282} />). The Lost and Found walks feed the fake camera
            a striped clip they write themselves and walk setup, the watch and a sighting’s entry with the camera’s
            picture beside the pet’s photo (<Code file=".github/workflows/ci.yml" from={296} to={361} />).
          </p>

          <h3>Measure, the words test, contrast and the deploy</h3>
          <p>
            Measure loads the built site in Chromium as a phone class and a laptop class, with the processor slowed by
            factors of {listOf(N.slowdowns.map((s) => `${s}`))}, and records the watch, the model and Lost and Found without
            judging them (<Out href={doc('PERFORMANCE.md')}>
              <code>docs/PERFORMANCE.md</code>
            </Out>
            ). Its Wildlife probe watches the sample clip with Wildlife’s own timer, gate and model (
            <Code file="~/scripts/wildlife-probe.mjs" from={1} to={2} />). A test reads the source of the public pages,
            this one included, and fails on claims the code does not back, each listed with what the code does instead (
            <Code file="~/tests/public-pages-say-what-is-true.test.ts" from={73} to={90} />,{' '}
            <Code file="~/tests/public-pages-say-what-is-true.test.ts" from={171} to={391} />). Pictures reads contrast
            from the screenshots’ own pixels (<Code file=".github/workflows/pictures.yml" from={192} to={192} />).
            Before each deploy the offline start check runs; after it, the live home page’s SHA-256 is compared with
            the build’s (<Code file=".github/workflows/deploy-pages.yml" from={103} to={104} />,{' '}
            <Code file=".github/workflows/deploy-pages.yml" from={137} to={165} />).
          </p>

          <ReadMore href={blog('playwright-fake-camera-ci')} title="Playwright fake camera: testing a webcam app in CI" />
          <p>
            The <Out href={`${REPOSITORY}/actions`}>Actions page</Out>. Documents:{' '}
            <Out href={doc('DEVELOPMENT.md')}>
              <code>docs/DEVELOPMENT.md</code>
            </Out>
            ,{' '}
            <Out href={doc('PERFORMANCE.md')}>
              <code>docs/PERFORMANCE.md</code>
            </Out>
            .
          </p>

          <h3>Limits</h3>
          <p>
            No test runs People’s watch with the real model at its real line; Measure’s probe runs Wildlife’s real
            gate and model. Unit tests fix the model’s answers instead of running it. No real phone is measured, and nothing measures how often People, Wildlife or
            Lost and Found is right or wrong.
          </p>
        </Section>

        {/* ------------------------------------------------------------------ */}
        <section id="credits" aria-labelledby="credits-heading" className="scroll-mt-20">
          <h2 id="credits-heading">Credits and licences</h2>
          <p>
            Object detection:{' '}
            <Out href="https://www.npmjs.com/package/@tensorflow-models/coco-ssd">COCO-SSD</Out>,{' '}
            <Out href="https://www.kaggle.com/models/tensorflow/ssdlite-mobilenet-v2">ssdlite_mobilenet_v2</Out>, by the
            TensorFlow authors, Apache License 2.0, trained on the COCO dataset. COCO’s annotations are © COCO
            Consortium, <Out href="https://cocodataset.org/#termsofuse">CC BY 4.0</Out>. TensorFlow.js, Apache License
            2.0. Every package SafeOS ships and its licence: <a href="/third-party-notices.txt">third-party notices</a>.
          </p>
          <p>
            SafeOS is open source under the <Out href={codeUrl('LICENSE')}>MIT License</Out>; the built site also
            ships packages and fonts under their own licences. This page describes the code at commit{' '}
            <Out href={`${REPOSITORY}/tree/${CODE_COMMIT}`}>
              <code>{CODE_COMMIT.slice(0, 7)}</code>
            </Out>
            .
          </p>
          <p>
            TensorFlow, the TensorFlow logo and any related marks are trademarks of Google Inc. Docker and the Docker
            logo are trademarks or registered trademarks of Docker, Inc. in the United States and/or other countries.
            Other product names belong to their owners; SafeOS is not affiliated with them.
          </p>
        </section>
      </ArticleFrame>
    </>
  );
}
