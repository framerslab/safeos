/**
 * Post: Image similarity by colour histogram, k-means and edges
 *
 * How Lost and Found compares the camera's picture with a pet's photos with
 * no trained model: what each photo becomes (a colour histogram, main colours
 * by k-means, an edge grid and a size share), how several photos combine,
 * how a camera picture is cut into regions and scored, and what the score
 * cannot tell apart. Every number in a sentence is read from the app's own
 * constants through app/how-it-works/numbers or the library; quoted code is
 * the code at the commit app/how-it-works/code names.
 *
 * @module app/blog/posts/image-similarity-by-colour-and-edges
 */

import Link from 'next/link';
import { Code, Out } from '@/app/how-it-works/code';
import { D3A, D3B, Flow } from '@/app/how-it-works/diagrams';
import { N } from '@/app/how-it-works/numbers';
import { DEFAULT_SIZE_TOLERANCE, FULL_EDGE_STRENGTH } from '@/lib/visual-fingerprint';
import { USE_PAGE } from '@/lib/uses';
import { Excerpt, type PostEntry } from './parts';

const SLUG = 'image-similarity-by-colour-and-edges';
const TITLE = 'Image similarity by colour histogram, k-means and edges';

/** The longest straight line in the RGB cube, corner to corner: the most two colours can differ. */
const RGB_DIAGONAL = Math.sqrt(3) * 255;
/** The edge comment's example: every sample steps this many levels in each colour, right and down. */
const EDGE_EXAMPLE_LEVELS = 60;
const edgeExample = Math.hypot(EDGE_EXAMPLE_LEVELS * 3, EDGE_EXAMPLE_LEVELS * 3);
const MS = (ms: number) => `${ms} ms`;

export const post: PostEntry = {
  slug: SLUG,
  title: TITLE,
  description: `How SafeOS’s Lost and Found compares a camera picture with a pet’s photos with no trained model: a colour histogram, k-means main colours, an ${N.edgeGrid} by ${N.edgeGrid} edge grid and a size share.`,
  date: 'November 28, 2026',
  author: 'Frame.dev Team',
  readTime: '10 min read',
  tags: ['image-similarity', 'color-histogram', 'k-means', 'javascript'],
  content: (
    <>
      <p className="lead">
        SafeOS’s Lost and Found compares what the camera sees with photos of a lost pet, in the browser and
        with no trained model. This post takes that image similarity apart: what each photo becomes, the four
        parts of the summary, how several photos combine, how a camera picture is cut into regions and
        scored, and what the score cannot tell apart. Each part is a few loops over pixels. To use it at home,{' '}
        <Link href={USE_PAGE.lostPet}>watch the door for a lost cat or dog</Link> with an old phone.
      </p>

      <p>
        The short version sits in the Lost and Found section of{' '}
        <Link href="/how-it-works/#lost-and-found">how SafeOS watches a room in your browser</Link>. The
        previous post,{' '}
        <Link href="/blog/webcam-motion-detection-javascript/">webcam motion detection in JavaScript</Link>,
        covers the frame differencing the same page runs beside it.
      </p>

      <h2>What one photo becomes</h2>

      <p>
        The person adds {N.petPhotosMin} to {N.petPhotosMax} photos of the pet, each under {N.petPhotoMb} MB,
        and the browser keeps each at up to {N.petPhotoEdge} px on its long edge as a JPEG of quality{' '}
        {N.petPhotoQuality} (<Code file="~/src/lib/pet-photo-limits.ts" from={1} to={3} />;{' '}
        <Code file="~/src/components/LostFoundSetup.tsx" from={91} to={105} />). For its summary each kept
        photo is drawn into a canvas of up to {N.readSize} by {N.readSize} pixels, never enlarged (
        <Code file="~/src/lib/visual-fingerprint.ts" from={212} to={231} />;{' '}
        <Code file="~/src/lib/visual-fingerprint.ts" from={603} to={610} />), and those pixels give a colour
        histogram, a set of main colours, an average colour, an edge grid and a size share (
        <Code file="~/src/lib/visual-fingerprint.ts" from={571} to={598} />).
      </p>

      <p>
        SafeOS calls this summary a visual fingerprint: a summary of colours, an edge grid and a size, not a
        mark that identifies one animal. The sections below build it one part at a time.
      </p>

      <Flow spec={D3A} />

      <h2>A colour histogram of up to {N.histogramBuckets} buckets</h2>

      <p>Every pixel goes into a bucket by its colour:</p>

      <Excerpt file="~/src/lib/visual-fingerprint.ts" from={177} to={190}>{`function histogramLevels(buckets: number): number {
  return Math.max(1, Math.ceil(Math.cbrt(buckets)));
}

/**
 * Quantize color to reduce to bucket
 */
function quantizeColor(r: number, g: number, b: number, levels: number): string {
  const step = 256 / levels;
  const qr = Math.floor(r / step);
  const qg = Math.floor(g / step);
  const qb = Math.floor(b / step);
  return \`\${qr}-\${qg}-\${qb}\`;
}`}</Excerpt>

      <p>
        The summary asks for {N.histogramKept} buckets, and the cube root of {N.histogramKept}, rounded up, is{' '}
        {N.histogramLevels}. So red, green and blue are each cut into {N.histogramLevels} levels{' '}
        {256 / N.histogramLevels} wide, which makes {N.histogramBuckets} possible buckets. Each bucket keeps
        how many pixels fell into it, their share of the photo, and a running average of their colours, so a
        bucket’s colour is the colour that was there, not the corner of its cube. The {N.histogramKept}{' '}
        largest buckets are kept (<Code file="~/src/lib/visual-fingerprint.ts" from={236} to={281} />).
      </p>

      <h2>{N.mainColours} main colours by k-means with a fixed start</h2>

      <p>
        The main colours come from k-means clustering over one pixel in four, every fourth pixel along the
        rows (<Code file="~/src/lib/visual-fingerprint.ts" from={293} to={298} />). The start is the part
        worth copying:
      </p>

      <Excerpt file="~/src/lib/visual-fingerprint.ts" from={304} to={314}>{`// Simple k-means clustering
let centroids: RGB[] = [];

// Initialize centroids with evenly spaced pixels
const step = Math.floor(pixels.length / count);
for (let i = 0; i < count && i * step < pixels.length; i++) {
  centroids.push({ ...pixels[i * step] });
}

// Run k-means iterations
for (let iter = 0; iter < 10; iter++) {`}</Excerpt>

      <p>
        The centres start at evenly spaced pixels of the sample, with nothing random. Each of the{' '}
        {N.kmeansRounds} rounds gives every pixel to its nearest centre by straight distance in red, green
        and blue, then moves each centre to the mean of its pixels (
        <Code file="~/src/lib/visual-fingerprint.ts" from={314} to={351} />). Because the start is fixed, the
        same photo always gives the same {N.mainColours} colours, and the colours and edges of a summary built today
        equal those of one built tomorrow from the same file.
      </p>

      <h2>
        An {N.edgeGrid} by {N.edgeGrid} edge grid from neighbour differences
      </h2>

      <p>
        Colours say nothing about outline, so the summary adds a coarse map of where the picture changes
        sharply. Each cell of an {N.edgeGrid} by {N.edgeGrid} grid is measured like this:
      </p>

      <Excerpt file="~/src/lib/visual-fingerprint.ts" from={430} to={453}>{`for (let y = startY; y < endY; y += 2) {
  for (let x = startX; x < endX; x += 2) {
    const idx = (y * width + x) * 4;
    const idxRight = idx + 4;
    const idxDown = idx + width * 4;

    if (idxRight < data.length && idxDown < data.length) {
      // Horizontal gradient
      const hGrad = Math.abs(data[idx] - data[idxRight]) +
                   Math.abs(data[idx + 1] - data[idxRight + 1]) +
                   Math.abs(data[idx + 2] - data[idxRight + 2]);

      // Vertical gradient
      const vGrad = Math.abs(data[idx] - data[idxDown]) +
                   Math.abs(data[idx + 1] - data[idxDown + 1]) +
                   Math.abs(data[idx + 2] - data[idxDown + 2]);

      edgeStrength += Math.sqrt(hGrad * hGrad + vGrad * vGrad);
      samples++;
    }
  }
}

strengths.push(samples > 0 ? edgeStrength / samples : 0);`}</Excerpt>

      <p>
        Over every second pixel each way, the code takes the step to the pixel on the right and the step to
        the pixel below, each summed over red, green and blue, and adds the length of the two steps. The
        cell’s strength is the mean over its samples. It is a plain difference between neighbours, with no
        smoothing step and no kernel. Strengths go onto a fixed scale where {FULL_EDGE_STRENGTH} reads 100
        and anything stronger reads 100 too (
        <Code file="~/src/lib/visual-fingerprint.ts" from={399} to={405} />;{' '}
        <Code file="~/src/lib/visual-fingerprint.ts" from={460} to={476} />). The code’s own example: a cell
        where every sample steps {EDGE_EXAMPLE_LEVELS} levels in each colour, right and down, has steps of{' '}
        {EDGE_EXAMPLE_LEVELS * 3} each way and a length of {Math.round(edgeExample)}, so it reads 100. The
        camera’s regions are read on the same scale, so a camera’s noise on a blank wall reads as weak as it
        is.
      </p>

      <h2>Size: the share unlike the corners</h2>

      <p>
        The last part guesses how much of the photo the pet fills. The mean colour of a small square in each
        of the four corners stands for the background (
        <Code file="~/src/lib/visual-fingerprint.ts" from={504} to={547} />), and every pixel further than{' '}
        {N.backgroundDistance} from it counts as subject:
      </p>

      <Excerpt file="~/src/lib/visual-fingerprint.ts" from={549} to={560}>{`// Count non-background pixels
let foregroundPixels = 0;
const bgThreshold = 50; // Distance threshold

for (let i = 0; i < data.length; i += 4) {
  const pixel = { r: data[i], g: data[i + 1], b: data[i + 2] };
  if (colorDistance(pixel, bgColor) > bgThreshold) {
    foregroundPixels++;
  }
}

return foregroundPixels / totalPixels;`}</Excerpt>

      <p>
        Its errors are easy to predict. A busy background, a rug or a sofa, counts as
        subject; a pet the colour of its background counts as background. A photo cropped close to the pet
        gives a size share, and colours, that are mostly the pet’s.
      </p>

      <h2>Several photos become one</h2>

      <p>
        Each photo’s summary is built alone, and then the summaries are merged (
        <Code file="~/src/components/LostFoundSetup.tsx" from={150} to={165} />;{' '}
        <Code file="~/src/lib/visual-fingerprint.ts" from={736} to={808} />):
      </p>

      <ul>
        <li>
          The histograms are joined by nearest colour. A bucket of a further photo joins the merged bucket
          nearest to it when the two are closer than one bucket is wide, each photo counts the same, and the{' '}
          {N.histogramKept} largest merged buckets are kept (
          <Code file="~/src/lib/visual-fingerprint.ts" from={625} to={642} />).
        </li>
        <li>
          The main colours of all the photos are grouped by distance, and the centres of the largest groups
          are kept (<Code file="~/src/lib/visual-fingerprint.ts" from={888} to={922} />).
        </li>
        <li>The average colour, its spread and the size share are averaged over the photos.</li>
        <li>The edge grids are averaged cell by cell.</li>
      </ul>

      <p>
        Two photos of a pet from different sides add both sides’ colours to one summary, and a photo of the
        pet on a red blanket adds the blanket.
      </p>

      <h2>Comparing a camera picture</h2>

      <p>On the Motion and sound page, the comparison runs on its own timer:</p>

      <Excerpt file="~/src/app/monitor/page.tsx" from={325} to={334}>{`useEffect(() => {
  if (!isLostFoundWatching || !activeSubject) return;

  const intervalMs = Math.max(250, Math.min(1500, lostFoundSettings.processingMode === 'local' ? 500 : 900));
  const interval = setInterval(() => {
    const video = videoRef.current;
    if (video) {
      processLostFoundFrame(video);
    }
  }, intervalMs);`}</Excerpt>

      <p>
        That is every {MS(N.compareMs)} in Lost and Found’s local mode, its default, and every{' '}
        {MS(N.compareOtherMs)} in its hybrid mode, which runs the same comparison (
        <Code file="~/src/stores/lost-found-store.ts" from={162} to={173} />). Each comparison runs to its end
        before the next starts, and it reads the camera’s frame at the size the camera gives (
        <Code file="~/src/lib/subject-matcher.ts" from={331} to={357} />). Four steps follow.
      </p>

      <ol>
        <li>
          <strong>Light.</strong> Where the background cells of the frame changed together, as a lamp
          switched on changes them, the frame is moved back toward the scene’s settled brightness by the
          median of their change, at most {N.lightingLevels} levels, the same on red, green and blue (
          <Code file="~/src/lib/subject-matcher.ts" from={94} to={122} />;{' '}
          <Code file="~/src/lib/subject-matcher.ts" from={842} to={862} />).
        </li>
        <li>
          <strong>A quick check of the whole picture.</strong> Its average colour counts {N.quick.average}{' '}
          and the closest pair between the pet’s first main colours and a few main colours of the picture
          counts {N.quick.dominant}. Under {N.quickStop}, half of the lower line of {N.saveLine}, the
          comparison stops there (<Code file="~/src/lib/subject-matcher.ts" from={366} to={377} />;{' '}
          <Code file="~/src/lib/visual-fingerprint.ts" from={1168} to={1191} />).
        </li>
        <li>
          <strong>What moved.</strong> The frame is cut into {N.scanGrid} by {N.scanGrid} cells, and a cell
          has moved when its mean change in red, green and blue since the last picture is more than{' '}
          {N.movedLevels} levels (
          <Code file="~/src/lib/subject-matcher.ts" from={807} to={840} />).
        </li>
        <li>
          <strong>Regions.</strong> Overlapping regions of 2 by 2 cells are scored, but only those that touch
          a cell that moved:
        </li>
      </ol>

      <Excerpt file="~/src/lib/subject-matcher.ts" from={654} to={676}>{`for (let gy = 0; gy < gridSize - 1; gy++) {
  for (let gx = 0; gx < gridSize - 1; gx++) {
    // Skip if no motion in this region (when motion priority enabled).
    // A region covers four cells of the motion mask; it is scanned when
    // any of them moved, so motion in the last column or row of cells is
    // covered by the regions that end there.
    if (this.settings.motionPriority && this.motionMask.length > 0) {
      const maskIdx = gy * gridSize + gx;
      const moved =
        this.motionMask[maskIdx] ||
        this.motionMask[maskIdx + 1] ||
        this.motionMask[maskIdx + gridSize] ||
        this.motionMask[maskIdx + gridSize + 1];
      if (!moved) {
        continue;
      }
    }

    // Extract region (2x2 cells for overlap)
    const regionX = gx * cellWidth;
    const regionY = gy * cellHeight;
    const regionW = cellWidth * 2;
    const regionH = cellHeight * 2;`}</Excerpt>

      <p>
        An {N.scanGrid} by {N.scanGrid} grid has {N.scanGrid - 1} starting places each way, so there are{' '}
        {N.regions} regions, each overlapping its neighbours by half. On the first picture there is no older
        frame to compare with, so every region is scored. Each region gets a summary of its own, made the
        same way as the pet’s but smaller, with its edges read on the pet’s grid:
      </p>

      <Excerpt file="~/src/lib/subject-matcher.ts" from={771} to={787}>{`private createQuickFingerprint(imageData: ImageData): VisualFingerprint {
  const colorHistogram = extractColorHistogram(imageData, 16);
  const dominantColors = extractDominantColors(imageData, 3);
  const averageColor = calculateAverageColor(imageData);
  // Edge signatures are compared cell by cell, so the region is read on the
  // grid the subject was enrolled on. A subject whose signature is not a
  // square grid has no cells to line up with; its region is read on the
  // default grid and its edge term is 0.
  const edgeGrid = edgeGridSide(this.fingerprint?.edgeSignature ?? []) || DEFAULT_EDGE_GRID_SIZE;
  // A subject saved by version 1 that has not been rebuilt from its photos has
  // edges scaled to each photo's strongest cell; the region is read the
  // same way, so the two are compared on one scale.
  const current = this.fingerprint === null || isCurrentFingerprint(this.fingerprint);
  const edgeSignature = current
    ? regionEdgeSignature(imageData, edgeGrid)
    : extractVersion1EdgeSignature(imageData, edgeGrid);
  const sizeRatio = estimateSizeRatio(imageData);`}</Excerpt>

      <Flow spec={D3B} />

      <h2>The score: four weights, two lines, a scale</h2>

      <p>Each region’s summary is scored against the pet’s in four parts, each from 0 to 100:</p>

      <Excerpt file="~/src/lib/visual-fingerprint.ts" from={976} to={982}>{`// Weighted overall score
const overall = Math.round(
  colorMatch * weights.color +
  dominantMatch * weights.dominant +
  edgeMatch * weights.edge +
  sizeMatch * weights.size
);`}</Excerpt>

      <ul>
        <li>
          <strong>Colours, {N.weights.color}.</strong> For each of the pet’s buckets, the region’s closest
          bucket counts by how near the two colours are and by how near their shares are, in the lines
          below. The pet’s larger buckets count for more (
          <Code file="~/src/lib/visual-fingerprint.ts" from={997} to={1022} />).
        </li>
        <li>
          <strong>Main colours, {N.weights.dominant}.</strong> For each of the pet’s main colours, the
          closest of the region’s, on a distance that weighs red, green and blue unequally (
          <Code file="~/src/lib/visual-fingerprint.ts" from={145} to={157} />;{' '}
          <Code file="~/src/lib/visual-fingerprint.ts" from={1027} to={1047} />).
        </li>
        <li>
          <strong>Edges, {N.weights.edge}.</strong> 100 minus the mean difference between the two grids,
          cell by cell (<Code file="~/src/lib/visual-fingerprint.ts" from={1118} to={1148} />).
        </li>
        <li>
          <strong>Size, {N.weights.size}.</strong> 100 when the two size shares are equal, dropping in a
          straight line to 0 at a difference of {DEFAULT_SIZE_TOLERANCE} points (
          <Code file="~/src/lib/visual-fingerprint.ts" from={1150} to={1163} />).
        </li>
      </ul>

      <Excerpt file="~/src/lib/visual-fingerprint.ts" from={1009} to={1011}>{`const dist = colorDistance(bucket1.color, bucket2.color);
const colorSimilarity = Math.max(0, 1 - dist / 442); // 442 = max RGB distance
const percentSimilarity = 1 - Math.abs(bucket1.percentage - bucket2.percentage) / 100;`}</Excerpt>

      <p>
        The colour term reaches 0 at the longest distance two colours can have, the diagonal of the RGB
        cube, {RGB_DIAGONAL.toFixed(1)}, which the code rounds up. The share term is 1 minus the difference
        between the two buckets’ shares of their pictures.
      </p>

      <p>
        A colour sensitivity of {N.colourSensitivity}, the default, leaves the score as it is. A lower
        sensitivity raises scores, and a higher one moves a score further from 100, so near scores drop and
        100 stays 100 (<Code file="~/src/lib/subject-matcher.ts" from={867} to={882} />).
      </p>

      <p>
        Two lines read the result. The best region at {N.sightingLine} or more raises a possible sighting (
        <Code file="~/src/lib/subject-matcher.ts" from={908} to={913} />). {N.saveLine} is the lowest score a
        region is kept at, and half of it is where the quick check stops (
        <Code file="~/src/lib/subject-matcher.ts" from={699} to={703} />). No entry or picture is saved for a
        comparison under the sighting line (<Code file="~/src/app/monitor/page.tsx" from={1130} to={1137} />;{' '}
        <Code file="~/src/stores/lost-found-store.ts" from={426} to={432} />).
      </p>

      <p>
        The score is a line on a scale, not a likelihood. It says how close two summaries of colours, edges
        and size are; it does not say how likely it is that the pet is in view, and Lost and Found’s screens
        show no score (<Code file="~/src/lib/lost-found-words.ts" from={1} to={8} />).
      </p>

      <h2>What a possible sighting keeps</h2>

      <p>A comparison at or over the line starts a run of alerts:</p>

      <Excerpt file="~/src/app/monitor/page.tsx" from={270} to={273}>{`// A sighting's run: a check at or over the alert line starts it, it alerts
// again after the Cooldown Period while such checks go on, and it ends after
// 30 seconds with none. One entry a run.
const sightingEventRef = useRef<DetectorEvent>(newDetectorEvent());`}</Excerpt>

      <p>
        Each of the run’s alerts asks the question “Could this be” and the pet’s name, keeps the camera’s
        picture with a box round the region that came close, plays the pet’s sound and asks for a
        notification if the browser allows one (
        <Code file="~/src/app/monitor/page.tsx" from={1137} to={1185} />;{' '}
        <Code file="~/src/lib/alert-pictures/words.ts" from={133} to={140} />). The run’s History entry holds
        the pet’s name and that picture, and the gallery shows the kept sightings (
        <Code file="~/src/lib/client-db.ts" from={1864} to={1875} />). The person compares the picture with
        the pet’s photo and decides.
      </p>

      <p>
        SafeOS’s own checks run Lost and Found the same way: one enrols three photos of the sample clip’s
        kitten and fails when the watch raises no sighting on that clip (
        <Code file="~/scripts/lost-found-probe.mjs" from={1} to={21} />;{' '}
        <Code file="~/public/home/lost-found/photos.json" />). Two of these three photos are frames of the
        same recording as that clip, so the check shows how it works, not how well.
      </p>

      <h2>Limits</h2>

      <ul>
        <li>
          Another animal, or a cushion or a bag in similar colours, can raise a possible sighting. The
          summary holds colours and a coarse outline, nothing that belongs to one animal.
        </li>
        <li>
          The background in a photo counts: it enters the histogram, the main colours and the size share.
        </li>
        <li>
          A change of light larger than the correction, or a camera that shifts its colours, changes every
          part of the score.
        </li>
        <li>Lost and Found is for pets only.</li>
        <li>Nothing measures how often it is right.</li>
        <li>
          Speed depends on the device. On the <Out href={N.measure.run}>Measure run</Out>, with the camera
          fed from {N.measure.camera.charAt(0).toLowerCase() + N.measure.camera.slice(1)}, Lost and Found
          compared{' '}
          {N.laptopLostFound} pictures a second at the processor’s own speed and {N.phoneSlowestLostFound}{' '}
          a second slowed {Math.max(...N.slowdowns)} times. On one server computer with no graphics card,
          its processor slowed to stand in for a phone. No real phone was measured.
        </li>
        <li>The comparison runs on the page’s main thread, beside the motion and sound checks.</li>
      </ul>

      <p>
        SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power
        or drop the camera, so stay within reach.
      </p>

      <p>
        Next: <Link href="/blog/how-a-pwa-works-offline/">how a PWA works offline: precaching and browser storage</Link>,
        on how SafeOS keeps its own files, the pet’s photos and its summaries in the browser.
      </p>
    </>
  ),
};
