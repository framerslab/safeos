/**
 * The FAQ's questions and answers
 *
 * One record a question: the question, and the answer as a list of parts, each
 * a run of words or a link into How it works or a post. The page shows the
 * answer from these parts, and the layout prints the FAQPage data from the
 * same parts, so the marked-up answer is the one a visitor reads. Every
 * number is read from the app's own constants (through How it works'
 * numbers) or from the facts file, never typed here.
 *
 * The file stays in the faq route folder, which the test of the public pages
 * reads.
 *
 * @module app/faq/questions
 */

import { CONTACT_EMAIL, CONTACT_PATH, CONTACT_PROMISE } from '@/lib/contact';
import { MODEL_SIZE_MB } from '@/lib/detection-model-facts';
import { GUIDES_PATH, GUIDE_PAGE } from '@/lib/guide-paths';
import { USES_PATH, USE_PAGE } from '@/lib/uses';
import { DEFAULT_PRESETS, SLEEP_PRESETS } from '@/stores/settings-store';
import { N, listOf } from '../how-it-works/numbers';

export interface FaqLink {
  href: string;
  text: string;
}

/** A run of words, or a link with its words. */
export type AnswerPart = string | FaqLink;

export interface FaqItem {
  question: string;
  answer: AnswerPart[];
}

export interface FaqGroup {
  name: string;
  icon: string;
  items: FaqItem[];
}

const ultimate = DEFAULT_PRESETS.ultimate;
const infant = SLEEP_PRESETS.infant_sleep;
const petSleep = SLEEP_PRESETS.pet_sleep;
const deepSleep = SLEEP_PRESETS.deep_sleep_minimal;
const mostSlowed = Math.max(...N.slowdowns);

/**
 * The one sentence that names animals the model cannot: the test of the public
 * pages lets it, and the feeding station page's two lines, name them.
 */
export const NO_OTHER_NAME = 'It has no name for any other animal, such as a raccoon, a fox or a squirrel.';

export const FAQ_GROUPS: FaqGroup[] = [
  {
    name: 'Getting started',
    icon: '01',
    items: [
      {
        question: 'What is SafeOS Guardian?',
        answer: [
          'SafeOS Guardian is free, open-source software that turns the camera and microphone of a phone, tablet or laptop into motion and sound alerts, and the browser on that device does the watching. People and Animals add an object-detection model that runs in the same browser, a server of your own is optional, and ',
          { href: '/how-it-works/', text: 'How SafeOS watches a room' },
          ' follows each part through its code. It adds an alert and does not replace a person nearby. Ask before you watch or listen to another adult.',
        ],
      },
      {
        question: 'Is SafeOS free?',
        answer: [
          'Yes. safeos.sh needs no account and has no paid plan, and the code is MIT-licensed, so anyone can run a copy of their own. Frame builds SafeOS, pays for its development and publishes ',
          { href: '/how-it-works/#built-and-tested', text: 'how it is built and tested' },
          '.',
        ],
      },
      {
        question: 'Why is SafeOS free?',
        answer: [
          'Because safeos.sh is a static site, built from its open-source code, and GitHub Pages hosts it at no charge, as it does for public repositories. The checks run in the browser of the device that holds the camera, and so does the deep-learning model People and Animals use, which the browser downloads from Google’s storage once you agree. ',
          { href: '/how-it-works/#offline-and-storage', text: 'The build and the service worker' },
          ' on How it works show the export and its deploy.',
        ],
      },
      {
        question: 'Can I use an old phone or laptop as a camera?',
        answer: [
          'Yes. Open safeos.sh in its browser, allow the camera when the browser asks, and leave the device plugged in with its screen set to stay on, since SafeOS keeps no screen awake. A browser gives a page its camera only on a secure address, such as https://safeos.sh, and only after you say yes. ',
          `On a phone the page asks for the back camera, at ${N.cameraWidth} by ${N.cameraHeight}, and `,
          { href: '/how-it-works/', text: 'How SafeOS watches a room' },
          ' shows what the device does next, and ',
          { href: USES_PATH, text: 'the uses for an old phone, tablet or laptop' },
          ' each have a page with their steps.',
        ],
      },
      {
        question: 'What is the cheapest device that runs SafeOS?',
        answer: [
          'An older or low-cost Android phone with a camera and a browser that gives a page its camera. Motion and sound alerts and Lost and Found run with no model, so the page is all it downloads; People and Animals add one model of ',
          `${MODEL_SIZE_MB} MB. No phone was tried in our tests, so try yours before you rely on it: `,
          { href: GUIDE_PAGE.lowCostPhone, text: 'what an old or low-cost phone needs to run SafeOS' },
          ' lists the least a device needs, its power and its placement.',
        ],
      },
      {
        question: 'Can I use several phones at once?',
        answer: [
          'Yes. Open safeos.sh on a phone in each place and start a watch on each: every phone runs its own watch, sounds its own alert and keeps its own History, and safeos.sh has no account to sign them in to. No channel sends every phone’s alerts to one place today. ',
          { href: GUIDE_PAGE.severalPhones, text: 'Use several old or low-cost phones as cameras at once' },
          ' gives the steps and says where each alert goes.',
        ],
      },
      {
        question: 'How do I set up my first watch?',
        answer: [
          'Open safeos.sh and press a call such as Watch for your lost pet or Start watching. It opens the dashboard with that way. On a new device, its Start watching asks for the camera and the microphone, saves setup with the answer that fits the way and starts it. Start setup takes two steps instead: turn on the camera, then say what the device is watching (a pet, a baby, an elderly relative, an empty place or a lost pet). Its last key opens the dashboard, whose Start watching starts the way you came for, or Lost and Found for a lost pet. Animals and People wait for the detection model: on a device that has not saved it, Start watching opens that page, where you press Download detection model first, then Start watching on People and Start Monitoring on Animals. With no pet saved, Start watching opens the Lost and Found page: add your pet’s photos and press Start Monitoring, then Start watching. You can change sensitivity in Settings at any time. The ',
          { href: '/how-it-works/', text: 'overview of How it works' },
          ' shows what each page does.',
        ],
      },
      {
        question: 'Which browsers does it work in?',
        answer: [
          'Any browser that gives a page its camera on a secure address; the app and the model open offline only where the browser lets a site keep its files. CI walks the app in Chromium, and in Firefox it runs one check of a notification on Settings, Notifications; no workflow runs Safari or a phone (',
          { href: '/blog/playwright-fake-camera-ci/', text: 'how the tests feed a fake camera' },
          '). The ',
          { href: '/blog/object-detection-in-the-browser/', text: 'detection model' },
          ' runs on WebGL where the browser allows and on the processor otherwise, and Safari, with its cross-site tracking prevention on, deletes what a site stores after seven days of browser use with no tap on the site.',
        ],
      },
    ],
  },
  {
    name: 'Alerts and what sets them off',
    icon: '02',
    items: [
      {
        question: 'How does motion detection work?',
        answer: [
          `The Motion and sound page compares each camera frame with the one ${N.motionMs} ms before it, reading one pixel in ${N.samplesShare} (one in ${N.downsample} along each axis), and a pixel counts as changed when its grey level moves by more than ${N.greyStep} of 255. An alert starts when the share of changed pixels stays over your line, not on one frame alone. `,
          `The line is 100 minus the motion sensitivity: ${N.defaultMotionLine} per cent under the default setting, ${N.defaultPresetName}. `,
          { href: '/blog/webcam-motion-detection-javascript/', text: 'Webcam motion detection in JavaScript' },
          ' walks through the code.',
        ],
      },
      {
        question: 'What is picture change, the setting for naps?',
        answer: [
          `Picture change is a second check on the same frames: it counts the pixels whose colour changed against the frame ${N.pictureBackMs} ms before. Under the default setting, ${N.defaultPresetName}, it alerts when ${N.pictureShare} per cent of the picture stays changed for a set window. `,
          `${ultimate.name} and the three sleep settings alert on a count of changed pixels instead: ${ultimate.absolutePixelThreshold} for ${ultimate.name}, ${infant.absolutePixelThreshold} for ${infant.name}, the one Nap Mode starts, ${petSleep.absolutePixelThreshold} for ${petSleep.name} and ${deepSleep.absolutePixelThreshold} for ${deepSleep.name}. `,
          { href: '/how-it-works/#motion-and-sound', text: 'How the motion and sound checks work' },
          ' draws both checks step by step. For a nap, read ',
          { href: USE_PAGE.babyNap, text: 'how to set up an old phone as a baby monitor for naps' },
          '.',
        ],
      },
      {
        question: 'Is the sound level in decibels?',
        answer: [
          `No. The page reads the microphone through the browser’s audio analyser ${N.readsPerSecond} times a second: ${N.bins} frequency bins, each a decibel value the browser clips to a range and scales to 0 to 255, and the level is the root mean square of those bytes. `,
          'So the number is the level the browser reads, and microphones differ: set the line by listening to the room. ',
          { href: '/blog/webcam-motion-detection-javascript/', text: 'The post on motion and sound levels' },
          ' shows the code.',
        ],
      },
      {
        question: 'How does SafeOS find people and animals?',
        answer: [
          'People and Animals run COCO-SSD, a pretrained object-detection model, with TensorFlow.js in this browser. ',
          `Each check draws the picture into a ${N.canvasWidth} by ${N.canvasHeight} canvas cut into ${N.gateColumns} by ${N.gateRows} cells, and the model runs only when one cell’s colours change by ${N.gateLine} or more on a scale of 0 to 100, so something small or far away may not start it. `,
          'While a People alert is on, it also runs every five seconds, whatever moved. People counts the shapes the model calls a person and alerts when there are more than you allow; it does not know who anyone is, and ',
          { href: '/blog/object-detection-in-the-browser/', text: 'object detection in the browser' },
          ' shows what the model returns.',
        ],
      },
      {
        question: 'Which animals does SafeOS name?',
        answer: [
          `The ${N.animals} animals the model knows: ${listOf(N.animalNames)}. COCO-SSD knows ${N.classes} classes of object, and the Animals page keeps these ${N.animals}. ${NO_OTHER_NAME} `,
          { href: '/how-it-works/#models', text: 'The model on How it works' },
          ' shows where the list comes from. To watch a feeder or a path, ',
          { href: USE_PAGE.wildlife, text: 'set up an old phone as a backyard wildlife camera' },
          '.',
        ],
      },
      {
        question: 'Can I watch a feeding station for strays?',
        answer: [
          `Yes, on your own porch or yard. The Animals page names cats and dogs among the ${N.animals} kinds it knows and keeps one entry a visit, with its time, how long it stayed and its picture while Keep alert pictures is on. Its alert sounds once a visit, on the device that watches. `,
          { href: USE_PAGE.feedingStation, text: 'Set up an old phone at a feeding station' },
          ' for the steps.',
        ],
      },
      {
        question: 'Can it tell which cat it is?',
        answer: [
          'No. It says cat, never which cat. While Keep alert pictures is on, each visit keeps its picture, so you can tell your cats apart yourself. ',
          { href: '/blog/object-detection-in-the-browser/', text: 'Object detection in the browser' },
          ' shows what the model returns for each box.',
        ],
      },
      {
        question: 'Does it work at night?',
        answer: [
          'It sees only what the camera’s picture shows. A porch light or a lit window helps, and most phone cameras see little in the dark. Nothing measures how the checks do in the dark. ',
          { href: '/how-it-works/#motion-and-sound', text: 'The limits of the motion and sound checks' },
          ' are listed with them.',
        ],
      },
      {
        question: 'Why did I get an alert when nothing was there?',
        answer: [
          'The checks compare pixels, so a change of light, the camera adjusting its exposure, or a screen, a curtain or a tree moving in a window counts as change. Lower the motion sensitivity, which raises the line, keep windows and moving things out of the picture, and on Settings, Detection Zones turn off Full Screen and turn on the zones you want, so the motion check counts only those parts. ',
          'On People and Animals the model can call something else a person or an animal, so look at the picture each alert keeps. ',
          { href: '/how-it-works/#motion-and-sound', text: 'The limits of the motion and sound checks' },
          ' are listed with them.',
        ],
      },
      {
        question: 'How accurate is it?',
        answer: [
          'Nothing measures how often People, Animals or Lost and Found is right or wrong, so no page here gives a figure for it. CI measures how long the checks take, in Chromium on a server computer with its processor slowed, and walks a recorded clip through the alerts; ',
          { href: '/how-it-works/#built-and-tested', text: 'how SafeOS is built and tested' },
          ' lists what those runs cover and what they do not.',
        ],
      },
      {
        question: 'Where do alerts go?',
        answer: [
          'On the device that watches: an alert sound, a notification if the browser allows it, a History entry and, unless you turn it off, a picture of the moment. The browser sends no email or text and calls no one. ',
          'A server you run has its own channels, email, SMS, Telegram and push, for the alerts its analysis raises, and Settings, Notifications can send a test email or text through it; ',
          { href: '/blog/self-hosted-camera-ai-ollama/', text: 'the post on the self-hosted server' },
          ' follows a frame to an alert.',
        ],
      },
    ],
  },
  {
    name: 'Lost and Found',
    icon: '03',
    items: [
      {
        question: 'How does Lost and Found compare my pet’s photos?',
        answer: [
          `Up to twice a second, the browser compares the colours of the whole camera picture with your pet’s photos. When they are far apart, it goes no further. When they are close, it compares each part of the picture that moved since the comparison before, or every part on the first picture after you start watching, with your pet’s photos: their colours, main colours, `,
          { href: '/blog/image-similarity-by-colour-and-edges/', text: `outline on an ${N.edgeGrid} by ${N.edgeGrid} grid and size` },
          '. When a part comes close enough, Lost and Found shows a possible sighting with that picture beside your photo, so you can check it yourself. By default it reads colours and outline with no model, so another animal, or a cushion or bag of similar colours, can raise one too. Crop each photo close to your pet: the background in a photo counts as well. At home, ',
          { href: USE_PAGE.lostPet, text: 'watch the door for a lost cat or dog' },
          ' with an old phone.',
        ],
      },
      {
        question: 'Can it tell my pet from another animal?',
        answer: [
          'No. Lost and Found compares colours and coarse shape, so another animal, or anything in colours like your pet’s, can raise a possible sighting: check the picture beside your photo each time. Post on a lost-pet site as well, as the home page says, and read ',
          { href: '/how-it-works/#lost-and-found', text: 'how Lost and Found compares a pet’s photos' },
          '.',
        ],
      },
      {
        question: 'Does Lost and Found need an AI model?',
        answer: [
          'No. It reads the colours and outline of the camera’s picture and of your pet’s photos and compares them with arithmetic in the browser, so it downloads nothing and runs on any device that runs the page. The model the Animals page runs is a separate way to watch, and optional. ',
          { href: GUIDE_PAGE.lostAndFoundNoModel, text: 'Lost and Found with no AI model' },
          ' shows how the comparison works and what it cannot do. You can turn on Compare only cats, Compare only dogs or Leave people out on the watch. The switch starts off. Turning it on uses the shared model.',
        ],
      },
    ],
  },
  {
    name: 'Privacy, storage and offline',
    icon: '04',
    items: [
      {
        question: 'Does any video or sound leave my device?',
        answer: [
          'With no server connected, no camera frame, sound or picture is sent anywhere: the checks run in this browser. Four connections do happen. GitHub, which hosts safeos.sh, logs your IP address; Google’s storage sees it when you agree to the detection model’s download; an online voice, only if you choose one for spoken alerts, receives the words it speaks; and a server you run receives the Motion and sound page’s frames while that page watches, once you save its address in the default Hybrid mode. ',
          'The section ',
          { href: '/how-it-works/#offline-and-storage', text: 'What works offline, and where things are kept' },
          ' gives each one with how to stop it.',
        ],
      },
      {
        question: 'Where are my alerts, pictures and pet photos kept, and for how long?',
        answer: [
          'In this browser: your settings and the Animals page’s visits, with their pictures, in its localStorage; alerts, alert pictures, Lost and Found’s sightings and People’s pictures in its IndexedDB; People’s alerts and your pet’s photos in both; the app’s files and the detection model in its Cache Storage. ',
          `Alert pictures are deleted after ${N.keepDays} days unless you choose ${listOf(N.keepChoices, 'or')} days or to keep them, and the browser holds up to ${N.maxPeoplePictures} People alerts and, by default, ${N.maxWildlife} visits on the Animals page. `,
          { href: '/blog/how-a-pwa-works-offline/', text: 'How a PWA works offline' },
          ' says what a browser may delete.',
        ],
      },
      {
        question: 'Can I export or delete my data?',
        answer: [
          'Yes. On History, under Download a copy, Download the file saves your settings, the alerts listed there and saved frames as one file. On Settings, Data on this device, Clear all data on this device empties the app’s databases, deletes its caches, the detection model among them, and removes its keys from this browser; records on a server you run stay on that server. ',
          { href: '/how-it-works/#offline-and-storage', text: 'The storage table on How it works' },
          ' lists every store the clear empties.',
        ],
      },
      {
        question: 'Why does the model download from Google?',
        answer: [
          'TensorFlow publishes the browser version of COCO-SSD on Google’s storage under the Apache License 2.0, and SafeOS loads it from there. ',
          `The ${MODEL_SIZE_MB} MB download starts only after you agree on People, Animals or Settings, Models, and Google’s storage sees your IP address when it happens. The browser keeps the files in its Cache Storage, so later watches load the model from this device: `,
          { href: '/blog/object-detection-in-the-browser/', text: 'object detection in the browser' },
          ' shows the download and the cache.',
        ],
      },
      {
        question: 'Does it work offline?',
        answer: [
          'Open safeos.sh once online, and a service worker stores the app’s pages and their scripts, the pages you have not opened among them. After that the pages, motion and sound alerts and Lost and Found open and run with no connection; People and Animals do once their model is saved. ',
          'Browsers may delete what a site keeps, and Safari does, with its cross-site tracking prevention on, after seven days of browser use with no tap on the site. Before each deploy, a check in Chromium goes offline and opens a page it never visited; it runs no watch, and no phone was tried (',
          { href: '/blog/how-a-pwa-works-offline/', text: 'how a PWA works offline' },
          ').',
        ],
      },
      {
        question: 'Does it keep watching with the screen off or in another tab?',
        answer: [
          'Keep the page open in front and the screen on: SafeOS keeps no screen awake, and a phone or a browser can sleep and drop the camera. Browsers may slow the timers of a tab you cannot see, and Firefox for Android sets an inactive tab’s timers to 15 minutes at the least and may unload the tab, so a watch in a hidden tab can check far less often or stop. ',
          'Notifications come from the open page, and the app sets up no push, so nothing alerts with the browser closed (',
          { href: '/how-it-works/#offline-and-storage', text: 'what the browser keeps and what it may stop' },
          ').',
        ],
      },
    ],
  },
  {
    name: 'The server and the code',
    icon: '05',
    items: [
      {
        question: 'Do I need a server, and what does one add?',
        answer: [
          `No. A server you run on your own machine with Docker describes camera frames with vision models through Ollama, Moondream first and llava:7b when Moondream reports a concern, keeps each frame ${N.serverBufferMinutes} minutes and sends its alerts by email, SMS, Telegram or push. `,
          'Once you save its address, the Motion and sound page sends it frames while a check is over its line, in a message the server refuses because it names no stream, so the models read none of the web app’s frames; ',
          { href: '/blog/self-hosted-camera-ai-ollama/', text: 'self-hosted camera AI with Ollama' },
          ' shows both sides. With cloud keys set, a frame Ollama cannot read goes to the first of OpenRouter, OpenAI and Anthropic the server has a key for, then the next if that one fails.',
        ],
      },
      {
        question: 'What models does SafeOS use?',
        answer: [
          `In the browser, People and Animals run COCO-SSD, a TensorFlow.js object-detection model of ${MODEL_SIZE_MB} MB. A server you run uses Moondream and llava:7b through Ollama. Motion and sound and the default Lost and Found watch use no model. They compare pixels and colours with arithmetic, as `,
          { href: '/how-it-works/#models', text: 'the models section of How it works' },
          ' shows.',
        ],
      },
      {
        question: 'Does the model run on the graphics chip or the processor?',
        answer: [
          'TensorFlow.js runs it with WebGL, on the graphics chip, where the browser allows it, and on the processor where it does not, with no message on the page. ',
          `The processor is much slower: on CI’s Measure run, on a server computer with no graphics card, one check took about ${N.laptopInferenceS} s at full speed and ${N.phoneSlowestInferenceS} s with the processor slowed ${mostSlowed} times. No phone was measured; `,
          { href: '/blog/object-detection-in-the-browser/', text: 'object detection in the browser' },
          ' has the run.',
        ],
      },
      {
        question: 'How is SafeOS tested?',
        answer: [
          'Every pull request runs type checks, lint, tests and the site build. The pictures label adds browser walks and screenshots. The alert walk feeds Chromium’s fake camera and microphone a sample clip in the public domain (CC0 1.0). ',
          `Browser walks, captures and measurements also run weekly and by hand. Measure slows Chromium’s processor up to ${mostSlowed} times. Master deploys after a check opens an unvisited page offline. No test runs People’s watch with the real model at its real line, sends the web app’s frames to the real server, or uses Safari or a real phone, and nothing measures how often a check is right: `,
          { href: '/blog/playwright-fake-camera-ci/', text: 'the post on the fake camera in CI' },
          ' has the details.',
        ],
      },
      {
        question: 'Who builds SafeOS, and can I contribute?',
        answer: [
          'Frame (Framers Lab, Inc.) builds SafeOS and pays for its development. The code is MIT-licensed on ',
          { href: 'https://github.com/framerslab/safeos', text: 'GitHub' },
          ', where you can open an issue or a pull request, and docs/DEVELOPMENT.md there says how to run the app and its checks. You can also write to team@frame.dev, and ',
          { href: '/how-it-works/#built-and-tested', text: 'how SafeOS is built and tested' },
          ' links the code.',
        ],
      },
      {
        question: 'How do I get help or send feedback?',
        answer: [
          `Write to ${CONTACT_EMAIL} with a question about setup, feedback or a bug. ${CONTACT_PROMISE} `,
          { href: CONTACT_PATH, text: 'The contact page' },
          ' says what to put in a message, and ',
          { href: GUIDES_PATH, text: 'the guides' },
          ' each have a page with their steps.',
        ],
      },
      {
        question: 'Can I host my own copy?',
        answer: [
          'Yes. Fork the repository, and under Settings → Pages choose GitHub Actions as the source and add a custom domain, since the pages load from the root of their address. Set that address as NEXT_PUBLIC_SITE_URL in the deploy workflow, deploy-pages.yml, and as the address in check-published-home.mjs, then push to master. A repository named after your account, <owner>.github.io, needs no domain, and ',
          { href: 'https://github.com/framerslab/safeos#run-your-own-copy', text: 'Run your own copy' },
          ' in the README gives every step.',
        ],
      },
    ],
  },
];

/** The answer's words, with each link's words in place. */
export function answerText(item: FaqItem): string {
  return item.answer.map((part) => (typeof part === 'string' ? part : part.text)).join('');
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The answer as the FAQPage data carries it: plain words, each link an `<a>` with its full address. */
export function answerHtml(item: FaqItem, siteUrl: string): string {
  return item.answer
    .map((part) => {
      if (typeof part === 'string') return escapeHtml(part);
      const href = part.href.startsWith('/') ? `${siteUrl}${part.href}` : part.href;
      return `<a href="${escapeHtml(href)}">${escapeHtml(part.text)}</a>`;
    })
    .join('');
}

/** Every question, in the order the page shows them. */
export const FAQ_ITEMS: FaqItem[] = FAQ_GROUPS.flatMap((group) => group.items);
