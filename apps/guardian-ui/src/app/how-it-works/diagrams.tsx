/**
 * How it works: the diagrams
 *
 * Each diagram is inline SVG in the served HTML, drawn from the code its
 * section describes, with no image file and no script. Each is drawn top to
 * bottom on a 360-unit-wide view box with text at 20 units, so its words
 * render at 16 px or more on a 320 px screen, and it stops growing at
 * 480 px. Strokes and words take the text's colour (currentColor) and the
 * accent token, so both looks follow. Each is followed by an ordered list
 * that says the same steps in words: the text equivalent, read with scripts
 * off and by anyone who does not see the drawing.
 *
 * @module app/how-it-works/diagrams
 */

import type { ReactNode } from 'react';
import { N, listOf } from './numbers';

// -----------------------------------------------------------------------------
// The drawing rules
// -----------------------------------------------------------------------------

const WIDTH = 360;
const MARGIN = 10;
const FONT = 20;
const LINE = 26;
const PAD = 12;
const GAP = 36;
const ACCENT = 'var(--color-accent-400)';
/** Characters a line holds: a full-width box, half a box. */
const FULL_CHARS = 27;
const HALF_CHARS = 12;

/** Splits words into lines of at most `chars` characters. */
function wrap(text: string, chars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= chars) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const textHeight = (lines: number) => lines * LINE - (LINE - FONT);

function Lines({ x, y, lines, anchor = 'start', muted = false }: { x: number; y: number; lines: string[]; anchor?: 'start' | 'middle'; muted?: boolean }) {
  return (
    <text x={x} y={y + FONT - 4} fontSize={FONT} fill="currentColor" textAnchor={anchor} opacity={muted ? 0.85 : 1}>
      {lines.map((line, index) => (
        <tspan key={index} x={x} dy={index === 0 ? 0 : LINE}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function Arrow({ y1, y2, x = WIDTH / 2 }: { y1: number; y2: number; x?: number }) {
  return (
    <g>
      <line x1={x} y1={y1} x2={x} y2={y2 - 8} stroke="currentColor" strokeWidth={2} />
      <polygon points={`${x - 7},${y2 - 10} ${x + 7},${y2 - 10} ${x},${y2}`} fill="currentColor" />
    </g>
  );
}

// -----------------------------------------------------------------------------
// A flow: boxes from top to bottom
// -----------------------------------------------------------------------------

export interface Step {
  /** What the step says, in the drawing and in the list. */
  text: string;
  /** A check: drawn with the accent line. */
  check?: boolean;
  /** Parts drawn inside the step's box, one or two a row. */
  parts?: string[];
  columns?: 1 | 2;
  /** A side branch under the step, drawn dashed: what happens otherwise. */
  note?: string;
}

export interface FlowSpec {
  id: string;
  title: string;
  /** One sentence for the drawing's description. */
  summary: string;
  steps: Step[];
  /** A dashed band under the last step. */
  band?: string;
}

function layoutFlow(spec: FlowSpec) {
  const items: ReactNode[] = [];
  let y = MARGIN;
  const x = MARGIN;
  const w = WIDTH - 2 * MARGIN;
  spec.steps.forEach((step, index) => {
    if (index > 0) {
      items.push(<Arrow key={`a${index}`} y1={y} y2={y + GAP} />);
      y += GAP;
    }
    const lines = wrap(step.text, FULL_CHARS);
    let h = PAD * 2 + textHeight(lines.length);
    const partNodes: ReactNode[] = [];
    if (step.parts) {
      const columns = step.columns ?? 2;
      const partW = columns === 2 ? (w - PAD * 2 - 10) / 2 : w - PAD * 2;
      const chars = columns === 2 ? HALF_CHARS : FULL_CHARS - 2;
      let rowY = y + h;
      for (let i = 0; i < step.parts.length; i += columns) {
        const row = step.parts.slice(i, i + columns).map((part) => wrap(part, chars));
        const rowH = PAD + textHeight(Math.max(...row.map((r) => r.length))) + PAD;
        row.forEach((partLines, c) => {
          const px = x + PAD + c * (partW + 10);
          partNodes.push(
            <g key={`p${index}-${i + c}`}>
              <rect x={px} y={rowY} width={partW} height={rowH} rx={6} fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.5} />
              <Lines x={px + 8} y={rowY + PAD} lines={partLines} />
            </g>,
          );
        });
        rowY += rowH + 10;
      }
      h = rowY - y + PAD - 10;
    }
    items.push(
      <g key={`s${index}`}>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={8}
          fill="none"
          stroke={step.check ? ACCENT : 'currentColor'}
          strokeWidth={step.check ? 3 : 2}
        />
        <Lines x={x + PAD} y={y + PAD} lines={lines} />
        {partNodes}
      </g>,
    );
    y += h;
    if (step.note) {
      const noteLines = wrap(step.note, FULL_CHARS - 2);
      const noteH = PAD * 2 + textHeight(noteLines.length);
      const noteX = x + 24;
      items.push(
        <g key={`n${index}`}>
          <line x1={x + 12} y1={y} x2={x + 12} y2={y + 16 + noteH / 2} stroke="currentColor" strokeDasharray="4 4" strokeWidth={2} />
          <line x1={x + 12} y1={y + 16 + noteH / 2} x2={noteX} y2={y + 16 + noteH / 2} stroke="currentColor" strokeDasharray="4 4" strokeWidth={2} />
          <rect x={noteX} y={y + 16} width={w - 24} height={noteH} rx={8} fill="none" stroke="currentColor" strokeDasharray="6 5" strokeWidth={2} />
          <Lines x={noteX + PAD} y={y + 16 + PAD} lines={noteLines} muted />
        </g>,
      );
      y += 16 + noteH;
    }
  });
  if (spec.band) {
    y += 24;
    const bandLines = wrap(spec.band, FULL_CHARS);
    const bandH = PAD * 2 + textHeight(bandLines.length);
    items.push(
      <g key="band">
        <rect x={x} y={y} width={w} height={bandH} rx={8} fill="none" stroke={ACCENT} strokeDasharray="8 6" strokeWidth={2} />
        <Lines x={x + PAD} y={y + PAD} lines={bandLines} muted />
      </g>,
    );
    y += bandH;
  }
  return { items, height: y + MARGIN };
}

function Svg({ id, title, summary, height, children }: { id: string; title: string; summary: string; height: number; children: ReactNode }) {
  return (
    <svg
      role="img"
      aria-labelledby={`${id}-title ${id}-desc`}
      viewBox={`0 0 ${WIDTH} ${height}`}
      width="100%"
      style={{ display: 'block', maxWidth: 480, margin: '0 auto', fontFamily: 'inherit' }}
    >
      <title id={`${id}-title`}>{title}</title>
      <desc id={`${id}-desc`}>{summary} The list under the drawing says each step in words.</desc>
      {children}
    </svg>
  );
}

/** The steps in words: the drawing's text equivalent. */
function StepList({ spec }: { spec: FlowSpec }) {
  return (
    <>
      <ol>
        {spec.steps.map((step, index) => (
          <li key={index}>
            {step.text}
            {step.note ? ` ${step.note}` : ''}
            {step.parts && (
              <ul>
                {step.parts.map((part) => (
                  <li key={part}>{part}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {spec.band && <p>{spec.band}</p>}
    </>
  );
}

export function Flow({ spec }: { spec: FlowSpec }) {
  const { items, height } = layoutFlow(spec);
  return (
    <figure id={spec.id} className="my-8">
      <Svg id={`${spec.id}-svg`} title={spec.title} summary={spec.summary} height={height}>
        {items}
      </Svg>
      <figcaption className="mt-4 type-label text-white">{spec.title}</figcaption>
      <StepList spec={spec} />
    </figure>
  );
}

// -----------------------------------------------------------------------------
// The diagrams
// -----------------------------------------------------------------------------

const ms = (value: number) => `${value} ms`;

export const D0: FlowSpec = {
  id: 'diagram-device',
  title: 'The device that watches',
  summary: 'The camera and the microphone feed three ways of watching on the device; an alert stays on the device and in its browser.',
  steps: [
    { text: 'The camera and the microphone of the device that watches.' },
    {
      text: 'Three ways of watching, on the device:',
      columns: 1,
      parts: [
        'Motion and sound: motion, picture change, sound level and stillness, with no model.',
        'Lost and Found, on the Motion and sound page: colours and coarse shape, with the COCO-SSD model once you agree, to leave people out and box a dog or a cat.',
        'People and Wildlife: the gate, then the COCO-SSD model.',
      ],
    },
    { text: 'The alert on the device: a sound, a notification if the browser allows it, a History entry and the kept picture.' },
    { text: 'Kept in this browser: IndexedDB, localStorage and Cache Storage.' },
  ],
  band: 'Only if you run a server and save its address, in a mode that uses it: frames from the Motion and sound page go to that server.',
};

export const D1: FlowSpec = {
  id: 'diagram-people-wildlife',
  title: 'People and Wildlife, from frame to alert',
  summary: `A frame becomes a ${N.canvasWidth} by ${N.canvasHeight} canvas; the gate decides whether the model runs.`,
  steps: [
    { text: 'The camera’s video.' },
    { text: `A ${N.canvasWidth} by ${N.canvasHeight} canvas, every ${ms(N.peopleIntervalMs)} on People and every ${N.wildlifeIntervalS} s on Wildlife.` },
    {
      text: `The gate: does any one of the ${N.gateColumns} by ${N.gateRows} cells change by ${N.gateLine} or more?`,
      check: true,
      note: 'If not, the model does not run, and the page waits for the next check.',
    },
    { text: `COCO-SSD: the graph resizes the canvas to ${N.inputSize} by ${N.inputSize} and runs on WebGL where the browser allows it, otherwise on the processor.` },
    { text: `Boxes, each with a class name and a score of ${N.scoreLine} or more.` },
    {
      text: `People: more people than the allowed number raises the alert. Wildlife: one of the ${N.animals} animal classes is kept as a sighting.`,
      note: `While a People alert is on, the model also runs every ${N.peopleRecheckS} seconds, whatever moved.`,
    },
  ],
};

export const D2B: FlowSpec = {
  id: 'diagram-readings',
  title: 'From readings to an alert',
  summary: 'Readings over the line for the sustained window raise an alert, which repeats after its cooldown and climbs while nobody acknowledges it.',
  steps: [
    { text: 'Readings go over the line.' },
    { text: 'They stay over it for the sustained window.', check: true, note: 'If they drop under it first, nothing starts.' },
    { text: 'The first alert.' },
    { text: 'Repeats, each after the longer of the severity’s cooldown and the Cooldown Period; a rise in severity waits only for its own cooldown.' },
    { text: `Unacknowledged, it climbs to levels 2 to ${N.escalationLevels} at ${listOf(N.escalationStarts.slice(1).map((s) => `${s} s`))}.` },
    { text: 'Readings stay under the line for the window, and the event ends.' },
  ],
};

export const D3A: FlowSpec = {
  id: 'diagram-summary',
  title: 'One photo becomes a summary',
  summary: 'A pet photo is read small and split into four parts, which merge with the other photos’ parts.',
  steps: [
    { text: `A pet’s photo, read at up to ${N.readSize} by ${N.readSize} pixels.` },
    {
      text: 'Four parts:',
      columns: 2,
      parts: [
        `Colours: ${N.histogramKept} of up to ${N.histogramBuckets} buckets`,
        `${N.mainColours} main colours`,
        `An ${N.edgeGrid} by ${N.edgeGrid} edge grid`,
        'The size share, from the corners',
      ],
    },
    { text: 'The parts of every photo of the pet merge into one summary.' },
  ],
};

export const D3B: FlowSpec = {
  id: 'diagram-compare',
  title: 'Comparing a camera picture',
  summary: 'A quick whole-picture check, then only the regions that moved are scored against the pet’s summary.',
  steps: [
    { text: `The camera’s picture, every ${ms(N.compareMs)}, or ${ms(N.compareOtherMs)} in Lost and Found’s hybrid setting.` },
    { text: `The quick check of the whole picture.`, check: true, note: `Under ${N.quickStop}: stop until the next picture.` },
    { text: `${N.scanGrid} by ${N.scanGrid} cells give ${N.regions} overlapping regions of 2 by 2 cells.` },
    { text: `Only regions that touch a cell that moved go on.` },
    { text: 'With the model: regions over a person box are skipped, and for a dog or a cat only its own boxes are scored.' },
    {
      text: `Each region’s score: ${N.weights.color} colours + ${N.weights.dominant} main colours + ${N.weights.edge} edges + ${N.weights.size} size.`,
    },
    { text: `The best region at ${N.sightingLine} or more raises a possible sighting: the picture beside the pet’s photo, for you to check.`, check: true },
  ],
};

export const D4A: FlowSpec = {
  id: 'diagram-offline',
  title: 'From build to an offline start',
  summary: 'The build lists every file with one digest; the service worker stores the whole list or nothing, and serves it with no connection.',
  steps: [
    { text: 'The build exports every page as a static file.' },
    { text: 'One list of the files to keep, with a SHA-256 digest of them all.' },
    { text: 'The service worker stores the whole list, or none of it.', check: true },
    { text: 'On taking over, it keeps the build that ran last and deletes the older ones.' },
    { text: 'With no connection, a page comes from the stored build, or else the offline page.' },
  ],
};

export const D5: FlowSpec = {
  id: 'diagram-server',
  title: 'The Motion and sound page and the server',
  summary: 'Only the Motion and sound page, in a mode that uses a server, sends frames; the server reads only a frame that names a stream its sender holds, which the page’s frames do not at this commit.',
  steps: [
    { text: 'The browser sends a frame only in the Hybrid or AI queue mode, with a saved server address, while a check is over its line.', check: true },
    { text: `The frame crosses the WebSocket as a JPEG, at most once each analysis interval.` },
    {
      text: 'Does the frame name a stream its sender holds?',
      check: true,
      note: 'The page’s frames name none at this commit, so the server refuses them here.',
    },
    { text: `The server checks that it decodes and keeps it ${N.serverBufferMinutes} minutes.` },
    { text: `Is motion ${N.serverQueueMotion} or more, or sound ${N.serverQueueSound} or more? Then it queues the frame.`, check: true },
    { text: 'With Ollama working, Moondream looks first; on a concern, llava:7b looks closer.' },
    { text: 'If Ollama is down or fails and a cloud key is set: OpenRouter, then OpenAI, then Anthropic.' },
    { text: 'The alert reaches the browser, and email, SMS, Telegram or push as you chose.' },
  ],
};

export const D6: FlowSpec = {
  id: 'diagram-ci',
  title: 'From pull request to safeos.sh',
  summary: 'A pull request runs the checks, the walks and the pictures; master is measured, checked offline and deployed.',
  steps: [
    { text: 'A pull request starts CI, Pictures and the Deploy workflow’s build.' },
    { text: 'CI runs the server and web checks and the browser walks. Pictures takes screenshots in both looks and reads contrast from the pixels.' },
    { text: 'The merge to master.' },
    { text: 'On master, Measure runs on slowed processors. Deploy builds the export and the offline file list, and the offline start check runs.', check: true },
    { text: 'GitHub Pages serves the build, and the live home is compared with it.' },
    { text: 'safeos.sh.' },
  ],
};

// -----------------------------------------------------------------------------
// D2a: two frames, one comparison
// -----------------------------------------------------------------------------

/** Cells of the 16 by 12 grid that changed in the drawing's example, by column and row. */
const CHANGED: [number, number][] = [
  [9, 4], [10, 4], [9, 5], [10, 5], [11, 5], [8, 6], [9, 6], [10, 6], [11, 6], [9, 7], [10, 7], [10, 8],
];

export function TwoFrames() {
  const id = 'diagram-two-frames';
  const cols = N.regionColumns;
  const rows = N.regionRows;
  const cell = (WIDTH - 2 * MARGIN) / cols;
  const cellH = cell * 0.75;
  const top = MARGIN + textHeight(2) + PAD;
  const gridH = rows * cellH;
  const xs = CHANGED.map(([c]) => c);
  const ys = CHANGED.map(([, r]) => r);
  const box = {
    x: MARGIN + Math.min(...xs) * cell,
    y: top + Math.min(...ys) * cellH,
    w: (Math.max(...xs) - Math.min(...xs) + 1) * cell,
    h: (Math.max(...ys) - Math.min(...ys) + 1) * cellH,
  };
  const legend = [
    `Grey is (R + G + B) / 3, read at one pixel in ${N.downsample} each way.`,
    `A sample counts when the two greys differ by more than ${N.greyStep}.`,
    `The share of samples that changed is compared with the line: ${N.defaultMotionLine} per cent by default.`,
    'Over the line, a box is drawn round the cells that changed.',
  ];
  const caption = wrap(`The newest frame against the one ${N.motionMs} ms before it:`, FULL_CHARS);
  const height = top + gridH + MARGIN;
  return (
    <figure id={id} className="my-8">
      <Svg id={`${id}-svg`} title="Two frames, one comparison" summary={`A ${cols} by ${rows} grid over the picture, with the cells that changed marked and a box drawn round them.`} height={height}>
        <Lines x={MARGIN} y={MARGIN} lines={caption} />
        {Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => {
            const changed = CHANGED.some(([cc, rr]) => cc === c && rr === r);
            return (
              <rect
                key={`${c}-${r}`}
                x={MARGIN + c * cell}
                y={top + r * cellH}
                width={cell}
                height={cellH}
                fill={changed ? ACCENT : 'none'}
                fillOpacity={changed ? 0.55 : 0}
                stroke="currentColor"
                strokeOpacity={0.35}
                strokeWidth={1}
              />
            );
          }),
        )}
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke={ACCENT} strokeWidth={3} />
      </Svg>
      <figcaption className="mt-4 type-label text-white">Two frames, one comparison</figcaption>
      <ol>
        {legend.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
    </figure>
  );
}
