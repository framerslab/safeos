import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { WayGlyph } from '@/components/icons/WayGlyph';
import { IconBell, IconCamera, IconDatabase, IconDownload, IconMail, IconMic, IconServer } from '@/components/icons';
import { Num } from '@/components/visitor/Num';
import { COCO_ANIMAL_CLASSES } from '@/lib/animal-kinds';
import { MAX_PET_PHOTOS, MIN_PET_PHOTOS } from '@/lib/pet-photo-limits';
import { STILLNESS_ALERT_MAX_MINUTES, STILLNESS_ALERT_MIN_MINUTES } from '@/lib/stillness-bounds';
import { MODEL_SIZE_MB } from '@/lib/detection-model-facts';
import { Brand, HomeBirdGlyph } from './Brand';

const modelSize = <><Num>{MODEL_SIZE_MB}</Num>{' '}MB</>;
const animals = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(COCO_ANIMAL_CLASSES);

interface DetectionCard {
  id: string;
  title: string;
  /** The mechanism alone: one tag, or two. */
  tags: readonly ReactNode[];
  glyph: ReactNode;
  summary: ReactNode;
  details: readonly ReactNode[];
  link?: { href: string; label: string };
}

// The four ways to watch, in the app's own order of the cards, then what
// works offline and what stays on the device. Each summary is the card's
// always-visible first line; the closed body holds the rest.
const cards: DetectionCard[] = [
  {
    id: 'motion',
    title: 'Motion and sound',
    tags: ['Frame comparison', 'Microphone level'],
    glyph: <WayGlyph way="monitor" />,
    summary: 'It compares each camera frame with the one before, five times a second, and reads the microphone’s level ten times a second. It alerts when movement or loudness stays above the level you set. It reads how loud a sound is and cannot tell a bark from a slammed door.',
    details: [
      <>It can also alert when nothing has moved for a time you set, from <Num>{STILLNESS_ALERT_MIN_MINUTES}</Num> to <Num>{STILLNESS_ALERT_MAX_MINUTES}</Num> minutes.</>,
      'The five alert sounds are tones the browser makes, so they need no file and play offline.',
    ],
  },
  {
    id: 'lost-found',
    title: 'Lost and Found',
    tags: ['Colour and shape'],
    glyph: <WayGlyph way="lost-found" />,
    summary: <>Add <Num>{MIN_PET_PHOTOS}</Num> to <Num>{MAX_PET_PHOTOS}</Num> photos of your pet. <Brand>SafeOS</Brand> compares what the camera sees with them, by colour and shape, and shows a possible sighting beside your photo for you to check. Another animal, or a cushion in similar colours, can raise one. It works best in daylight.</>,
    details: [
      <>The browser reads each photo’s colours, its <Num>5</Num> main colours, its outline on an <Num>8</Num> by <Num>8</Num> grid and its size, and compares parts of the camera’s picture with them up to twice a second, fewer on a slow device.</>,
    ],
  },
  {
    id: 'people',
    title: 'People',
    tags: ['COCO-SSD on TensorFlow.js', <>{modelSize}, after you agree</>],
    glyph: <WayGlyph way="security" />,
    summary: <>It alerts when more people are in view than you allow, from <Num>0</Num> to <Num>10</Num>. Set it to <Num>0</Num> for an empty place and it alerts when someone comes into view. It counts people and does not know who anyone is.</>,
    details: [
      'It runs an object-detection model in your browser, on the graphics chip; without hardware WebGL it runs on the processor, slower. It checks up to twice a second, after its own motion check.',
      'The model downloads from Google’s storage only after you agree, and Google sees your IP address when it does. Your browser then keeps it, and People and Animals both load it from there.',
    ],
  },
  {
    id: 'wildlife',
    title: 'Animals',
    tags: ['COCO-SSD on TensorFlow.js', <>{modelSize}, after you agree</>],
    glyph: <HomeBirdGlyph />,
    summary: <>It names <Num>{COCO_ANIMAL_CLASSES.length}</Num> kinds of animal: {animals}. It keeps one entry a visit, with its time and its picture while Keep alert pictures is on, and sounds once a visit. It has no name for any other animal.</>,
    details: [
      'It runs the same model as People, once a second at most, after its own motion check. A visit goes on while the model names its kind again within a minute.',
    ],
  },
  {
    id: 'offline',
    title: 'Works offline once saved',
    tags: ['Installable web app', 'Service worker'],
    glyph: <IconDownload />,
    summary: 'Open safeos.sh once online and the browser saves the app’s files. After that, Motion and sound runs with no internet connection, and so does Lost and Found. People and Animals do too once their model is saved.',
    details: [
      'Clearing the browser’s storage removes the saved copy; the next visit online saves it again.',
    ],
  },
  {
    id: 'storage',
    title: 'What stays on your device',
    tags: ['IndexedDB', 'localStorage'],
    glyph: <IconDatabase />,
    summary: 'Frames are compared in your browser. Settings, alerts, your pet’s photos and the frames a page saves stay in this browser’s storage.',
    details: [
      'Settings, alerts, saved frames and your pet’s photos are kept in this browser’s own storage, and the model in its Cache Storage.',
    ],
    link: { href: '/privacy/', label: 'Read the privacy page' },
  },
];

function DetectionCards() {
  const group = { name: 'home-detection' } as Record<string, string>;
  return (
    <div className="home-detection__cards">
      {cards.map(({ id, title, tags, glyph, summary, details, link }) => (
        <details key={id} className="home-detection__card" data-card={id} {...group}>
          <summary>
            <span className="home-detection__glyph" aria-hidden="true">{glyph}</span>
            <h3 className="home-h3">{title}</h3>
            <span className="home-detection__tags">
              {tags.map((tag, index) => <Fragment key={index}>{index > 0 && ' · '}{tag}</Fragment>)}
            </span>
            <span className="home-p home-detection__summary">{summary}</span>
            <span className="home-q__mark" aria-hidden="true" />
          </summary>
          <div className="home-detection__body">
            {details.map((line, i) => <p className="home-p" key={i}>{line}</p>)}
            {link && <Link className="link-row" href={link.href}>{link.label}</Link>}
          </div>
        </details>
      ))}
    </div>
  );
}

interface DiagramNode {
  id: string;
  name: string;
  detail?: ReactNode;
  glyph: ReactNode;
  sources?: readonly string[];
}

const inputs: DiagramNode[] = [
  { id: 'camera', name: 'Camera', glyph: <IconCamera /> },
  { id: 'microphone', name: 'Microphone', glyph: <IconMic /> },
  { id: 'pet-photos', name: 'Your pet’s photos', glyph: <WayGlyph way="lost-found" /> },
];

const checks: DiagramNode[] = [
  {
    id: 'motion',
    name: 'Motion',
    detail: <>frames compared <Num>5</Num> times a second</>,
    glyph: <WayGlyph way="monitor" />,
    sources: ['camera'],
  },
  {
    id: 'picture-change',
    name: 'Picture change',
    detail: <>changed pixels counted <Num>5</Num> times a second</>,
    glyph: <IconCamera />,
    sources: ['camera'],
  },
  {
    id: 'sound',
    name: 'Sound level',
    detail: <>read <Num>10</Num> times a second</>,
    glyph: <IconMic />,
    sources: ['microphone'],
  },
  {
    id: 'lost-found',
    name: 'Lost and Found',
    detail: 'colours and outline compared up to twice a second, fewer on a slow device',
    glyph: <WayGlyph way="lost-found" />,
    sources: ['camera', 'pet-photos'],
  },
  {
    id: 'people-wildlife',
    name: 'People and Animals',
    detail: <>COCO-SSD on TensorFlow.js, on the graphics chip or else the processor, {modelSize}, saved after you agree</>,
    glyph: <HomeBirdGlyph />,
    sources: ['camera'],
  },
];

const outputs: DiagramNode[] = [
  {
    id: 'alert',
    name: 'The alert',
    detail: 'a sound, a notification if the browser allows it, and a line in History',
    glyph: <IconBell />,
    sources: checks.map(({ id }) => id),
  },
  {
    id: 'storage',
    name: 'Kept in this browser',
    detail: 'settings, alerts, saved frames, your pet’s photos and the model',
    glyph: <IconDatabase />,
  },
];

const server: DiagramNode[] = [
  { id: 'server-frames', name: 'Frames from the Motion and sound page', glyph: <IconCamera /> },
  { id: 'server-alerts', name: 'Email, text and Telegram alerts from the server’s own look at the frames', glyph: <IconMail /> },
  { id: 'server-model', name: 'A model on your server, or a hosted one when you give it a key', glyph: <IconServer /> },
];

function DiagramBand({ nodes, from = [] }: { nodes: DiagramNode[]; from?: DiagramNode[] }) {
  return (
    <ul className="home-diagram__band" role="list" style={{ gridTemplateColumns: `repeat(${nodes.length}, minmax(0, 1fr))` }}>
      {nodes.map(({ id, name, detail, glyph, sources }) => (
        <li key={id} className="home-diagram__node" data-node={id}>
          <span className="home-diagram__glyph" aria-hidden="true">{glyph}</span>
          <span className="home-diagram__node-label">{name}{detail && <>: {detail}</>}</span>
          {sources && (
            <span className={from === checks ? 'home-diagram__inputs sr-only' : 'home-diagram__inputs'}>
              <span className="sr-only">From </span>
              {sources.map((source) => from.find((node) => node.id === source)?.name).join(' · ')}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function DiagramWires({ from, to }: { from: DiagramNode[]; to: DiagramNode[] }) {
  const anchor = (index: number, count: number) => (index + 0.5) * 300 / count;
  return (
    <svg className="home-diagram__wires" viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {to.flatMap((target, i) => (target.sources ?? []).map((source) => {
        const start = anchor(from.findIndex(({ id }) => id === source), from.length);
        const end = anchor(i, to.length);
        return (
          <path key={`${source}-${target.id}`} aria-hidden="true" data-from={source} data-to={target.id}
            d={`M ${start} 0 V 4 L ${end} 25 V 29 M ${end - 1.5} 25 L ${end} 29 L ${end + 1.5} 25`}
            vectorEffect="non-scaling-stroke" />
        );
      }))}
    </svg>
  );
}

function DetectionDiagram() {
  return (
    <figure className="home-diagram">
      <figcaption className="sr-only">
        How SafeOS reads the camera and microphone, what it keeps and what a server adds
      </figcaption>
      <ol className="home-diagram__stages" role="list">
        <li>
          <p className="home-diagram__label" data-band="browser">In your browser, on the device that watches</p>
          <DiagramBand nodes={inputs} />
          <DiagramWires from={inputs} to={checks} />
        </li>
        <li>
          <DiagramBand nodes={checks} from={inputs} />
          <DiagramWires from={checks} to={outputs} />
        </li>
        <li><DiagramBand nodes={outputs} from={checks} /></li>
        <li className="home-diagram__server">
          <p className="home-diagram__label" data-band="server">Only with a server you run</p>
          <DiagramBand nodes={server} />
        </li>
      </ol>
    </figure>
  );
}

export function HomeDetection() {
  return (
    <section id="how-it-works" className="home-part home-detection" aria-labelledby="detection-title">
      <div className="home-wrap">
        <h2 id="detection-title" className="home-h2">Computer vision in your browser for motion, people and animal detection</h2>
        <p className="home-p home-detection__lead">
          Pick one of four ways to watch. Motion and sound compares each camera frame with the one before and reads the
          microphone’s level. Lost and Found compares the camera’s picture with photos of your pet, by colour and shape.
          People and Animals run an object-detection model for people and <Num>{COCO_ANIMAL_CLASSES.length}</Num> kinds
          of animal. Open a card to see how each one works.
        </p>
        <DetectionDiagram />
        <DetectionCards />
        <div className="home-detection__code">
          <a className="link-row" href="https://github.com/framerslab/safeos/tree/master/apps/guardian-ui/src/lib">
            Read the detection code on GitHub
          </a>
        </div>
        <div className="home-detection__code">
          <Link className="link-row" href="/how-it-works/">
            How it works, step by step, with the code
          </Link>
        </div>
      </div>
    </section>
  );
}
