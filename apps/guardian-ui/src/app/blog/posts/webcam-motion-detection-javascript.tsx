/**
 * Post: Webcam motion detection in JavaScript, plus sound levels
 *
 * How the Motion and sound page reads the camera and the microphone with no
 * model: the canvas and its pixels, frame differencing on a grid of samples,
 * the box round what moved, the picture-change check against an older frame,
 * the sound level from the Web Audio API, and the rules that turn readings
 * into an alert. Every number in a sentence is read from the app's own
 * constants through app/how-it-works/numbers or the stores; quoted code is the
 * code at the commit app/how-it-works/code names.
 *
 * @module app/blog/posts/webcam-motion-detection-javascript
 */

import Link from 'next/link';
import { Code, Out } from '@/app/how-it-works/code';
import { D2B, Flow, TwoFrames } from '@/app/how-it-works/diagrams';
import { N, listOf } from '@/app/how-it-works/numbers';
import { DEFAULT_ALERT_ESCALATION_LEVELS, DEFAULT_PRESETS } from '@/stores/settings-store';
import { lineForSensitivity } from '@/lib/watch-numbers';
import { USE_PAGE } from '@/lib/uses';
import { Excerpt, type PostEntry } from './parts';

const SLUG = 'webcam-motion-detection-javascript';
const TITLE = 'Webcam motion detection in JavaScript, plus sound levels';

const MDN_GET_CONTEXT = 'https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/getContext';
const MDN_IMAGE_DATA = 'https://developer.mozilla.org/en-US/docs/Web/API/ImageData/data';
const WEB_AUDIO = 'https://webaudio.github.io/web-audio-api/';
const MDN_MIN_DB = 'https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/minDecibels';
const MDN_MAX_DB = 'https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/maxDecibels';
const MDN_SMOOTHING = 'https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/smoothingTimeConstant';
const MDN_SET_INTERVAL = 'https://developer.mozilla.org/en-US/docs/Web/API/Window/setInterval';
const MDN_INACTIVE_TABS = 'https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout#timeouts_in_inactive_tabs';
const MDN_WAKE_LOCK = 'https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API';

const whole = (value: number) => new Intl.NumberFormat('en').format(value);
const defaultPreset = DEFAULT_PRESETS.maximum;
const SOUND_LINE = lineForSensitivity(defaultPreset.audioSensitivity);
const LEVEL_NAMES = [...DEFAULT_ALERT_ESCALATION_LEVELS].sort((a, b) => a.level - b.level).map((level) => level.name);
/** An example sample rate for the width of one bin: sample rate over the analyser's size. */
const EXAMPLE_RATE = 48_000;

export const post: PostEntry = {
  slug: SLUG,
  title: TITLE,
  description: `How SafeOS compares webcam frames in JavaScript ${N.checksPerSecond} times a second, reads a sound level with the Web Audio API, and turns both into alerts.`,
  date: 'November 28, 2026',
  author: 'Frame.dev Team',
  readTime: '10 min read',
  tags: ['javascript', 'motion-detection', 'web-audio', 'canvas'],
  content: (
    <>
      <p className="lead">
        SafeOS’s Motion and sound page compares camera frames {N.checksPerSecond} times a second and reads
        the microphone’s level {N.readsPerSecond} times a second, in plain JavaScript with no model. This
        post goes through that code: pixels read from a canvas, frame differencing on a grid of samples, the
        box drawn round what moved, a second check against an older frame, a level from the Web Audio API,
        and the rules that turn a reading into an alert.
      </p>

      <p>
        The same loops in brief, beside the rest of SafeOS, are in the motion and sound section of{' '}
        <Link href="/how-it-works/#motion-and-sound">how SafeOS watches a room in your browser</Link>. The
        earlier post on <Link href="/blog/how-safeos-guardian-works/">how SafeOS Guardian checks for motion before it runs a model</Link>{' '}
        follows a frame from this check to the detection model, and{' '}
        <Link href="/blog/object-detection-in-the-browser/">object detection in the browser</Link> takes that
        model apart. Nothing in this post loads one. The same checks run when you use{' '}
        <Link href={USE_PAGE.petOut}>an old phone as a pet camera while you are out</Link> or{' '}
        <Link href={USE_PAGE.babyNap}>an old phone as a nap monitor</Link>.
      </p>

      <h2>Reading frames: the camera, a canvas and getImageData every {N.motionMs} ms</h2>

      <p>
        The page asks the browser for a camera of {N.cameraWidth} by {N.cameraHeight}, as an{' '}
        <code>ideal</code>, and for the back camera when the person has chosen none (
        <Code file="~/src/lib/camera-constraints.ts" from={10} to={19} />). Once the video plays, one timer
        in the camera feed does the rest:
      </p>

      <Excerpt file="~/src/components/CameraFeed.tsx" from={456} to={465}>{`const interval = setInterval(() => {
  if (!videoRef.current || videoPausedRef.current) return;

  // Draw current frame
  canvas.width = videoRef.current.videoWidth || 640;
  canvas.height = videoRef.current.videoHeight || 480;
  ctx.drawImage(videoRef.current, 0, 0);

  // Get current frame data
  const currentFrame = ctx.getImageData(0, 0, canvas.width, canvas.height);`}</Excerpt>

      <p>
        The canvas takes the video’s own size, so at the size the page asks for one frame is{' '}
        {whole(N.cameraWidth * N.cameraHeight)} pixels. <code>getImageData</code> returns them as one flat
        array, four bytes a pixel in the order red, green, blue and alpha (
        <Out href={MDN_IMAGE_DATA}>MDN</Out>), {whole(N.cameraWidth * N.cameraHeight * 4)} bytes a frame. The
        context is made with <code>willReadFrequently: true</code> (
        <Code file="~/src/components/CameraFeed.tsx" from={453} to={453} />), which MDN says forces a software
        2D canvas and “can save memory when calling getImageData() frequently” (
        <Out href={MDN_GET_CONTEXT}>MDN, Mozilla Contributors, CC BY-SA 2.5</Out>).
      </p>

      <p>
        At the end of each tick the frame is kept for the next one (
        <Code file="~/src/components/CameraFeed.tsx" from={512} to={514} />), so every comparison below is
        between two frames {N.motionMs} ms apart. A paused video skips the tick. People and Wildlife shrink
        their frames to {N.canvasWidth} by {N.canvasHeight} before they compare anything; this page keeps
        every pixel the camera gives.
      </p>

      <h2>
        Frame differencing: one sample in {N.samplesShare}, {N.greyStep} levels, a share against the line
      </h2>

      <p>The motion check is one function of a few lines:</p>

      <Excerpt file="~/src/lib/motion-detection.ts" from={99} to={116}>{`// Iterate over pixels with downsampling
for (let y = 0; y < height; y += DOWNSAMPLE) {
  for (let x = 0; x < width; x += DOWNSAMPLE) {
    const i = (y * width + x) * 4;

    // Calculate grayscale for comparison
    const prevGray = (prev[i] + prev[i + 1] + prev[i + 2]) / 3;
    const currGray = (curr[i] + curr[i + 1] + curr[i + 2]) / 3;

    // Check if pixel changed significantly
    if (Math.abs(prevGray - currGray) > PIXEL_THRESHOLD) {
      changedPixels++;
    }
    totalPixels++;
  }
}

return totalPixels > 0 ? changedPixels / totalPixels : 0;`}</Excerpt>

      <p>
        It steps {N.downsample} pixels along each row and {N.downsample} rows down, so it reads one pixel in{' '}
        {N.samplesShare}. Each sample’s grey is the plain mean of its red, green and blue, and a sample
        counts as changed when the two greys differ by more than {N.greyStep} of 255 levels (
        <Code file="~/src/lib/motion-detection.ts" from={70} to={74} />). The result is the share of samples
        that changed, from 0 to 1, which the camera feed rounds to a whole number from 0 to 100 (
        <Code file="~/src/components/CameraFeed.tsx" from={496} to={499} />). A share does not grow with the
        camera’s resolution, so one line serves every camera.
      </p>

      <p>
        The line is 100 minus the motion sensitivity the person sets (
        <Code file="~/src/app/monitor/page.tsx" from={828} to={828} />). The default setting,{' '}
        {N.defaultPresetName}, has a motion sensitivity of {N.defaultMotionSensitivity}, so its line is{' '}
        {N.defaultMotionLine} per cent of the samples (
        <Code file="~/src/stores/settings-store.ts" from={342} to={359} />;{' '}
        <Code file="~/src/stores/settings-store.ts" from={685} to={687} />). A higher sensitivity lowers the
        line and gives more alerts.
      </p>

      <p>
        By default the check reads one zone, Full Screen (
        <Code file="~/src/stores/settings-store.ts" from={474} to={483} />). Where the person draws zones,
        each zone gets its own share, a zone can carry its own sensitivity, and the zone that stands
        highest over its own line is the one an alert reads (
        <Code file="~/src/components/CameraFeed.tsx" from={484} to={495} />;{' '}
        <Code file="~/src/app/monitor/page.tsx" from={1213} to={1227} />).
      </p>

      <TwoFrames />

      <h2>
        Where it moved: the {N.regionColumns} by {N.regionRows} grid and the box
      </h2>

      <p>
        The share says how much of the picture changed, not where. That is worked out once, when an alert
        is raised, not on every check: the page compares the check’s two frames again, cell by cell over a{' '}
        {N.regionColumns} by {N.regionRows} grid, with the same grey and the same step (
        <Code file="~/src/lib/motion-detection.ts" from={234} to={288} />). A cell is kept when its own share
        of changed samples reaches the line that raised the alert, with a ceiling the code sets:
      </p>

      <Excerpt file="~/src/app/monitor/page.tsx" from={1253} to={1257}>{`// A cell counts at the line that raised the alert, up to the detector's own 10 per cent, so a
// change spread thin over the picture keeps its box.
frames?.previous
  ? boxFromCells(detectRegionalMotion(frames.previous, frame, Math.max(0.001, Math.min(0.1, best.threshold / 100))), frame.width, frame.height, zone)
  : null,`}</Excerpt>

      <p>
        The box goes round the cells kept, inside the zone that set the alert off where zones are drawn,
        and it is drawn on the picture the alert keeps (
        <Code file="~/src/app/monitor/page.tsx" from={1243} to={1260} />).
      </p>

      <h2>Picture change: luminance, the frame two back, severity from the ratio</h2>

      <p>
        Picture change is a second check on the same canvas in the same tick, run when the setting turns it
        on; {N.defaultPresetName} does (
        <Code file="~/src/stores/settings-store.ts" from={354} to={354} />;{' '}
        <Code file="~/src/components/CameraFeed.tsx" from={467} to={474} />). It reads every pixel, or every
        second one under a sleep setting (
        <Code file="~/src/app/monitor/page.tsx" from={1651} to={1658} />), and weighs the three colours:
      </p>

      <Excerpt file="~/src/lib/pixel-detection.ts" from={415} to={426}>{`// Calculate weighted difference
const rDiff = Math.abs(current.data[i] - previous.data[i]);
const gDiff = Math.abs(current.data[i + 1] - previous.data[i + 1]);
const bDiff = Math.abs(current.data[i + 2] - previous.data[i + 2]);

const weightedDiff = (
  rDiff * colorWeight.r +
  gDiff * colorWeight.g +
  bDiff * colorWeight.b
);

if (weightedDiff > pixelThreshold) {`}</Excerpt>

      <p>
        The weights are the ones the code calls luminance weights, {N.luminance.r} for red, {N.luminance.g}{' '}
        for green and {N.luminance.b} for blue (
        <Code file="~/src/lib/pixel-detection.ts" from={70} to={79} />), applied to each colour’s own change.
        A pixel counts when that weighted change is over (100 minus the sensitivity) times 2.55 levels (
        <Code file="~/src/lib/pixel-detection.ts" from={318} to={319} />). The page passes 100 minus the
        setting’s picture line as the sensitivity (
        <Code file="~/src/app/monitor/page.tsx" from={1653} to={1653} />), so under {N.defaultPresetName} a
        pixel counts at more than {N.pictureLevel} of 255. The check says yes when {N.pictureShare} per cent
        of the pixels it read have changed, and an {N.pictureGrid} by {N.pictureGrid} grid marks the cells
        where the change is (
        <Code file="~/src/lib/pixel-detection.ts" from={473} to={510} />).
      </p>

      <p>The order of two lines decides which frame it compares with:</p>

      <Excerpt file="~/src/lib/pixel-detection.ts" from={272} to={282}>{`analyzeImageData(currentFrame: ImageData): PixelDetectionResult {
  if (!this.isEnabled) {
    return this.createEmptyResult();
  }

  const previousFrame = this.frameBuffer.getPrevious();
  this.frameBuffer.push(this.cloneImageData(currentFrame));

  if (!previousFrame) {
    return this.createEmptyResult();
  }`}</Excerpt>

      <p>
        The buffer holds the last three frames, and <code>getPrevious()</code> returns the one before the
        newest stored (<Code file="~/src/lib/pixel-detection.ts" from={133} to={160} />). It is read before
        the new frame goes in, so the new frame is compared with the frame from two ticks back,{' '}
        {N.pictureBackMs} ms earlier, where the motion check compares with the frame {N.motionMs} ms earlier.
        A slow change has twice as long to pass this check’s line.
      </p>

      <p>
        A picture-change alert’s severity is how many times over its line the reading is: the share of
        changed pixels over the {N.pictureShare} per cent line, the same ratio the page’s meter shows (
        <Code file="~/src/lib/watch-meters.ts" from={47} to={60} />). So {N.pictureRatios.medium},{' '}
        {N.pictureRatios.high} and {N.pictureRatios.critical} times the line give medium, high and critical:
      </p>

      <Excerpt file="~/src/app/monitor/page.tsx" from={1390} to={1398}>{`const severity: AlertSeverity | null = !triggered
  ? null
  : ratioNow >= 10 ? 'critical' : ratioNow >= 5 ? 'high' : ratioNow >= 2 ? 'medium' : 'low';
const outcome = readDetector(pixelEventRef.current, now, severity, {
  severitySeconds: severity ? getCooldownForSeverity(severity) : undefined,
  cooldownPeriodSeconds: timingSettings.cooldownPeriod,
  // Require sustained pixel change (especially for very low thresholds)
  sustainedMs: Math.max(150, timingSettings.minimumMotionDuration / 2),
});`}</Excerpt>

      <h2>Sound: AnalyserNode, {N.bins} bins, and why the number is not decibels</h2>

      <p>
        When sound is on and the camera came with a live microphone track, the camera feed opens an{' '}
        <code>AudioContext</code>, makes a source from the camera’s stream and connects it to an{' '}
        <code>AnalyserNode</code> whose <code>fftSize</code> is {N.analyserSize} (
        <Code file="~/src/components/CameraFeed.tsx" from={411} to={418} />). The Web Audio specification
        defines the analyser’s <code>frequencyBinCount</code> as “Half the FFT size” (
        <Out href={WEB_AUDIO}>Web Audio API, W3C</Out>), so each reading has {N.bins} bins. Every{' '}
        {N.audioMs} ms the page reads them (
        <Code file="~/src/components/CameraFeed.tsx" from={523} to={542} />) and turns them into one level:
      </p>

      <Excerpt file="~/src/lib/audio-levels.ts" from={172} to={184}>{`export function getAudioLevel(analyser: AnalyserNode, range: PitchRange | null = null): number {
  const bufferLength = analyser.frequencyBinCount;
  const dataArray = new Uint8Array(bufferLength);
  analyser.getByteFrequencyData(dataArray);

  if (!range) {
    // Root mean square of every bin: the level saved sensitivities were set against.
    let sum = 0;
    for (let i = 0; i < bufferLength; i++) {
      sum += dataArray[i] * dataArray[i];
    }
    return Math.sqrt(sum / bufferLength) / 255;
  }`}</Excerpt>

      <p>
        The level is the root mean square of the bins’ byte values, over 255. The camera feed rounds it to a
        whole number from 0 to 100, and the sound line is 100 minus the sound sensitivity: {SOUND_LINE} under{' '}
        {N.defaultPresetName} (<Code file="~/src/app/monitor/page.tsx" from={1299} to={1302} />).
      </p>

      <p>
        What those bytes hold explains why the result is not a decibel reading. The specification converts
        each bin’s smoothed magnitude to decibels, and for <code>getByteFrequencyData()</code> the value “is
        clipped to lie between minDecibels and maxDecibels and then scaled to fit in an unsigned byte such
        that minDecibels is represented by the value 0 and maxDecibels is represented by the value 255” (
        <Out href={WEB_AUDIO}>Web Audio API, W3C</Out>). The defaults are −100 dB and −30 dB, where 0 dB is the
        loudest possible sound (<Out href={MDN_MIN_DB}>MDN</Out>, <Out href={MDN_MAX_DB}>MDN</Out>), and the
        bins are averaged over time with a smoothing constant of 0.8 (
        <Out href={MDN_SMOOTHING}>MDN</Out>). SafeOS sets none of the three, so it reads the browser’s
        defaults. The level is a place on that scale. It is not a measure of sound pressure, and a different
        microphone, or the same one at another input level, reads the same room differently.
      </p>

      <p>
        A pitch range the person chooses on the Detection settings changes two things: the analyser grows to{' '}
        {N.pitchAnalyserSize} points, and only the bins inside the range count (
        <Code file="~/src/lib/audio-levels.ts" from={104} to={137} />). One bin is the sample rate over the
        analyser’s size wide, so at {whole(EXAMPLE_RATE)} Hz a bin is about{' '}
        {Math.round(EXAMPLE_RATE / N.pitchAnalyserSize)} Hz at {N.pitchAnalyserSize} points and{' '}
        {Math.round(EXAMPLE_RATE / N.analyserSize)} Hz at {N.analyserSize}.
      </p>

      <p>
        The page keeps no recording of the microphone: it reads a level. A server the person connects
        receives that level as a number beside a frame (
        <Code file="~/src/app/monitor/page.tsx" from={748} to={760} />). Before the first watch on a device, the
        notice about alert pictures says: “Ask before you watch or listen to another adult or the people you live
        with. Laws on recording sound differ by place” (
        <Code file="~/src/components/alert-pictures/PicturesNotice.tsx" from={56} to={56} />,{' '}
        <Code file="~/src/lib/alert-pictures/words.ts" from={211} to={211} />).
      </p>

      <h2>From readings to an alert: windows, cooldowns, severity, five levels</h2>

      <p>
        Each kind of reading goes to one function with a severity, or with none when it is under the line.
        These are the lines that decide whether it raises an alert:
      </p>

      <Excerpt file="~/src/lib/alert-event.ts" from={177} to={193}>{`// Require sustained readings to avoid single-frame spikes and lighting flicker; with no
// sustained window asked for (a sighting's check), the first reading over the line starts it.
if (!event.active && timing.sustainedMs > 0) {
  if (event.aboveSince === null) {
    event.aboveSince = now;
    return { kind: 'quiet' };
  }
  if (now - event.aboveSince < timing.sustainedMs) return { kind: 'quiet' };
}

const severitySeconds = seconds(timing.severitySeconds, FALLBACK_SEVERITY_SECONDS);
const period = seconds(timing.cooldownPeriodSeconds, 0) || FALLBACK_COOLDOWN_PERIOD_SECONDS;
// A rise above the event's last alert is timed as a new event, so a rise
// to critical (no cooldown by default) alerts at once.
const rose = event.active && event.lastSeverity !== null && RANK[severity] > RANK[event.lastSeverity];
const waitSeconds = event.active && !rose ? Math.max(severitySeconds, period) : severitySeconds;
if (waitSeconds > 0 && now - event.lastAlertAt < waitSeconds * 1000) return { kind: 'held' };`}</Excerpt>

      <ul>
        <li>
          The first alert needs the reading to stay over the line for the sustained window. One frame over
          the line is not enough.
        </li>
        <li>
          While the event lasts, a repeat waits for the longer of the severity’s own cooldown and the
          Cooldown Period. A rise to a higher severity waits only for that severity’s cooldown.
        </li>
        <li>
          The event ends when readings stay under the line for the window (
          <Code file="~/src/lib/alert-event.ts" from={161} to={169} />).
        </li>
      </ul>

      <p>
        Motion’s window is the minimum motion duration. Sound uses the same window with a floor of its own,
        and picture change half of it with a floor (
        <Code file="~/src/app/monitor/page.tsx" from={1229} to={1234} />;{' '}
        <Code file="~/src/app/monitor/page.tsx" from={1302} to={1308} />;{' '}
        <Code file="~/src/app/monitor/page.tsx" from={1393} to={1398} />). The defaults:
      </p>

      <Excerpt file="~/src/stores/settings-store.ts" from={692} to={703}>{`timingSettings: {
  cooldownPeriod: 30,
  minimumMotionDuration: 500,
  emergencyEscalationDelay: 300, // 5 minutes
},
severityCooldowns: {
  info: 5,
  low: 10,
  medium: 30,
  high: 60,
  critical: 0, // No cooldown for critical alerts
},`}</Excerpt>

      <p>
        For motion and sound, severity is how many points over the line the reading is: under{' '}
        {N.severityPoints.medium} is low, and {N.severityPoints.medium}, {N.severityPoints.high} and{' '}
        {N.severityPoints.critical} points give medium, high and critical (
        <Code file="~/src/app/monitor/page.tsx" from={916} to={922} />). The first alert of an event adds a
        History entry, and its repeats count on that entry while nobody has acknowledged it (
        <Code file="~/src/app/monitor/page.tsx" from={1014} to={1044} />). Each alert keeps the picture of
        the moment, plays its sound and asks for a notification if the browser allows one (
        <Code file="~/src/app/monitor/page.tsx" from={1250} to={1280} />).
      </p>

      <p>
        An alert nobody acknowledges climbs {N.escalationLevels} levels, {listOf(LEVEL_NAMES)}. Each waits
        for its own delay after the one before, {listOf(N.escalationWaits.map((s) => `${s}`))} seconds, so
        the levels start at {listOf(N.escalationStarts.map((s) => `${s}`))} seconds, and each plays its own
        sound, louder than the last until it reaches full volume, which under {N.defaultPresetName} the first
        level already plays at (<Code file="~/src/stores/settings-store.ts" from={517} to={558} />;{' '}
        <Code file="~/src/components/AlertPanel.tsx" from={97} to={136} />). The top level loops until
        someone acknowledges it. A Lost and Found sighting takes no part in the climb (
        <Code file="~/src/components/AlertPanel.tsx" from={139} to={147} />).
      </p>

      <Flow spec={D2B} />

      <p>
        Stillness works the other way round. It is off until the person turns it on, they set its minutes
        from {N.stillnessMin} to {N.stillnessMax}, and every {N.stillnessCheckS} s the page checks how long
        it has been since a motion or picture-change reading last stayed over its line for its window (
        <Code file="~/src/stores/settings-store.ts" from={720} to={721} />;{' '}
        <Code file="~/src/lib/stillness-bounds.ts" from={10} to={14} />;{' '}
        <Code file="~/src/app/monitor/page.tsx" from={1460} to={1475} />;{' '}
        <Code file="~/src/app/monitor/page.tsx" from={1235} to={1239} />). The page on{' '}
        <Link href={USE_PAGE.elderlyParent}>an old phone as a camera for an elderly parent</Link> shows where it fits.
      </p>

      <h2>Limits</h2>

      <ul>
        <li>
          Both picture checks compare brightness and colour, with no idea of what moved. A light switched
          on, a camera adjusting its exposure, a curtain or a screen in view count as change.
        </li>
        <li>
          The sound level is a place on the browser’s scale, not decibels, and microphones differ.
        </li>
        <li>
          The checks run on timers. The time between calls can be longer than asked (
          <Out href={MDN_SET_INTERVAL}>MDN</Out>), and browsers slow the timers of an inactive tab, each by
          its own rules: Firefox for Android, for one, may unload such a tab entirely (
          <Out href={MDN_INACTIVE_TABS}>MDN</Out>). A hidden tab can check far less often, or not at all.
        </li>
        <li>
          SafeOS does not ask for a screen wake lock, the API that keeps a screen from dimming or locking (
          <Out href={MDN_WAKE_LOCK}>MDN</Out>), so nothing in it stops the device’s own screen timeout.
        </li>
        <li>
          Reading and comparing a full frame happens on the page’s main thread, beside everything else the
          page does.
        </li>
      </ul>

      <p>
        SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power
        or drop the camera, so stay within reach.
      </p>

      <p>
        Next:{' '}
        <Link href="/blog/image-similarity-by-colour-and-edges/">image similarity by colour histogram, k-means and edges</Link>,
        how Lost and Found compares the camera’s picture with a pet’s photos, again with no model.
      </p>

      <p>
        MDN quotations by Mozilla Contributors, CC BY-SA 2.5. The Web Audio API quotation is from the W3C
        specification. Other product names belong to their owners; SafeOS is not affiliated with them.
      </p>
    </>
  ),
};
