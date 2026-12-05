/**
 * Post: Object detection in the browser: COCO-SSD on TensorFlow.js
 *
 * How the People and Wildlife pages run one pretrained object-detection
 * model in the page: the loader, the agreement before the download, the
 * cache, the backend, the canvas, the gate before the model and what the
 * model returns. Every number in a sentence is read from the app's own
 * constants or the facts file through app/how-it-works/numbers; quoted code
 * is the code at the commit app/how-it-works/code names.
 *
 * @module app/blog/posts/object-detection-in-the-browser
 */

import Link from 'next/link';
import { Code, Out } from '@/app/how-it-works/code';
import { D1, Flow } from '@/app/how-it-works/diagrams';
import { N, listOf } from '@/app/how-it-works/numbers';
import { USE_PAGE } from '@/lib/uses';
import { Excerpt, type PostEntry } from './parts';

const SLUG = 'object-detection-in-the-browser';
const TITLE = 'Object detection in the browser: COCO-SSD on TensorFlow.js';

const TFJS_CORE = 'https://unpkg.com/@tensorflow/tfjs-core@4.22.0/dist/engine.js';
const TFJS_WEBGL = 'https://unpkg.com/@tensorflow/tfjs-backend-webgl@4.22.0/dist/base.js';
const TFJS_CPU = 'https://unpkg.com/@tensorflow/tfjs-backend-cpu@4.22.0/dist/base.js';
const TFJS_CANVAS = 'https://unpkg.com/@tensorflow/tfjs-backend-webgl@4.22.0/dist/canvas_util.js';
const COCO_SSD_INDEX = 'https://unpkg.com/@tensorflow-models/coco-ssd@2.2.3/dist/index.js';
const COCO_SSD_README = 'https://unpkg.com/@tensorflow-models/coco-ssd@2.2.3/README.md';
const KAGGLE_LISTING = 'https://www.kaggle.com/models/tensorflow/ssdlite-mobilenet-v2';
const MOBILENET_V2 = 'https://arxiv.org/abs/1801.04381';
const TF_PLATFORM = 'https://www.tensorflow.org/js/guide/platform_environment';
const MDN_GET_CONTEXT = 'https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/getContext';
const MODEL_ZOO = 'https://github.com/tensorflow/models/blob/master/research/object_detection/g3doc/tf1_detection_zoo.md';
const COCO_TERMS = 'https://cocodataset.org/#termsofuse';
const MS = (ms: number) => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`);

export const post: PostEntry = {
  slug: SLUG,
  title: TITLE,
  description: `How SafeOS runs COCO-SSD with TensorFlow.js: a download of ${N.modelMb} MB after a yes, Cache Storage, WebGL or the processor, a gate, and what the model returns.`,
  date: 'November 28, 2026',
  author: 'Frame.dev Team',
  readTime: '10 min read',
  tags: ['tensorflow.js', 'coco-ssd', 'object-detection', 'webgl'],
  content: (
    <>
      <p className="lead">
        SafeOS’s People and Wildlife pages run a pretrained object-detection model, COCO-SSD, with
        TensorFlow.js inside the page that watches. This post follows one camera frame through the code
        that does it: the agreement before a {N.modelMb} MB download, Cache Storage, the choice between
        WebGL and the processor, a {N.canvasWidth} by {N.canvasHeight} canvas, a gate that keeps the model
        idle while the picture holds still, and the boxes that come out. To try it on a feeder at home,{' '}
        <Link href={USE_PAGE.wildlife}>set up an old phone as a backyard wildlife camera</Link>.
      </p>

      <p>
        The short version, with the other parts of SafeOS beside it, is the models section of{' '}
        <Link href="/how-it-works/#models">how SafeOS watches a room in your browser</Link>. An earlier post,{' '}
        <Link href="/blog/how-safeos-guardian-works/">how SafeOS Guardian checks for motion before it runs a model</Link>,
        tells the same story in fewer steps. Here is the whole path:
      </p>

      <Flow spec={D1} />

      <h2>One model, one loader</h2>

      <p>
        Both pages call one function, <code>loadDetectionModel()</code> in{' '}
        <Code file="~/src/lib/detection-model.ts" from={76} to={108} />, and share the model it returns.
        That file is the only one in the web app that imports <code>@tensorflow-models/coco-ssd</code>. The
        Motion and sound page and the default Lost and Found watch load no model: they compare pixels with arithmetic, which{' '}
        <Link href="/blog/webcam-motion-detection-javascript/">the next post, on webcam motion detection in JavaScript</Link>,
        takes apart. These are the loader’s working lines:
      </p>

      <Excerpt file="~/src/lib/detection-model.ts" from={84} to={97}>{`const tf = await import('@tensorflow/tfjs');
const coco = await import('@tensorflow-models/coco-ssd');
await tf.setBackend('webgl');
await tf.ready();
if (!routerRegistered) {
  // TensorFlow's router contract uses null for a non-match, although its
  // published type omits null (the library is built without strict nulls).
  const router = (url: string | string[]) => url === MODEL_ROUTE
    ? tf.io.browserHTTPRequest(MODEL_URL, { fetchFunc: cachedModelFetch })
    : null;
  tf.io.registerLoadRouter(router as Parameters<typeof tf.io.registerLoadRouter>[0]);
  routerRegistered = true;
}
model = await coco.load({ base: 'lite_mobilenet_v2', modelUrl: MODEL_ROUTE });`}</Excerpt>

      <p>
        Both imports are dynamic, so the TensorFlow.js scripts load the first time the loader runs, not with
        the page. <code>MODEL_ROUTE</code> is an address of SafeOS’s own, <code>safeos-model://coco-ssd-v1</code>.
        The router registered for it turns a load of that address into an HTTP load of <code>MODEL_URL</code>,
        and gives TensorFlow.js a fetch function of SafeOS’s own for every request, which the section after
        next shows.
      </p>

      <h2>What the file is</h2>

      <p>
        <code>MODEL_URL</code> points at TensorFlow’s own copy on Google’s storage,{' '}
        <code>storage.googleapis.com/tfjs-models/savedmodel/ssdlite_mobilenet_v2/model.json</code> (
        <Code file="~/src/lib/detection-model-facts.ts" from={13} to={13} />). TensorFlow lists it on Kaggle as
        the TF.js deployment of <code>ssdlite_mobilenet_v2</code>, a network from its object detection model
        zoo trained on the COCO dataset, available as the <code>ssdlite_mobilenet_v2_coco_2018_05_09</code>{' '}
        archive, under the Apache License 2.0 and published on npm as <code>@tensorflow-models/coco-ssd</code>{' '}
        (<Out href={KAGGLE_LISTING}>TensorFlow’s listing</Out>). SSDLite is the object-detection framework the{' '}
        <Out href={MOBILENET_V2}>MobileNetV2 paper</Out> introduced for mobile networks. The npm package
        calls itself “a TensorFlow.js port of the COCO-SSD model” and knows {N.classes} classes of object (
        <Out href={COCO_SSD_README}>its README</Out>). At this commit the lockfile resolves{' '}
        <code>@tensorflow/tfjs</code> 4.22.0 and <code>@tensorflow-models/coco-ssd</code> 2.2.3 (
        <Code file="~/package-lock.json" from={2705} to={2716} />).
      </p>

      <p>
        The manifest, <code>model.json</code>, is {N.manifestBytes} bytes, and the weight files it lists hold{' '}
        {N.weightsBytes} bytes: {N.modelMb} MB in all. Every SafeOS page that states the size prints it from
        those two constants (<Code file="~/src/lib/detection-model-facts.ts" from={15} to={28} />). The
        manifest describes a graph of {N.graphNodes} nodes holding about {N.weightsMillions} million weights
        stored as 32-bit floats.
      </p>

      <h2>{N.modelMb} MB, only after a yes, kept in Cache Storage</h2>

      <p>
        Nothing downloads until setup is finished and the person presses the download key on People,
        Wildlife or Settings, Models. The hook those pages use, <code>useDetectionModel()</code>, starts the
        load on its own only when setup is complete and an agreement is already stored. Its{' '}
        <code>download()</code> stores the agreement under the localStorage key{' '}
        <code>safeos-detection-model-consent</code> and starts the load (
        <Code file="~/src/lib/detection-model.ts" from={110} to={127} />). Every request TensorFlow.js makes
        for the manifest and the weight files then goes through this function:
      </p>

      <Excerpt file="~/src/lib/detection-model.ts" from={42} to={60}>{`const cachedModelFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  let cache: Cache | null = null;
  try {
    if (typeof caches === 'undefined') throw new Error('Cache Storage is unavailable.');
    cache = await caches.open(MODEL_CACHE);
    const cached = await cache.match(url);
    if (cached) return cached;
  } catch (error) {
    cache = null;
    refuseStorage(error);
  }
  const response = await fetch(input, init);
  if (!response.ok) throw new Error(\`Model download returned HTTP \${response.status}.\`);
  if (cache) {
    try { await cache.put(url, response.clone()); } catch (error) { refuseStorage(error); }
  }
  return response;
};`}</Excerpt>

      <p>
        A response already in the cache comes back without touching the network. A new one is written to the
        cache <code>{N.modelCache}</code> and only then handed to TensorFlow.js, so a model the page reports as saved
        is also there for the next start without a connection. Where the browser has no Cache Storage or
        refuses the write, as a private window or a full quota can, the model still loads from the network
        and the page says it is not saved.
      </p>

      <p>
        Each file is stored under its own address, so a download cut short leaves some files and not others.
        The page says the model is on this device only when the agreement is stored and the manifest and every
        weight file the manifest lists are in the cache (
        <Code file="~/src/lib/model-on-device.ts" from={30} to={47} />). The model outlives app updates: when a
        new build takes over, the service worker deletes the caches whose names start with{' '}
        <code>safeos-shell-</code> or read <code>safeos-v</code> and a number, and the model’s is neither (
        <Code file="~/public/sw.js" from={102} to={118} />). “Clear all data on this device” does delete it,
        with every other cache whose name starts with <code>safeos</code> (
        <Code file="~/src/lib/local-data.ts" from={54} to={57} />).
      </p>

      <p>
        Google’s storage serves the files, so Google sees the device’s IP address when the browser downloads
        them. The <Link href="/privacy/">privacy page</Link> lists that connection with the others and how to
        stop each one.
      </p>

      <h2>WebGL first, the processor when it will not start</h2>

      <p>
        The loader asks for the WebGL backend and then waits for <code>tf.ready()</code>. In TensorFlow.js
        4.22.0, <code>setBackend</code> answers <code>false</code> when a backend fails to start, and{' '}
        <code>ready()</code> then starts the registered backends in priority order and keeps the first that
        works (<Out href={TFJS_CORE}>engine.js</Out>). WebGL is registered at priority 2 (
        <Out href={TFJS_WEBGL}>its base.js</Out>) and the plain JavaScript CPU backend at 1 (
        <Out href={TFJS_CPU}>its base.js</Out>). SafeOS does not read <code>setBackend</code>’s answer, so on
        a device where WebGL will not start the model runs on the processor and the page shows no message
        about it. TensorFlow.js writes “Initialization of backend webgl failed” to the browser’s console.
      </p>

      <p>
        A browser that has WebGL can still refuse it to TensorFlow.js, which asks for its context with{' '}
        <code>failIfMajorPerformanceCaveat: true</code> (<Out href={TFJS_CANVAS}>canvas_util.js</Out>). MDN
        describes that flag as indicating “if a context will be created if the system performance is low or if
        no hardware GPU is available” (<Out href={MDN_GET_CONTEXT}>MDN, Mozilla Contributors, CC BY-SA 2.5</Out>).
        The difference is large: TensorFlow’s guide calls the WebGL backend “up to 100x faster than the vanilla
        CPU backend” (<Out href={TF_PLATFORM}>TensorFlow, CC BY 4.0</Out>).
      </p>

      <p>
        SafeOS’s own measurements show the processor’s side. Each push to master starts the{' '}
        <Out href={N.measure.run}>Measure workflow</Out> on a GitHub-hosted runner with no graphics card. WebGL
        would not start there, so the model ran on the {N.measure.backend} backend: a median of{' '}
        {N.laptopInferenceS} s a check with the processor at full speed, and {N.phoneSlowestInferenceS} s with
        it slowed {Math.max(...N.slowdowns)} times. On one server computer with no graphics card, its processor
        slowed to stand in for a phone. No real phone was measured.
      </p>

      <p>
        Two more details of where the work runs. The package switches to the CPU backend for its last step,
        the suppression of overlapping boxes, even after the graph ran on WebGL, and switches back afterwards (
        <Out href={COCO_SSD_INDEX}>coco-ssd’s index.js</Out>). And SafeOS starts no Web Worker: the check loop,
        the gate and each call into the model run on the page’s main thread.
      </p>

      <h2>
        From the camera to {N.canvasWidth} by {N.canvasHeight}, and to {N.inputSize} by {N.inputSize} inside the graph
      </h2>

      <p>
        The camera feed asks the browser for {N.cameraWidth} by {N.cameraHeight} (
        <Code file="~/src/lib/camera-constraints.ts" from={10} to={19} />). That is an <code>ideal</code>, so
        the camera may give another size. Whatever arrives, each detector draws the whole video frame into a
        canvas of its own, {N.canvasWidth} by {N.canvasHeight} pixels, with one{' '}
        <code>drawImage(video, 0, 0, width, height)</code> (
        <Code file="~/src/lib/person-detection.ts" from={214} to={228} /> for People,{' '}
        <Code file="~/src/lib/animal-detection.ts" from={258} to={272} /> for Wildlife). The frame is scaled
        to fit that size, so a wide picture is squeezed sideways rather than cropped.
      </p>

      <p>
        The package reads the canvas into a tensor with <code>tf.browser.fromPixels</code>, adds a batch
        dimension and runs the graph (<Out href={COCO_SSD_INDEX}>coco-ssd’s index.js</Out>). The graph’s first
        steps resize whatever it is given: its <code>ResizeBilinear</code> node takes its size from a constant
        stored in the last weight file, and that constant is {N.inputSize} by {N.inputSize}. The network looks
        at that square, whatever size the canvas has.
      </p>

      <h2>A gate before the model</h2>

      <p>
        Neither page runs the model on every frame. Each check first compares the new canvas with the one
        before it, cell by cell, and the model runs only when one part of the picture changed enough:
      </p>

      <Excerpt file="~/src/lib/subject-motion-gate.ts" from={5} to={36}>{`export function subjectMotionLevel(current: ImageData, previous: ImageData | null): number {
  const { width, height, data } = current;
  if (!previous || previous.width !== width || previous.height !== height) return 0;

  const before = previous.data;
  const columns = Math.min(8, width);
  const rows = Math.min(6, height);
  let largestMean = 0;

  for (let row = 0; row < rows; row++) {
    const top = Math.floor(row * height / rows);
    const bottom = Math.floor((row + 1) * height / rows);
    for (let column = 0; column < columns; column++) {
      const left = Math.floor(column * width / columns);
      const right = Math.floor((column + 1) * width / columns);
      let change = 0;
      for (let y = top; y < bottom; y++) {
        const start = (y * width + left) * 4;
        const end = start + (right - left) * 4;
        for (let i = start; i < end; i += 4) {
          change += Math.abs(data[i] - before[i])
            + Math.abs(data[i + 1] - before[i + 1])
            + Math.abs(data[i + 2] - before[i + 2]);
        }
      }
      const mean = change / ((bottom - top) * (right - left) * 3);
      largestMean = Math.max(largestMean, mean);
    }
  }

  return largestMean * 100 / 255;
}`}</Excerpt>

      <p>
        The canvas is cut into {N.gateColumns} by {N.gateRows} cells, {N.gateCell} by {N.gateCell} pixels each.
        A cell’s change is the mean of the absolute red, green and blue differences between this check and
        the last one, over every pixel of the cell, scaled from 0 to 255 onto 0 to 100. The reading is the
        largest cell’s change, and the model runs when it reaches {N.gateLine}. Under that line People’s
        detector returns nothing and the page keeps the count it had; Wildlife’s returns an empty list (
        <Code file="~/src/lib/person-detection.ts" from={230} to={240} />;{' '}
        <Code file="~/src/lib/animal-detection.ts" from={274} to={284} />).
      </p>

      <p>
        A worked example, arithmetic from that code and nothing measured: if every pixel over half of one
        cell changes by {N.exampleLevels} of 255 levels in each colour, the cell reads {N.exampleHalf} and the
        gate opens. The same change over a third of the cell reads {N.exampleThird}, and the model stays idle.
        Because the reading is the largest cell and not the whole frame, a change in one corner is not averaged
        away by the still parts of the picture.
      </p>

      <p>
        Both pages start with the line at {N.gateLine}. Wildlife’s settings move it from{' '}
        {N.wildlifeMovementMin} to {N.wildlifeMovementMax} under “Movement to start the check” (
        <Code file="~/src/app/wildlife/page.tsx" from={684} to={705} />); People shows no control for it. People
        checks every {MS(N.peopleIntervalMs)} by default, and never more often than every{' '}
        {MS(N.shortestIntervalMs)}, whatever its setting; Wildlife checks every {MS(N.wildlifeIntervalS * 1000)}{' '}
        (<Code file="~/src/app/security/page.tsx" from={410} to={416} />;{' '}
        <Code file="~/src/app/wildlife/page.tsx" from={321} to={333} />). A tick that comes while a check is
        still running is skipped.
      </p>

      <p>
        One rule skips the gate. While a People alert is on, the page runs the model every five seconds,
        whatever moved, to see whether the people it counted are still there:
      </p>

      <Excerpt file="~/src/app/security/page.tsx" from={425} to={432}>{`const now = Date.now();
const shouldForce =
  (armingState === 'triggered' || alertActiveRef.current) &&
  now - lastForceDetectionRef.current >= 5000;

const result = shouldForce
  ? await detectorRef.current.forceDetection(video)
  : await detectorRef.current.processFrame(video);`}</Excerpt>

      <h2>What comes out</h2>

      <p>
        The model returns a list of boxes. Each has a position and a size in the canvas’s pixels, a class name
        from the package’s list of {N.classes}, and a score from 0 to 1. Inside the package each box takes the
        class with its highest score, and one suppression step for all classes keeps the strongest of any
        boxes that overlap. The step uses the score line twice, as the overlap allowed and as the lowest score
        kept: <code>nonMaxSuppression(boxes2, maxScores, maxNumBoxes, minScore, minScore)</code> (
        <Out href={COCO_SSD_INDEX}>coco-ssd’s index.js</Out>). SafeOS asks for at most {N.maxBoxes} boxes at a
        score line of {N.scoreLine}.
      </p>

      <p>
        People keeps the boxes whose class is <code>person</code> and counts them (
        <Code file="~/src/lib/person-detection.ts" from={251} to={276} />). When the count is over the number
        of people the person allows, the page raises its alert. It counts shapes the model calls a person. It
        does not know who anyone is. Wildlife keeps the boxes whose class is one of the {N.animals} animals the
        model knows, {listOf(N.animalNames)}, from the one list every page prints them from (
        <Code file="~/src/lib/animal-kinds.ts" from={14} to={29} />). Wildlife’s “Alert line” moves the score
        line from {N.wildlifeScoreMin} to {N.wildlifeScoreMax} hundredths (
        <Code file="~/src/app/wildlife/page.tsx" from={667} to={681} />).
      </p>

      <h2>Limits</h2>

      <p>
        Nothing measures how often People or Wildlife is right or wrong. TensorFlow’s{' '}
        <Out href={MODEL_ZOO}>model table</Out> gives a score for the original network, run by another program
        at another size and without SafeOS’s canvas or gate, so this post prints no figure from it.
      </p>

      <ul>
        <li>
          Something small or far away may change less than one cell’s line, and then the model does not run.
        </li>
        <li>A change of light changes every cell, so it can open the gate as movement does.</li>
        <li>
          The model knows {N.classes} classes. An animal outside them is not kept, and the model can give a
          wrong class with a score over the line.
        </li>
        <li>
          The timings come from a server with its processor slowed to stand in for a phone. No phone was
          measured.
        </li>
        <li>
          The model and the checks share the page’s main thread with everything else on it, and a browser slows
          the timers of a tab it hides.
        </li>
      </ul>

      <p>
        SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power
        or drop the camera, so stay within reach.
      </p>

      <p>
        Next: <Link href="/blog/webcam-motion-detection-javascript/">webcam motion detection in JavaScript, plus sound levels</Link>,
        the checks the Motion and sound page runs with no model at all.
      </p>

      <p>
        Object detection: COCO-SSD, <code>ssdlite_mobilenet_v2</code>, by the TensorFlow authors, Apache
        License 2.0, trained on the COCO dataset. COCO’s annotations are © COCO Consortium, CC BY 4.0 (
        <Out href={COCO_TERMS}>terms of use</Out>). TensorFlow.js, Apache License 2.0. TensorFlow, the
        TensorFlow logo and any related marks are trademarks of Google Inc. Other product names belong to their
        owners; SafeOS is not affiliated with them.
      </p>
    </>
  ),
};
