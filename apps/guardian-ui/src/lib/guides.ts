/**
 * The guides registry
 *
 * Every guide SafeOS publishes, each written here once: its address under
 * /guides/, its name on the index and in its trail, the title and description
 * written for the search it answers, its h1, its lead, its steps or parts,
 * what the app cannot do, its questions and its links. /guides/, each guide's
 * page, the sitemap, the FAQ and the use pages read this list, so they cannot
 * disagree, and a guide is never a part of another page.
 *
 * Every number comes from the app's own constants (through How it works'
 * numbers), so a number that moves in code moves on the page. A part of a
 * sentence is a string, a number (set in tabular figures) or a link.
 *
 * @module lib/guides
 */

import { N, listOf } from '@/app/how-it-works/numbers';
import { CORD_SAFETY_URL, SAFE_SLEEP_URL } from '@/components/NotAMedicalDevice';
import { SLEEP_PRESETS } from '@/stores/settings-store';
import { KEEP_SWITCH } from './alert-pictures/words';
import { SETUP_STEP_COUNT } from './setup-steps';
import { USES_PATH, USE_PAGE } from './uses';
import type { UseSocialCard, UseStill, WordLink, Words } from './use-words';

export type GuideSlug =
  | 'first-watch'
  | 'nap-mode'
  | 'pet-alerts'
  | 'people-in-view'
  | 'lost-and-found-photos'
  | 'wildlife-alerts'
  | 'your-data'
  | 'fewer-false-alerts'
  | 'low-cost-phone'
  | 'several-phones'
  | 'lost-and-found-no-model';

/** The groups /guides/ lists the guides under, in its order. */
export type GuideGroup = 'Start here' | 'Low-cost devices' | 'Ways to watch' | 'Settings and data';

export const GUIDE_GROUPS: readonly GuideGroup[] = ['Start here', 'Low-cost devices', 'Ways to watch', 'Settings and data'];

export interface GuideStep {
  /** The step's bold first line. */
  head: Words;
  body: Words;
}

/** A part of a guide under its own heading: paragraphs, then a list. */
export interface GuidePart {
  /** The fragment the part's heading answers to. */
  id: string;
  title: string;
  paragraphs?: Words[];
  list?: Words[];
}

export interface GuideQuestion {
  question: string;
  answer: Words;
}

export interface Guide {
  slug: GuideSlug;
  /** Its name on /guides/, in its trail and in a link's words. */
  name: string;
  /** Its page, with the closing slash. */
  path: string;
  group: GuideGroup;
  /** A walk through steps is marked up as a HowTo, an explanation as an article. */
  kind: 'HowTo' | 'Article';
  /** The page title, written for the search the guide answers; " | SafeOS Guardian" follows it where it fits. */
  title: string;
  description: string;
  h1: string;
  /** The answer, first under the h1. */
  lead: Words;
  /** One line on /guides/, under the guide's name. */
  summary: string;
  /** The not-medical line, with its NIH link, stands under the lead. */
  medical?: boolean;
  /** The steps' heading, in the words people search. */
  stepsTitle?: string;
  steps?: GuideStep[];
  parts?: GuidePart[];
  /** What the app cannot do here, in the panel beside the steps. */
  limits: Words[];
  questions: GuideQuestion[];
  more: WordLink[];
  /** A capture of the app's own page, committed under public/. */
  still?: UseStill;
  /** The picture a shared link shows, when the guide has one of its own. */
  socialCard?: UseSocialCard;
}

/** The page that lists the guides, and its name in the header, the footer and the trails. */
export const GUIDES_PATH = '/guides/';
export const GUIDES_TITLE = 'Guides';

/**
 * The day /guides/ or any guide last changed, as YYYY-MM-DD: the sitemap's
 * day and the structured data's. The guides are listed from this registry,
 * so they share one day; change it with any of them.
 */
export const GUIDES_PUBLISHED = '2026-12-04';
export const GUIDES_LAST_CHANGED = '2026-12-04';

/** Where a guide's page is: the one place the address is put together. */
const pathOf = (slug: GuideSlug) => `${GUIDES_PATH}${slug}/`;

/** Each guide's page by a name for code, for a link from the FAQ, Help or a use page. */
export const GUIDE_PAGE = {
  firstWatch: pathOf('first-watch'),
  napMode: pathOf('nap-mode'),
  petAlerts: pathOf('pet-alerts'),
  peopleInView: pathOf('people-in-view'),
  lostAndFoundPhotos: pathOf('lost-and-found-photos'),
  wildlifeAlerts: pathOf('wildlife-alerts'),
  yourData: pathOf('your-data'),
  fewerFalseAlerts: pathOf('fewer-false-alerts'),
  lowCostPhone: pathOf('low-cost-phone'),
  severalPhones: pathOf('several-phones'),
  lostAndFoundNoModel: pathOf('lost-and-found-no-model'),
} as const;

/** The /guides/ page's own words. */
export const GUIDES_PAGE = {
  title: 'SafeOS Guardian guides: setup, alerts and low-cost phones',
  description:
    'Step-by-step guides for SafeOS Guardian, each on its own page: first setup, low-cost phones, Nap Mode, People, Lost and Found, Wildlife and your data.',
  h1: 'Guides for SafeOS: setup, alerts and low-cost phones',
  lead: 'Each guide below has its own page: what to press, what the app does and what it cannot do. They are written against the app as it runs today.',
};

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** A small count as a word ("ten"), a larger one as figures. */
const numberWord = (count: number): string => NUMBER_WORDS[count] ?? String(count);

const infant = SLEEP_PRESETS.infant_sleep;
const mostSlowed = Math.max(...N.slowdowns);

const FAQ: WordLink = { text: 'All questions and answers', href: '/faq/' };
const MOTION_AND_SOUND: WordLink = { text: 'How the motion and sound checks work', href: '/how-it-works/#motion-and-sound' };
const OFFLINE_AND_STORAGE: WordLink = { text: 'What works offline, and where things are kept', href: '/how-it-works/#offline-and-storage' };
const MODELS: WordLink = { text: 'The object-detection model in your browser', href: '/how-it-works/#models' };
const USES: WordLink = { text: 'Uses for an old phone, tablet or laptop', href: USES_PATH };
const PAWBOOST: WordLink = { text: 'PawBoost', href: 'https://www.pawboost.com/', name: true };
const PETCO_LOVE_LOST: WordLink = { text: 'Petco Love Lost', href: 'https://lost.petcolove.org/', name: true };

/** A link to a guide, in the linking page's own words. */
const to = (page: string, text: string): WordLink => ({ text, href: page });

/** What SafeOS is and is not, wherever a guide names a baby, an older person or a place left alone. */
const ADDS_AN_ALERT = 'SafeOS adds an alert. It does not replace a person nearby. A phone or a browser can sleep, lose power or drop the camera, so stay within reach.';
const OPEN_IN_FRONT = 'It watches only while the page is open in front and the screen is on.';
const STAYS_ON_DEVICE = 'The alert sounds on the device that watches. The browser sends no email or text and calls no one.';
const ASK_ADULTS = 'Ask before you watch or listen to another adult. Laws on recording sound differ by place.';
const LIGHT_ENOUGH = 'It sees only where there is light enough for the camera.';
const NO_PHONE_TRIED = 'No phone was tried in our tests: CI walks the app in Chromium on a computer, and no workflow runs Safari or a phone.';

const DOWNLOAD_MODEL: GuideStep = {
  head: ['Press Download detection model.'],
  body: ['It downloads ', N.modelMb, ' MB from Google’s storage, once, after you agree. Watching cannot start until the browser has saved it.'],
};

/** How long an alert's picture stays, and that none is kept with the switch off. */
const PICTURES_KEPT: Words = [
  'Alert pictures are deleted after ', N.keepDays, ' days unless you choose ', listOf(N.keepChoices, 'or'),
  ' days or to keep them. With ', KEEP_SWITCH, ' off, an alert keeps no picture.',
];

const LOST_FOUND_STILL: UseStill = {
  src: '/uses/lost-pet-card.jpg',
  width: 1200,
  height: 630,
  alt: 'The kitten clip in Lost and Found’s camera picture, with a box around a possible sighting.',
  caption: 'Lost and Found’s camera picture of a recorded clip, with a box around a possible sighting.',
};

function guide(slug: GuideSlug, words: Omit<Guide, 'slug' | 'path'>): Guide {
  return { slug, path: pathOf(slug), ...words };
}

export const GUIDES: readonly Guide[] = [
  guide('first-watch', {
    name: 'Set up your first watch',
    group: 'Start here',
    kind: 'HowTo',
    title: 'How to set up SafeOS Guardian on a phone or laptop',
    description:
      'Set up SafeOS Guardian in a browser: allow the camera and microphone, say what the device watches, then start your first watch. Free, with no account.',
    h1: 'Set up SafeOS Guardian on a phone, tablet or laptop',
    lead: [
      'To set up SafeOS Guardian, open safeos.sh in the browser of the phone, tablet or laptop that will watch, allow its camera and microphone, and press Start watching. The device then sounds an alert when something moves in its picture or a sound stays loud.',
    ],
    summary: 'Open the page, allow the camera, say what the device watches and start.',
    medical: true,
    stepsTitle: 'How to set up your first watch',
    steps: [
      {
        head: ['Open safeos.sh on the device that will watch.'],
        body: ['A phone, tablet or laptop with a camera works. A browser gives a page its camera only on a secure address, such as https://safeos.sh, and only after you say yes.'],
      },
      {
        head: ['Press Start setup, then Turn on the camera.'],
        body: ['Setup has ', numberWord(SETUP_STEP_COUNT), ' steps. The first says what SafeOS does on this device. Allow the camera and microphone when the browser asks.'],
      },
      {
        head: ['Say what the device is watching.'],
        body: ['Step 2 shows the live picture with a Motion bar and a Sound bar. Wave or clap to test it, then choose a pet, a baby, an elderly relative, an empty place or a lost pet.'],
      },
      {
        head: ['Press Open the dashboard, then Start watching.'],
        body: ['The line above Start watching names the way it starts: Motion and sound, Lost and Found, People or Wildlife.'],
      },
      {
        head: ['Place the device and leave the page open in front.'],
        body: ['Plug it in, set its screen to stay on and point it at what you want to watch, away from windows, screens and curtains. SafeOS keeps no screen awake.'],
      },
    ],
    limits: [
      [STAYS_ON_DEVICE],
      [OPEN_IN_FRONT],
      ['A change of light, a screen or a curtain moving can set it off.'],
      [ADDS_AN_ALERT],
    ],
    questions: [
      { question: 'Do I need an account?', answer: ['No. safeos.sh needs no account and has no paid plan, and its code is MIT-licensed.'] },
      {
        question: 'Can I skip setup?',
        answer: ['Yes. A call on the home page or a use page opens the dashboard with its way. On a new device, Start watching there asks for the camera and the microphone, saves setup with the answer that fits the way and starts it.'],
      },
      {
        question: 'Which browsers does it work in?',
        answer: ['Any browser that gives a page its camera on a secure address. ', NO_PHONE_TRIED, ' ', { text: 'The FAQ says what each browser keeps', href: '/faq/' }, '.'],
      },
      {
        question: 'Which way to watch should I choose?',
        answer: [
          'Motion and sound for a room: ', to(GUIDE_PAGE.napMode, 'Nap Mode for a nap'), ' or ', to(GUIDE_PAGE.petAlerts, 'alerts for a pet at home'),
          '. ', to(GUIDE_PAGE.peopleInView, 'People'), ' to count the people in view, ', to(GUIDE_PAGE.lostAndFoundPhotos, 'Lost and Found'),
          ' to watch for your pet’s colours, and ', to(GUIDE_PAGE.wildlifeAlerts, 'Wildlife'), ' for ', N.animals, ' kinds of animal.',
        ],
      },
      {
        question: 'Which device should I use?',
        answer: ['One you can leave plugged in. ', to(GUIDE_PAGE.lowCostPhone, 'What an old or low-cost phone needs to run SafeOS'), ' lists the least a device needs.'],
      },
    ],
    more: [
      to(GUIDE_PAGE.lowCostPhone, 'What an old or low-cost phone needs to run SafeOS'),
      to(GUIDE_PAGE.fewerFalseAlerts, 'Fewer false alerts: sensitivity, zones and alert sounds'),
      USES,
      MOTION_AND_SOUND,
      FAQ,
    ],
  }),

  guide('low-cost-phone', {
    name: 'The lowest-cost setup that works',
    group: 'Low-cost devices',
    kind: 'Article',
    title: 'What an old or low-cost phone needs to run SafeOS',
    description:
      'What an old or low-cost Android phone needs to run SafeOS Guardian: a camera, a browser, power and a place to stand. Motion and sound alerts download no model.',
    h1: 'The lowest-cost setup that works: what a phone needs to run SafeOS',
    lead: [
      'The least SafeOS needs is a phone, tablet or laptop with a camera and a browser that gives a page its camera on a secure address. An older or low-cost Android phone does the job: motion and sound alerts and Lost and Found run in the browser with no model, so there is nothing to download but the page.',
    ],
    summary: 'The least a device needs, which ways download a model, what runs with no connection, and where to stand the phone.',
    parts: [
      {
        id: 'what-the-device-needs',
        title: 'What the device needs',
        list: [
          ['A camera, and a microphone for sound alerts. A device with no microphone still gives its camera.'],
          ['A browser that gives a page its camera on a secure address, such as https://safeos.sh. The browser asks before the first watch.'],
          ['Room in the browser’s storage for the app’s files, your settings, alerts and pictures. The browser sets how much a site may keep.'],
          ['Power. Leave the device plugged in and set its screen to stay on: SafeOS keeps no screen awake.'],
          ['The page asks a phone for its back camera at ', N.cameraWidth, ' by ', N.cameraHeight, ', and takes the size the camera gives.'],
        ],
      },
      {
        id: 'which-ways-download-a-model',
        title: 'Which ways download a model',
        paragraphs: [
          ['Motion and sound and Lost and Found download none. They compare pixels and colours with arithmetic in the browser.'],
          ['People and Wildlife download one object-detection model of ', N.modelMb, ' MB from Google’s storage, once, after you agree. The browser keeps it, so later watches load it from the device.'],
          [
            'The model is slow on a slow processor. On our Measure run, on a server computer with no graphics card, one check took about ', N.laptopInferenceS,
            ' s at full speed and ', N.phoneSlowestInferenceS, ' s with the processor slowed ', mostSlowed, ' times. At that slowest setting Lost and Found still made ',
            N.phoneSlowestLostFound, ' comparisons a second. No phone was measured.',
          ],
        ],
      },
      {
        id: 'with-no-connection',
        title: 'What runs with no connection, and what needs Wi-Fi',
        paragraphs: [
          ['Open safeos.sh once online, and a service worker stores the app’s pages and their scripts. After that the pages, motion and sound alerts and Lost and Found open and run with no connection; People and Wildlife do once their model is saved. Browsers may delete what a site keeps.'],
        ],
        list: [
          ['Wi-Fi for the first visit to safeos.sh.'],
          ['Wi-Fi for the detection model’s download, on People and Wildlife.'],
          ['A connection for an online voice, only if you choose one for spoken alerts.'],
          ['A connection to a server of your own, only if you connect one.'],
        ],
      },
      {
        id: 'power-and-placement',
        title: 'Power and placement',
        list: [
          ['Keep the device plugged in, on a steady surface, out of direct sun. SafeOS does not measure the device’s heat.'],
          ['Keep the page open in front. A watch in a hidden tab can check far less often or stop.'],
          ['Point the camera away from windows, screens and curtains: a change of light counts as change.'],
          ['Keep the device and its cable out of reach of children and pets.'],
        ],
      },
      {
        id: 'an-older-phone',
        title: 'An older or low-cost Android phone',
        paragraphs: [
          [NO_PHONE_TRIED, ' So try the phone before you rely on it: open safeos.sh, start a watch and wave at the camera. If the alert sounds, the phone does the job.'],
          ['Start with Motion and sound or Lost and Found, which ask least of a phone. Try People or Wildlife once those run well.'],
        ],
      },
    ],
    limits: [
      [STAYS_ON_DEVICE],
      [OPEN_IN_FRONT],
      ['A phone or a browser can sleep and drop the camera, and SafeOS cannot wake it.'],
      [ADDS_AN_ALERT],
    ],
    questions: [
      {
        question: 'Does it need an app from a store?',
        answer: ['No. SafeOS is a web page. Its web app manifest lets a browser add it to the home screen, where it opens in a window of its own.'],
      },
      {
        question: 'Does the phone need a SIM card or a phone plan?',
        answer: ['No. It needs a connection for the first visit and for a model download, and Wi-Fi does both.'],
      },
      {
        question: 'Which way asks least of a phone?',
        answer: ['Motion and sound, then Lost and Found. Neither runs a model. People and Wildlife ask most, since they run one.'],
      },
      {
        question: 'Can I use more than one phone?',
        answer: ['Yes. ', to(GUIDE_PAGE.severalPhones, 'Use several old or low-cost phones as cameras at once'), ' says how each one alerts.'],
      },
    ],
    more: [
      to(GUIDE_PAGE.severalPhones, 'Use several old or low-cost phones as cameras at once'),
      to(GUIDE_PAGE.lostAndFoundNoModel, 'Lost and Found with no AI model: how the comparison works'),
      to(GUIDE_PAGE.firstWatch, 'Set up SafeOS Guardian on a phone, tablet or laptop'),
      OFFLINE_AND_STORAGE,
      FAQ,
    ],
  }),

  guide('several-phones', {
    name: 'Several phones watching at once',
    group: 'Low-cost devices',
    kind: 'HowTo',
    title: 'Use several old phones as cameras at the same time',
    description:
      'Run SafeOS Guardian on several old or low-cost phones at once: each phone runs its own watch, sounds its own alert and keeps its own History.',
    h1: 'Use several old or low-cost phones as cameras at once',
    lead: [
      'To watch several places at once, open safeos.sh on a phone in each place and start a watch on each. Every phone runs its own watch in its own browser, sounds its own alert and keeps its own History, and safeos.sh has no account to sign them in to.',
    ],
    summary: 'One phone a place: each runs its own watch, sounds its own alert and keeps its own History.',
    stepsTitle: 'How to set up several phones',
    steps: [
      {
        head: ['Stand a phone in each place.'],
        body: ['Open safeos.sh on each, allow its camera and microphone, and say what it watches. Each phone keeps its own settings.'],
      },
      {
        head: ['Choose the way for each place.'],
        body: ['Motion and sound for a room, Lost and Found at the door your pet left by, People for a place that should be empty, Wildlife for the yard. A watch needs its page open in front, so each phone runs one way at a time.'],
      },
      {
        head: ['Give each phone its own alert sound.'],
        body: ['Settings, Sounds on each phone takes a sound of your own, so you can tell by ear which place alerted.'],
      },
      {
        head: ['Plug every phone in and set its screen to stay on.'],
        body: ['SafeOS keeps no screen awake, and a phone that sleeps drops its camera.'],
      },
      {
        head: ['Read each phone’s History.'],
        body: ['Each alert is listed on the phone that raised it, with its time and, unless you turned that off, a picture of the moment.'],
      },
    ],
    parts: [
      {
        id: 'alerts-in-one-place',
        title: 'Can every phone send its alerts to one place?',
        paragraphs: [
          ['Not on safeos.sh today. Each phone’s alert is a sound on that phone, a notification from its open page if the browser allows it, and an entry in its own History. The browser sends no email or text and calls no one.'],
          ['A server you run has its own channels, email, SMS, Telegram and push, for the alerts its own analysis raises. The web app’s frames do not reach that analysis: the server refuses them, because their message names no stream. So a server does not gather the phones’ alerts either.'],
          ['What works today: keep the phones where you can hear them, give each its own sound and read each one’s History when you pass it.'],
          ['If one place for every phone’s alerts would help you, write to team@frame.dev and say how you would use it.'],
        ],
      },
    ],
    limits: [
      ['Each phone’s alerts stay on that phone.'],
      ['safeos.sh has no page that shows several phones together, and one phone cannot show another phone’s camera.'],
      ['Two phones that see the same place both alert on the same movement.'],
      [OPEN_IN_FRONT],
      [ASK_ADULTS],
    ],
    questions: [
      {
        question: 'Do the phones share an account?',
        answer: ['No. safeos.sh has no account. Each phone keeps its settings, alerts and pictures in its own browser.'],
      },
      {
        question: 'How many phones can I use?',
        answer: ['As many as you have. Each one runs its own copy of the page, and safeos.sh has no paid plan.'],
      },
      {
        question: 'Do they all need Wi-Fi?',
        answer: ['Each needs a connection once, to open safeos.sh, and once more for the model on People or Wildlife. After that a phone keeps watching with no connection.'],
      },
      {
        question: 'Which phones will do?',
        answer: [to(GUIDE_PAGE.lowCostPhone, 'What an old or low-cost phone needs to run SafeOS'), ' lists the least a device needs.'],
      },
    ],
    more: [
      to(GUIDE_PAGE.lowCostPhone, 'What an old or low-cost phone needs to run SafeOS'),
      to(GUIDE_PAGE.fewerFalseAlerts, 'Fewer false alerts: sensitivity, zones and alert sounds'),
      { text: 'Self-hosted camera AI with Ollama: what the server does', href: '/blog/self-hosted-camera-ai-ollama/' },
      FAQ,
    ],
  }),

  guide('lost-and-found-no-model', {
    name: 'Lost and Found with no AI model',
    group: 'Low-cost devices',
    kind: 'Article',
    title: 'Lost pet camera with no AI model: how Lost and Found works',
    description:
      'Lost and Found in SafeOS Guardian compares a camera’s picture with the colours and outline of your pet’s photos. It downloads no model and runs on any device.',
    h1: 'Lost and Found with no AI model: colours and outline, on any device',
    lead: [
      'Lost and Found needs no AI model. It compares the colours and outline of the camera’s picture with the photos you add, using arithmetic in the browser, so it runs on any device that runs the page, an older or low-cost Android phone among them.',
    ],
    summary: 'The colour and outline comparison, why it downloads nothing, and how it differs from the animal model on Wildlife.',
    still: LOST_FOUND_STILL,
    socialCard: { src: LOST_FOUND_STILL.src, alt: LOST_FOUND_STILL.alt },
    parts: [
      {
        id: 'how-the-comparison-works',
        title: 'How the comparison works',
        paragraphs: [
          [
            'Up to twice a second, the browser compares the colours of the whole camera picture with your pet’s photos. When they are far apart, it goes no further. When they are close, it compares each part of the picture that moved since the comparison before with your photos: their colours, main colours, outline on an ',
            N.edgeGrid, ' by ', N.edgeGrid, ' grid and size.',
          ],
          ['When a part comes close enough, the page shows a possible sighting with that picture beside your photo, so you can check it yourself.'],
        ],
      },
      {
        id: 'why-no-model',
        title: 'Why it downloads nothing',
        paragraphs: [
          ['A photo’s colours and outline are numbers the browser works out and compares with arithmetic. Nothing is trained, and nothing is downloaded beyond the page, so the first watch can start as soon as your photos are added.'],
          ['On our Measure run, on a server computer with its processor slowed ', mostSlowed, ' times, it still made ', N.phoneSlowestLostFound, ' comparisons a second. No phone was measured, so try yours.'],
        ],
      },
      {
        id: 'the-animal-model-is-separate',
        title: 'The animal model is a separate way to watch',
        paragraphs: [
          ['Wildlife is another way to watch, with its own page. It runs a deep-learning model of ', N.modelMb, ' MB that names ', N.animals, ' kinds of animal, and that download is optional.'],
          ['What is live today: the colour and outline comparison runs by itself, with no model. Each way to watch has its own page, and a phone runs one at a time.'],
        ],
      },
    ],
    limits: [
      ['It cannot tell your pet from another animal, or from a cushion or a bag in similar colours.'],
      ['A possible sighting is a question for you to check, never an answer.'],
      ['The background in a photo counts too, so crop each photo close to your pet.'],
      [LIGHT_ENOUGH],
      ['The sighting shows on the device that watches. It sends no email or text.'],
    ],
    questions: [
      {
        question: 'Does it use AI?',
        answer: ['It runs no AI model. It reads colours and outline and compares them with arithmetic, in the browser.'],
      },
      {
        question: 'Will it tell me it is my pet?',
        answer: ['No. It shows a possible sighting, the camera’s picture beside your photo, for you to check. Post on ', PAWBOOST, ' or ', PETCO_LOVE_LOST, ' as well.'],
      },
      {
        question: 'Can it run together with Wildlife?',
        answer: ['Not as one watch. Today each is its own way to watch, with its own page.'],
      },
      {
        question: 'Does it run on an old phone?',
        answer: ['It needs a camera and a browser that gives a page its camera. ', to(GUIDE_PAGE.lowCostPhone, 'What an old or low-cost phone needs to run SafeOS'), ' has the list.'],
      },
      {
        question: 'How do I set it up?',
        answer: [to(GUIDE_PAGE.lostAndFoundPhotos, 'Add your pet’s photos and set the Alert line'), ', then ', { text: 'watch the door for a lost cat or dog', href: USE_PAGE.lostPet }, '.'],
      },
    ],
    more: [
      to(GUIDE_PAGE.lostAndFoundPhotos, 'Lost and Found: add your pet’s photos and set the Alert line'),
      { text: 'An old phone to watch the door for a lost cat or dog', href: USE_PAGE.lostPet },
      { text: 'Image similarity by colour histogram, k-means and edges', href: '/blog/image-similarity-by-colour-and-edges/' },
      { text: 'How Lost and Found compares a pet’s photos', href: '/how-it-works/#lost-and-found' },
      FAQ,
    ],
  }),

  guide('nap-mode', {
    name: 'Nap Mode for a baby’s nap',
    group: 'Ways to watch',
    kind: 'HowTo',
    title: 'Nap Mode: motion and sound alerts for a baby’s nap',
    description:
      'How to use Nap Mode in SafeOS Guardian: set the nap’s length, run its camera, motion and sound checks, and hear the alert first. Not a medical device.',
    h1: 'Nap Mode: motion and sound alerts for a baby’s nap',
    lead: [
      'Nap Mode starts a watch for a short nap on the device in the room: it sounds an alert on a small movement in its picture or a sound, such as crying, that stays loud. Use it while you stay close enough to hear that device.',
    ],
    summary: 'Set the nap’s length, run the three checks and hear the alert before the nap starts.',
    medical: true,
    stepsTitle: 'How to start a nap watch with Nap Mode',
    steps: [
      {
        head: ['Place the device ', { text: '3 feet (1 metre) or more', href: CORD_SAFETY_URL }, ' from the crib.'],
        body: ['Keep the device and its cord out of reach, with the whole sleep space in view. Plug it in and set its screen to stay on.'],
      },
      {
        head: ['Start a Motion and sound watch.'],
        body: ['On the dashboard, choose Motion and sound and press Start watching. Under the key, the dashboard shows the safe-sleep and cord guidance.'],
      },
      {
        head: ['On the watch, press Nap Mode.'],
        body: ['Set the nap’s length, then run its camera, motion and sound checks. Nap Mode plays the alert at the volume it will use, so set the device loud enough to hear from where you will be.'],
      },
      {
        head: ['Press Start Nap Mode.'],
        body: ['The watch starts with the ', infant.name, ' setting. Keep the page open in front.'],
      },
      {
        head: ['Stay within earshot.'],
        body: ['The alert sounds only on the device in the room. It sends no email or text and calls no one.'],
      },
    ],
    limits: [
      ['A fan, a curtain, changing light or a pet can set it off.'],
      ['In a dark room the camera sees little. Sound alerts work in the dark.'],
      ['The sound alert measures loudness, whatever made the sound.'],
      [OPEN_IN_FRONT],
      [ADDS_AN_ALERT],
    ],
    questions: [
      {
        question: `What does the ${infant.name} setting alert on?`,
        answer: [
          'A count of changed pixels: it compares the picture with the one ', N.pictureBackMs, ' ms earlier and alerts when ', infant.absolutePixelThreshold,
          ' pixels have changed colour, or when sound stays over its line. ', { text: 'The FAQ gives each setting’s count', href: '/faq/' }, '.',
        ],
      },
      {
        question: 'Will the alert wake my baby?',
        answer: ['It can, since it plays in the room. Before the nap starts, Nap Mode plays the alert at the volume it will use.'],
      },
      {
        question: 'Can I hear the alert on a second phone?',
        answer: ['Not on safeos.sh. The alert stays on the device in the room, so stay close enough to hear it.'],
      },
      {
        question: 'Does it monitor breathing?',
        answer: [
          'No. SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS. Read the ',
          { text: 'NIH’s safe-sleep guidance', href: SAFE_SLEEP_URL },
          ' before the first nap.',
        ],
      },
    ],
    more: [
      { text: 'Use an old phone or laptop as a baby monitor for naps', href: USE_PAGE.babyNap },
      to(GUIDE_PAGE.fewerFalseAlerts, 'Fewer false alerts: sensitivity, zones and alert sounds'),
      MOTION_AND_SOUND,
      { text: 'Safe-sleep guidance from the NIH', href: SAFE_SLEEP_URL },
      FAQ,
    ],
  }),

  guide('pet-alerts', {
    name: 'Motion and sound alerts for a pet',
    group: 'Ways to watch',
    kind: 'HowTo',
    title: 'Pet camera alerts: motion, sound and a History of each',
    description:
      'Set SafeOS Guardian’s motion and sound alerts for a pet at home: the sound line, a sound you recorded, and the History that lists each alert with its time.',
    h1: 'Set motion and sound alerts for a pet at home',
    lead: [
      'For a pet at home, SafeOS alerts on movement in the camera’s picture and on sound that stays loud, and History lists each alert with its time for when you are back. Use it for a short time out, never to leave a pet alone for long.',
    ],
    summary: 'The sound line, a sound you recorded, and the History that lists each alert.',
    stepsTitle: 'How to set alerts for a pet',
    steps: [
      {
        head: ['Choose A pet as what the device watches.'],
        body: ['Setup’s second step asks. The answer sets the Motion and sound setting the watch starts with.'],
      },
      {
        head: ['Point the camera where your pet spends its time.'],
        body: ['Bowls and bed in view work well. Keep the device plugged in, out of direct sun, with the cable out of your pet’s reach.'],
      },
      {
        head: ['Set the sound line by listening to the room.'],
        body: ['The sound alert goes off when sound stays above your line, whatever made it. In Settings, Detection, a lower audio sensitivity raises the line.'],
      },
      {
        head: ['Add a sound you recorded, if you want one.'],
        body: ['Settings, Sounds takes a sound of your own, and you choose when it plays.'],
      },
      {
        head: ['Open History on that device when you are back.'],
        body: ['Each alert is listed with its time, and with a picture while ', KEEP_SWITCH, ' is on.'],
      },
    ],
    limits: [
      ['History lists a loud sound, whatever made it: the alert cannot tell a bark from a door or a television.'],
      ['Each move your pet makes can raise an alert.'],
      ['The alerts stay on the device at home, and nothing shows its camera from another place.'],
      ['It can play a sound you recorded, and has no two-way talk.'],
      [OPEN_IN_FRONT],
    ],
    questions: [
      { question: 'How long are alert pictures kept?', answer: PICTURES_KEPT },
      {
        question: 'How long can I leave my pet with it?',
        answer: ['Use it for short absences, never to leave a pet alone for long.'],
      },
      {
        question: 'Why so many alerts?',
        answer: ['Every move counts. ', to(GUIDE_PAGE.fewerFalseAlerts, 'Lower the sensitivity or watch only some zones'), '.'],
      },
    ],
    more: [
      { text: 'An old phone as a pet camera while you are out', href: USE_PAGE.petOut },
      to(GUIDE_PAGE.fewerFalseAlerts, 'Fewer false alerts: sensitivity, zones and alert sounds'),
      to(GUIDE_PAGE.yourData, 'Where SafeOS keeps your alerts and pictures'),
      MOTION_AND_SOUND,
      FAQ,
    ],
  }),

  guide('people-in-view', {
    name: 'People in view',
    group: 'Ways to watch',
    kind: 'HowTo',
    title: 'Get an alert when more people are in view than you allow',
    description:
      'Set up People in SafeOS Guardian: download the detection model, set Allowed Persons, choose a loud or a silent alert, and read the saved pictures.',
    h1: 'People: an alert when more people are in view than you allow',
    lead: [
      'People counts the shapes its object-detection model calls a person in the camera’s picture, and alerts when there are more than you allow. It does not know who anyone is.',
    ],
    summary: 'Download the model, set Allowed Persons, choose a loud or a silent alert and read the saved pictures.',
    stepsTitle: 'How to set up People',
    steps: [
      {
        head: ['Choose People on the dashboard and press Start watching.'],
        body: ['On a device that has not saved the detection model, that takes you to the People page.'],
      },
      DOWNLOAD_MODEL,
      {
        head: ['Set Allowed Persons.'],
        body: ['From 0 to 10. At 0, anyone in view raises an alert; at 1, a second person does.'],
      },
      {
        head: ['Choose the Alert Mode.'],
        body: ['Extreme sounds a siren, speaks a warning and flashes the screen, each with its own switch. Silent saves the alert with no siren, voice, flash or notification.'],
      },
      {
        head: ['Press Start watching and step out of view.'],
        body: ['Watching starts after a short wait, which you set to 0, 10, 30 or 60 seconds.'],
      },
      {
        head: ['Read the alerts with the History key.'],
        body: ['Each alert is saved with its time, and with a picture while ', KEEP_SWITCH, ' is on. JSON and CSV download a list of times and counts, without the pictures.'],
      },
    ],
    limits: [
      ['It counts shapes the model calls a person. It does not know who anyone is.'],
      ['The model can call something else a person, and can miss someone small, far away or in poor light.'],
      ['The model runs when part of the picture changes, and every five seconds while an alert is on.'],
      ['It adds an alert. It does not replace locks, an alarm service or emergency services.'],
      [ASK_ADULTS],
    ],
    questions: [
      {
        question: 'Does People know who is in the picture?',
        answer: ['No. It counts the shapes the model calls a person and compares the count with Allowed Persons.'],
      },
      {
        question: 'Where are the pictures kept?',
        answer: ['In this browser, for up to ', N.maxPeoplePictures, ' alerts. ', ...PICTURES_KEPT],
      },
      {
        question: 'Does it run with no connection?',
        answer: ['Yes, once the model is saved on that device and safeos.sh has been opened online there.'],
      },
      {
        question: 'Will it run on an old phone?',
        answer: ['The model is slow on a slow processor. ', to(GUIDE_PAGE.lowCostPhone, 'What an old or low-cost phone needs to run SafeOS'), ' has the measured times.'],
      },
    ],
    more: [
      { text: 'Object detection in the browser: COCO-SSD on TensorFlow.js', href: '/blog/object-detection-in-the-browser/' },
      MODELS,
      to(GUIDE_PAGE.yourData, 'Where SafeOS keeps your alerts and pictures'),
      FAQ,
    ],
  }),

  guide('lost-and-found-photos', {
    name: 'Lost and Found: photos and settings',
    group: 'Ways to watch',
    kind: 'HowTo',
    title: 'Lost and Found: add your pet’s photos and tune the alerts',
    description:
      'Set up Lost and Found in SafeOS Guardian: add three to five close-cropped photos of your pet, set Colour sensitivity and the Alert line, then start.',
    h1: 'Lost and Found: add your pet’s photos and set the Alert line',
    lead: [
      'Lost and Found compares the camera’s picture with the colours and outline in your pet’s photos and shows a possible sighting beside your photo, for you to check. It cannot tell your pet from a look-alike.',
    ],
    summary: 'Add close-cropped photos, set Colour sensitivity and the Alert line, and choose how it alerts.',
    stepsTitle: 'How to set up Lost and Found',
    steps: [
      {
        head: ['Choose Lost and Found on the dashboard and press Start watching.'],
        body: ['With no pet saved, that takes you to the Lost and Found page.'],
      },
      {
        head: ['Name your pet and add ', numberWord(N.petPhotosMin), ' to ', numberWord(N.petPhotosMax), ' photos.'],
        body: ['Crop each photo close to your pet: SafeOS reads the whole photo, background too. Use photos from more than one side and in more than one light.'],
      },
      {
        head: ['Set Colour sensitivity and the Alert line.'],
        body: ['The watch alerts when its comparison reaches the Alert line. A higher line gives fewer alerts and may miss your pet. A lower one alerts more often, on other animals and things of a similar colour too.'],
      },
      {
        head: ['Choose how it alerts.'],
        body: ['Sound alert and Browser notification each have a switch. Image Flash Overlay shows your photos full screen when the watch alerts, and Speak alert message says a line aloud.'],
      },
      {
        head: ['Press Start Monitoring.'],
        body: ['Keep the page open in front and the device plugged in, and check each possible sighting against your photo.'],
      },
    ],
    limits: [
      ['It cannot tell your pet from another animal, or from a cushion or a bag in similar colours.'],
      [LIGHT_ENOUGH],
      ['The sighting shows on the device that watches. It sends no email or text.'],
      ['Post an alert on ', PAWBOOST, ' or ', PETCO_LOVE_LOST, ' too.'],
    ],
    questions: [
      {
        question: 'How often does it compare?',
        answer: ['Up to twice a second, while the device keeps up.'],
      },
      {
        question: 'Does it download a model?',
        answer: ['No. ', to(GUIDE_PAGE.lostAndFoundNoModel, 'Lost and Found runs with no AI model'), ', on colours and outline alone.'],
      },
      {
        question: 'Why did it alert on something else?',
        answer: ['It compares colours and coarse shape, so anything in your pet’s colours can raise a possible sighting. Crop your photos closer, or raise the Alert line a little.'],
      },
    ],
    more: [
      to(GUIDE_PAGE.lostAndFoundNoModel, 'Lost and Found with no AI model: how the comparison works'),
      { text: 'An old phone to watch the door for a lost cat or dog', href: USE_PAGE.lostPet },
      { text: 'How Lost and Found compares a pet’s photos', href: '/how-it-works/#lost-and-found' },
      FAQ,
    ],
  }),

  guide('wildlife-alerts', {
    name: 'Wildlife alerts',
    group: 'Ways to watch',
    kind: 'HowTo',
    title: 'Wildlife alerts: which animals, which sizes, which sounds',
    description: `How Wildlife works in SafeOS Guardian: the ${N.animals} kinds of animal its model names, the large and small animal switches, the alert sounds and the saved sightings.`,
    h1: 'Wildlife: choose which animals alert and how they sound',
    lead: [
      'Wildlife runs an object-detection model in the browser that names ', N.animals,
      ' kinds of animal, and alerts when one is in view. Two switches choose whether large and small animals alert, and each sighting keeps its picture while ', KEEP_SWITCH, ' is on.',
    ],
    summary: 'The ten kinds of animal, the large and small animal switches, the alert sounds and the saved sightings.',
    stepsTitle: 'How to set up Wildlife',
    still: {
      src: '/uses/wildlife-sighting.jpg',
      width: 798,
      height: 388,
      alt: 'The Wildlife page’s camera picture of the kitten clip: a pale kitten sitting on a grey carpet.',
      caption: 'The kitten clip in the Wildlife page’s camera picture, while it watches.',
    },
    socialCard: { src: '/uses/wildlife-card.jpg', alt: 'The Wildlife page’s camera picture of the kitten clip: a pale kitten sitting on a grey carpet.' },
    steps: [
      {
        head: ['Choose Wildlife on the dashboard and press Start watching.'],
        body: ['On a device that has not saved the detection model, that takes you to the Wildlife page.'],
      },
      DOWNLOAD_MODEL,
      {
        head: ['Set the two alert switches.'],
        body: ['Large Animal Alerts covers horses, cows, bears, elephants, zebras and giraffes. Small Animal Alerts covers cats and birds. Dogs and sheep are medium and always alert.'],
      },
      {
        head: ['Press Start Monitoring.'],
        body: ['Each sighting is saved in this browser, up to ', N.maxWildlife, ' by default, with its picture while ', KEEP_SWITCH, ' is on.'],
      },
      {
        head: ['Listen for the alert.'],
        body: ['A bear plays the most urgent alert sound, then an elephant, then a zebra. Every other animal plays the standard sound, and a spoken alert names the animal.'],
      },
    ],
    limits: [
      ['It names only those ', N.animals, ': ', listOf(N.animalNames), '.'],
      ['Another animal may be marked as a cat or a dog, or not at all.'],
      ['It says bird, never which bird.'],
      ['Something small or far away may not start it.'],
      [LIGHT_ENOUGH],
    ],
    questions: [
      {
        question: 'Why did a cat or a bird not alert?',
        answer: ['Small Animal Alerts may be off, or the animal was too small or too far away to start the model.'],
      },
      {
        question: 'Does it need a connection?',
        answer: ['Only to download the model, ', N.modelMb, ' MB from Google’s storage. After that it runs with no connection.'],
      },
      {
        question: 'Can it look for my own pet?',
        answer: ['No. It names kinds of animal. ', to(GUIDE_PAGE.lostAndFoundNoModel, 'Lost and Found compares the picture with your pet’s photos'), ', with no model.'],
      },
    ],
    more: [
      { text: 'Use an old phone as a backyard wildlife camera', href: USE_PAGE.wildlife },
      { text: 'Object detection in the browser: COCO-SSD on TensorFlow.js', href: '/blog/object-detection-in-the-browser/' },
      MODELS,
      FAQ,
    ],
  }),

  guide('fewer-false-alerts', {
    name: 'Sensitivity, zones and alert sounds',
    group: 'Settings and data',
    kind: 'HowTo',
    title: 'Fewer false alerts: sensitivity, zones and alert sounds',
    description:
      'Cut false alerts in SafeOS Guardian: lower the motion and audio sensitivity, watch only some zones, and set the alert’s sound, volume and quiet hours.',
    h1: 'Fewer false alerts: set sensitivity, zones and alert sounds',
    lead: [
      'A higher motion or audio sensitivity lowers the line an alert starts at, so more things set it off. For fewer false alerts, lower the sensitivity in Settings, Detection, watch only the zones you need and keep windows and moving things out of the picture.',
    ],
    summary: 'Lower the sensitivity, watch only some zones, and set the alert’s sound, volume and quiet hours.',
    stepsTitle: 'How to get fewer false alerts',
    steps: [
      {
        head: ['Lower the motion sensitivity.'],
        body: [
          'The line is 100 minus the motion sensitivity: ', N.defaultMotionLine, ' per cent of the picture under the default setting, ', N.defaultPresetName,
          '. A lower sensitivity raises the line, so it takes more movement to start an alert, and a small one may be missed.',
        ],
      },
      {
        head: ['Lower the audio sensitivity for a loud room.'],
        body: ['The sound alert goes off when sound stays above your line, whatever made it. Microphones differ, so set the line by listening to the room.'],
      },
      {
        head: ['Watch only some zones.'],
        body: ['On Settings, Detection Zones, turn off Full Screen and turn on the zones you want, so the motion check counts only those parts.'],
      },
      {
        head: ['Keep moving things out of the picture.'],
        body: ['A change of light, the camera adjusting its exposure, or a screen, a curtain or a tree moving in a window all count as change.'],
      },
      {
        head: ['Set the alert’s sound and volume.'],
        body: ['Settings, Sounds sets the alert’s volume and takes a sound of your own. An alert you have not acknowledged gets louder in steps, so acknowledge it to stop that.'],
      },
      {
        head: ['Set quiet hours if you want them.'],
        body: ['Settings, Quiet Hours sets the hours when alerts make no sound.'],
      },
    ],
    limits: [
      ['Fewer alerts means some real movement or sound is missed.'],
      ['The checks compare pixels and loudness. They cannot tell what moved or what made a sound.'],
      ['On People and Wildlife the model can call something else a person or an animal, so look at the picture each alert keeps.'],
      [OPEN_IN_FRONT],
    ],
    questions: [
      {
        question: 'Why did I get an alert when nothing was there?',
        answer: ['The checks compare pixels, so a change of light or the camera adjusting its exposure counts as change. ', { text: 'The limits of the motion and sound checks', href: '/how-it-works/#motion-and-sound' }, ' are listed with them.'],
      },
      {
        question: 'Is the sound level in decibels?',
        answer: ['No. It is the level the browser reads from the microphone, on a scale of its own. ', { text: 'The FAQ shows how it is worked out', href: '/faq/' }, '.'],
      },
      {
        question: 'What does Processing Mode change?',
        answer: ['Local runs every check in the browser. The other modes also send the Motion and sound page’s frames to a server you run, once you have saved its address.'],
      },
    ],
    more: [
      MOTION_AND_SOUND,
      { text: 'Webcam motion detection in JavaScript, plus sound levels', href: '/blog/webcam-motion-detection-javascript/' },
      to(GUIDE_PAGE.yourData, 'Where SafeOS keeps your alerts and pictures'),
      FAQ,
    ],
  }),

  guide('your-data', {
    name: 'Your alerts and pictures on the device',
    group: 'Settings and data',
    kind: 'Article',
    title: 'Where SafeOS keeps alerts and pictures, and how to delete them',
    description:
      'Where SafeOS Guardian keeps settings, alerts, pictures and pet photos in your browser, how long it keeps them, and how to export, delete or clear them.',
    h1: 'Where SafeOS keeps your alerts and pictures, and how to export or delete them',
    lead: [
      'SafeOS keeps your settings, alerts, alert pictures and pet photos in the browser of the device that watches. History exports them, each alert and picture has its own delete, and Settings, Data on this device clears everything.',
    ],
    summary: 'What is kept in the browser and for how long, what leaves the device, and how to export, delete or clear it.',
    parts: [
      {
        id: 'where-things-are-kept',
        title: 'Where things are kept',
        paragraphs: [
          ['In this browser: your settings and Wildlife’s sightings, with their pictures, in its localStorage; alerts, alert pictures, Lost and Found’s sightings and People’s pictures in its IndexedDB; People’s alerts and your pet’s photos in both; the app’s files and the detection model in its Cache Storage.'],
          PICTURES_KEPT,
        ],
      },
      {
        id: 'what-leaves-the-device',
        title: 'What leaves the device',
        paragraphs: [['With no server connected, no camera frame, sound or picture is sent anywhere: the checks run in this browser. Four connections do happen.']],
        list: [
          ['GitHub, which hosts safeos.sh, logs your IP address.'],
          ['Google’s storage sees your IP address when you agree to the detection model’s download.'],
          ['An online voice, only if you choose one for spoken alerts, receives the words it speaks.'],
          ['A server you run receives the Motion and sound page’s frames while that page watches, once you save its address in the default Hybrid mode.'],
        ],
      },
      {
        id: 'export',
        title: 'How to export',
        paragraphs: [['On History, Download Bundle saves your settings, the alerts listed there and saved frames as one file.']],
      },
      {
        id: 'delete',
        title: 'How to delete alerts and pictures',
        list: [
          ['In History, Delete alert on a row deletes that alert with its picture, and Select ticks several for one delete.'],
          ['Clear history deletes the alerts older than a day or a week, or everything.'],
          ['Delete all alert pictures, above History’s list and in Settings, Detection, deletes every alert picture and keeps the alerts’ words.'],
          ['The People and Lost and Found galleries delete all their pictures in one press.'],
          ['Each delete asks first and cannot be undone.'],
        ],
      },
      {
        id: 'clear-everything',
        title: 'How to clear everything',
        paragraphs: [
          ['On Settings, Data on this device, Clear all data on this device empties the app’s databases, deletes its caches, the detection model among them, and removes its keys from this browser. Records on a server you run stay on that server.'],
          ['Clearing the browser’s own data for safeos.sh removes the same things, so export first if you want a copy.'],
        ],
      },
    ],
    limits: [
      ['What is kept exists on that device alone: clear the browser’s data and it is gone.'],
      ['Browsers may delete what a site keeps.'],
      ['The export is a file on your device. SafeOS has no account to restore it to.'],
    ],
    questions: [
      {
        question: 'Do you store my data on a server?',
        answer: ['No. safeos.sh runs no server of ours. If you run the optional SafeOS server yourself, it stores what it receives on that server.'],
      },
      {
        question: 'How many alerts does the browser hold?',
        answer: ['Up to ', N.maxPeoplePictures, ' People alerts and, by default, ', N.maxWildlife, ' Wildlife sightings. ', OFFLINE_AND_STORAGE, ' lists every store.'],
      },
      {
        question: 'Can a picture be kept longer?',
        answer: PICTURES_KEPT,
      },
    ],
    more: [
      OFFLINE_AND_STORAGE,
      { text: 'Privacy: what SafeOS keeps and what it sends', href: '/privacy/' },
      { text: 'How a PWA works offline, and what a browser may delete', href: '/blog/how-a-pwa-works-offline/' },
      FAQ,
    ],
  }),
];

/** The guide a slug names, or undefined. */
export function findGuide(slug: string): Guide | undefined {
  return GUIDES.find((each) => each.slug === slug);
}

/** A sentence's parts as plain text, for structured data or a test. */
export function plainGuideWords(words: Words): string {
  return words.map((part) => (typeof part === 'object' ? part.text : String(part))).join('');
}
