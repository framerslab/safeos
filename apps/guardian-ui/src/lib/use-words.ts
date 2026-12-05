/**
 * The words of each use's page and card
 *
 * Keyed by the slugs of the uses registry (lib/uses), which holds each use's
 * name, address and setup key; a sentence that names the setup key reads it
 * from there. Numbers come from the app's own constants, so a number that
 * moves in code moves on the page. A part of a sentence is a string, a
 * number (set in tabular figures) or a link.
 *
 * @module lib/use-words
 */

import { N, listOf } from '@/app/how-it-works/numbers';
import { CORD_SAFETY_URL, SAFE_SLEEP_URL } from '@/components/NotAMedicalDevice';
import { DEFAULT_DELETE_AFTER_DAYS } from './alert-pictures/rules';
import { KEEP_SWITCH } from './alert-pictures/words';
import { WAYS } from './app-routes';
import { GUIDE_PAGE } from './guide-paths';
import { USES, type Use, type UseSlug } from './uses';

export interface WordLink {
  text: string;
  href: string;
  /** A name kept as it is in a translated page. */
  name?: boolean;
}

export type Words = readonly (string | number | WordLink)[];

export interface UseStep {
  /** The step's bold first line. */
  head: Words;
  body: Words;
}

export interface UseQuestion {
  question: string;
  answer: Words;
}

export interface UsePageWords {
  /** The page title; " | SafeOS Guardian" follows it. */
  title: string;
  description: string;
  h1: string;
  /** What SafeOS does for this person, and where the alert sounds. */
  lead: Words;
  /** The use's main limit, under the lead at its size and before the recorded screen. */
  limit: Words;
  /** The not-medical line, with its NIH link, stands as the limit. */
  medical?: boolean;
  /** The steps' heading, in the words people search for this use. */
  stepsTitle: string;
  steps: UseStep[];
  /** The four lines on pointing a camera outside, under the steps. */
  outside: boolean;
  limits: Words[];
  questionsTitle: string;
  questions: UseQuestion[];
  more: WordLink[];
  /** The card's paragraphs on the home page and /uses/. */
  card: Words[];
  /** A capture of the app's page at work, for a use with no recorded run. */
  still?: UseStill;
  /** The picture a shared link to the page shows. */
  socialCard: UseSocialCard;
}

/**
 * A shared link's picture: a 1200 by 630 JPEG crop of the use's recorded run's
 * poster, or of its capture, with no words in the picture. The Pictures
 * workflow makes it (scripts/use-cards.mjs) and it is committed under
 * public/uses/.
 */
export interface UseSocialCard {
  src: string;
  alt: string;
}

/** A capture of the app's own page, made in CI and committed under public/uses/. */
export interface UseStill {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
}

/** The use a slug names in the registry. */
// Not named use: the React Hooks lint rule (eslint-plugin-react-hooks 5, in
// Next.js 15's ESLint config) reads a call to a function named use as React's use hook.
const registered = (slug: UseSlug): Use => {
  const found = USES.find((each) => each.slug === slug);
  if (!found) throw new Error(`No use ${slug} in the registry`);
  return found;
};

const PAWBOOST: WordLink = { text: 'PawBoost', href: 'https://www.pawboost.com/', name: true };
const PETCO_LOVE_LOST: WordLink = { text: 'Petco Love Lost', href: 'https://lost.petcolove.org/', name: true };
const NIH: WordLink = { text: 'Safe-sleep guidance from the NIH', href: SAFE_SLEEP_URL };
// The article's own post address, which opens "Security Cameras: one of the best
// tools for finding escaped indoor cats" (read 30 Nov 2026).
const LOST_PET_RESEARCH = 'https://lostpetresearch.com/?p=8649';
const FAQ: WordLink = { text: 'All questions and answers', href: '/faq/' };
const MOTION_AND_SOUND: WordLink = { text: 'How the motion and sound checks work', href: '/how-it-works/#motion-and-sound' };
const LOW_COST_PHONE: WordLink = { text: 'What an old or low-cost phone needs to run SafeOS', href: GUIDE_PAGE.lowCostPhone };

/** Where a watch runs, said once on each page that needs it. */
const OPEN_IN_FRONT = 'It watches only while the page is open in front and the screen is on.';
const ASK_ADULTS = 'Laws on recording sound differ by place.';
/**
 * How long an alert's picture stays: the app deletes it after this many days
 * unless the person chooses another time, and keeps none with Keep alert
 * pictures off (on at first: stores/alert-pictures-store.ts).
 */
const PICTURE_KEPT: Words = [' kept for ', DEFAULT_DELETE_AFTER_DAYS, ' days unless you choose another time in Settings or turn ', KEEP_SWITCH, ' off'];
const OFFLINE_ANSWER: Words = ['Yes, once safeos.sh has been opened online on that device. Motion and sound alerts then run in its browser with no connection.'];

/** The picture of a shared link to a page whose run is Watching: its poster's camera picture. */
const WATCHING_CARD_ALT = 'The kitten clip in SafeOS’s camera picture: a pale kitten sitting on a grey carpet.';
const card = (slug: UseSlug, alt: string): UseSocialCard => ({ src: `/uses/${slug}-card.jpg`, alt });
const FREE_ANSWER = 'Yes. safeos.sh needs no account and has no paid plan, and its code is MIT-licensed.';

/**
 * The feeding station page's two lines about the usual visitors at a bowl the
 * model has no name for. Each names them only to say the model cannot (the
 * test of the public pages lets these two lines, and no other, name them).
 */
export const NO_NAME_AT_THE_BOWL = 'A raccoon, an opossum or a skunk has no name in the model.';
export const NO_NAME_QUESTION = 'Will it name a raccoon or an opossum that eats the food?';

/** The four lines on pointing a camera outside: the lost pet, feeding station and wildlife pages carry them under the steps. */
export const OUTSIDE_TITLE = 'Pointing it outside';
export const OUTSIDE_LINES: readonly string[] = [
  'Aim at your own property and the street in front of it, never into another home’s windows or doors, a neighbour’s yard, patio or pool, or anywhere people undress or expect privacy.',
  'Don’t zoom in or mount the camera high to see over a fence or hedge.',
  'Turn sound off for a camera that faces outside.',
  'In the EU and the UK, a camera that sees beyond your own property brings data-protection duties, such as a sign and limits on what you record and keep. Check the rules where you live.',
];

/** The closing band of every use page, as the home page's. */
export const CLOSING_TITLE = 'Start with the device you have';
export const CLOSING_LINE: Words = ['No account and no paid plan. The browser asks for the camera and the microphone before the first watch.'];

/** The /uses/ page's own words. */
export const USES_PAGE = {
  title: 'Uses for an old phone, tablet or laptop',
  description:
    'Free alerts from an old phone, tablet or laptop: for a baby’s nap, a pet while you are out, an elderly parent, a lost pet, strays at a bowl or wildlife.',
  h1: 'Uses for an old phone, tablet or laptop with SafeOS',
  lead: 'SafeOS turns an old phone, tablet or laptop into a camera that sounds an alert in its browser, free: on motion and sound, on a possible sighting of your lost pet, or when it names one of ten kinds of animal. Each use below has its own page: what it does for that use, how to set it up and what it cannot do.',
  /** The picture of a shared link to /uses/: the three use pages' camera pictures side by side, with no words in it. */
  socialCard: {
    src: '/uses/uses-card.jpg',
    alt: 'The kitten clip three times, side by side: in SafeOS’s camera picture, in Lost and Found’s with a box around a possible sighting, and on the Animals page.',
  } satisfies UseSocialCard,
};

function pageWords(slug: UseSlug): UsePageWords {
  const { setupLabel, way } = registered(slug);
  const wayName = WAYS.find(({ id }) => id === way)?.name ?? 'Motion and sound';
  // The use's call opens the dashboard with its way; its Start watching asks
  // for the camera and the microphone there.
  const openAndPress: Words = ['Open safeos.sh and press ', setupLabel, '.'];
  const dashboardOpens: Words = ['The dashboard opens, set to ', wayName, '.'];
  const pressStart: Words = ['Press Start watching and allow the camera and microphone.'];

  switch (slug) {
    case 'baby-nap':
      return {
        title: 'Use an old phone as a baby monitor for naps',
        description:
          'Use an old phone or laptop as a baby monitor for naps: it sounds an alert in the room when something moves or a sound stays loud. Not a medical device.',
        h1: 'Use an old phone or laptop as a baby monitor for naps',
        lead: [
          'To use an old phone, tablet or laptop as a baby monitor for a nap, open SafeOS on it: the device sounds an alert when something moves in its picture or a sound, such as crying, stays loud. It suits a short nap while you stay within earshot.',
        ],
        limit: ['SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS.'],
        medical: true,
        stepsTitle: 'How to set up an old phone as a baby monitor for naps',
        steps: [
          { head: ['Plug in the device that will watch.'], body: ['An old phone, tablet or laptop works. Set its screen to stay on.'] },
          { head: openAndPress, body: dashboardOpens },
          { head: pressStart, body: ['Under the key, the dashboard shows the safe-sleep and cord guidance. SafeOS saves A baby as what it watches, then opens the watch.'] },
          {
            head: ['Place it ', { text: '3 feet (1 metre) or more', href: CORD_SAFETY_URL }, ' from the crib.'],
            body: ['Keep the device and its cord out of reach, with the whole sleep space in view.'],
          },
          {
            head: ['Start the nap from Nap Mode.'],
            body: ['On the watch, press Nap Mode, set the nap’s length, run its camera, motion and sound checks, then press Start Nap Mode. Keep the page open in front.'],
          },
        ],
        outside: false,
        limits: [
          ['The alert sounds only on the device that watches. It sends no email or text and calls no one.'],
          ['A fan, a curtain, changing light or a pet can set it off.'],
          ['In a dark room the camera sees little. Sound alerts work in the dark.'],
          [OPEN_IN_FRONT],
        ],
        questionsTitle: 'Questions about naps',
        questions: [
          {
            question: 'Where does the alert go?',
            answer: ['To the device that watches: an alert sound, a notification if the browser allows it, and a History entry with a picture of the moment,', ...PICTURE_KEPT, '.'],
          },
          {
            question: 'Can I use two phones, one by the baby and one with me?',
            answer: ['Not on safeos.sh. The alert stays on the device in the room, so stay close enough to hear it.'],
          },
          { question: 'Does it work without Wi-Fi?', answer: OFFLINE_ANSWER },
          {
            question: 'Will the alert wake my baby?',
            answer: ['It can, since it plays in the room. Before the nap starts, Nap Mode plays the alert at the volume it will use.'],
          },
          {
            question: 'Does it monitor breathing?',
            answer: [
              'No. SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS. Read the ',
              { text: 'NIH’s safe-sleep guidance', href: SAFE_SLEEP_URL },
              ' before the first nap.',
            ],
          },
          { question: 'Is it free?', answer: [FREE_ANSWER] },
        ],
        more: [
          MOTION_AND_SOUND,
          NIH,
          { text: 'Nap Mode: motion and sound alerts for a baby’s nap', href: GUIDE_PAGE.napMode },
          LOW_COST_PHONE,
          { text: 'An old phone as a camera for an elderly parent', href: registered('elderly-parent').path },
          FAQ,
        ],
        card: [['Motion and loud-sound alerts for a short nap while you are close by. It reacts to movement and noise in the room.']],
        socialCard: card('baby-nap', WATCHING_CARD_ALT),
      };

    case 'pet-out':
      return {
        title: 'Old phone as a pet camera while you are out',
        description:
          `Use an old phone, tablet or laptop as a pet camera while you are out: History keeps each alert with its time, and its picture for ${DEFAULT_DELETE_AFTER_DAYS} days.`,
        h1: 'Leave an old phone watching your pet while you are out',
        lead: [
          'SafeOS turns an old phone, tablet or laptop into a pet camera that keeps each alert in History for when you get back, with its time and a picture', ...PICTURE_KEPT, '.',
        ],
        limit: ['The alerts stay on that device. It is for a short time out, never for leaving a pet alone for long.'],
        stepsTitle: 'How to set up an old phone as a pet camera',
        steps: [
          {
            head: ['Plug in the device you will leave at home.'],
            body: ['Set its screen to stay on, out of direct sun, with the cable out of your pet’s reach.'],
          },
          { head: openAndPress, body: dashboardOpens },
          { head: ['Point it where your pet spends its time.'], body: ['Bowls and bed in view work well.'] },
          { head: pressStart, body: ['SafeOS saves A pet as what it watches and opens the watch. Leave the page open in front.'] },
          { head: ['Open History on that device when you are back.'], body: ['Each alert is listed with its time.'] },
        ],
        outside: false,
        limits: [
          ['History lists a loud sound, whatever made it.'],
          ['Each move your pet makes can raise an alert.'],
          ['It can play a sound you recorded, and has no two-way talk.'],
          [OPEN_IN_FRONT],
          ['Ask before you watch or listen to another adult, such as a dog walker. ', ASK_ADULTS],
        ],
        questionsTitle: 'Questions about your pet',
        questions: [
          {
            question: 'Can I watch my pet live from work?',
            answer: ['No. The alerts stay on the device at home, and History shows each one when you are back, with its time and its picture,', ...PICTURE_KEPT, '.'],
          },
          {
            question: 'Will I know if my dog barked while I was out?',
            answer: ['History lists each time a sound stayed loud, with its time and a picture', ...PICTURE_KEPT, '. It measures how loud the sound was, whatever made it.'],
          },
          {
            question: 'Can it play my voice?',
            answer: ['Yes. Add a sound you recorded in Settings, Sounds, and choose when it plays.'],
          },
          { question: 'How long can I leave my pet with it?', answer: ['Use it for short absences, never to leave a pet alone for long.'] },
          {
            question: 'Will an old phone overheat?',
            answer: ['SafeOS does not measure the device’s heat. Keep it plugged in, out of direct sun and out of your pet’s reach, with the cable hidden.'],
          },
          { question: 'Is it free?', answer: [FREE_ANSWER] },
        ],
        more: [
          MOTION_AND_SOUND,
          { text: 'Webcam motion detection in JavaScript, plus sound levels', href: '/blog/webcam-motion-detection-javascript/' },
          { text: 'Pet camera alerts: the sound line, your own sound and History', href: GUIDE_PAGE.petAlerts },
          LOW_COST_PHONE,
          { text: 'An old phone to watch the door for a lost cat or dog', href: registered('lost-pet').path },
          FAQ,
        ],
        card: [
          ['Leave an old phone watching for a short while. It can play a sound you recorded when it sees motion, and History lists each alert for when you are back.'],
        ],
        socialCard: card('pet-out', WATCHING_CARD_ALT),
      };

    case 'elderly-parent':
      return {
        title: 'Old phone as a camera for an elderly parent',
        description:
          'Set up an old phone, tablet or laptop with an elderly parent: SafeOS sounds an alert in the room on movement, a loud sound or a set time with no movement.',
        h1: 'Use an old phone as a camera for an elderly parent',
        lead: [
          'SafeOS turns an old phone, tablet or laptop into a camera for an elderly parent who agrees to it: set it up together in a room you both choose, and it sounds an alert on that device on movement, a loud sound or a time with no movement that you set.',
        ],
        limit: ['SafeOS cannot tell why nothing has moved or whether someone needs help. The alert sounds in that room, so it suits someone in the same home.'],
        stepsTitle: 'How to set up an old phone as a camera for an elderly parent',
        steps: [
          {
            head: ['Talk it over and agree on a room.'],
            body: ['Show them what the camera sees. A shared room such as the kitchen suits it; a bathroom or bedroom only with their say.'],
          },
          { head: ['Plug in a spare phone, tablet or laptop there.'], body: ['Set its screen to stay on.'] },
          {
            head: openAndPress,
            body: ['On the dashboard, read the line under the key on asking another adult, then press Start watching and allow the camera and microphone. SafeOS saves An elderly relative as what it watches.'],
          },
          {
            head: ['Turn on the stillness alert if you want one.'],
            body: ['In Settings, Detection, turn on Enable Inactivity Alerts and set Alert After from ', N.stillnessMin, ' to ', N.stillnessMax, ' minutes.'],
          },
          {
            head: ['Keep the device where you can hear it.'],
            body: ['Each alert also goes into History with its time. Settings, Sounds sets the alert’s volume and takes a sound of your own.'],
          },
        ],
        outside: false,
        limits: [
          ['It calls no one and sends no email or text.'],
          ['A nap or a long film looks like stillness, so pick minutes that fit their day.'],
          ['Ask before you watch or listen to another adult. ', ASK_ADULTS],
          [
            'In a care home, ask the home first: ',
            { text: 'Illinois, for one,', href: 'https://www.ilga.gov/documents/legislation/ilcs/documents/021000320K10.htm' },
            ' sets rules for cameras in a resident’s room.',
          ],
          [OPEN_IN_FRONT],
        ],
        questionsTitle: 'Questions about an elderly parent',
        questions: [
          {
            question: 'Do they have to agree?',
            answer: ['Yes. Set the device up together, show them what the camera sees, and let them choose the room and when it is off.'],
          },
          {
            question: 'Will it tell me if they fall?',
            answer: ['No. It alerts on movement, a loud sound or a set time with no movement. It cannot tell why nothing has moved or whether someone needs help.'],
          },
          {
            question: 'Can I get the alert on my phone when I am out?',
            answer: ['No. On safeos.sh the alert sounds on the device in the room, so it suits someone in the same home.'],
          },
          {
            question: 'Can it alert when nothing has moved?',
            answer: [
              'Yes. The stillness alert is off until you turn it on. It then sounds after ', N.stillnessMin, ' to ', N.stillnessMax,
              ' minutes with no movement, checks every ', N.stillnessCheckS, ' seconds and keeps no picture.',
            ],
          },
          { question: 'Does it work without Wi-Fi?', answer: OFFLINE_ANSWER },
          { question: 'Is it free?', answer: ['Yes. safeos.sh needs no account and asks for no bank details, and its code is MIT-licensed.'] },
        ],
        more: [
          MOTION_AND_SOUND,
          { text: 'What works offline, and where things are kept', href: '/how-it-works/#offline-and-storage' },
          { text: 'Fewer false alerts: sensitivity, zones and alert sounds', href: GUIDE_PAGE.fewerFalseAlerts },
          { text: 'Several old or low-cost phones as cameras at once', href: GUIDE_PAGE.severalPhones },
          { text: 'An old phone as a baby monitor for naps', href: registered('baby-nap').path },
          FAQ,
        ],
        card: [
          [
            'Set the device up together, with their agreement. It alerts in the room on motion, a loud sound or a set time of stillness. It cannot tell why nothing has moved or whether someone needs help, and it calls no one.',
          ],
        ],
        socialCard: card('elderly-parent', WATCHING_CARD_ALT),
      };

    case 'lost-pet':
      return {
        title: 'Lost cat or dog: an old phone to watch the door',
        description:
          'Point an old phone, tablet or laptop at the door your lost cat or dog left by. SafeOS shows a possible sighting beside your pet’s photo for you to check.',
        h1: 'Watch the door for your lost cat or dog with an old phone',
        lead: [
          'To watch for a lost cat or dog coming home, point an old phone, tablet or laptop at the door your pet left by. SafeOS compares what it sees with the colours and shape in your pet’s photos and shows a possible sighting beside your photo to check.',
        ],
        limit: ['It cannot tell your pet from a look-alike, so post an alert on ', PAWBOOST, ' or ', PETCO_LOVE_LOST, ' too.'],
        stepsTitle: 'How to set up an old phone to watch the door for a lost pet',
        steps: [
          {
            head: ['Plug in a spare phone, tablet or laptop where it can see the door.'],
            body: ['Point it at the door your pet left by, or the step it would come back to, from above if you can.'],
          },
          { head: openAndPress, body: [...dashboardOpens, ' Press Start watching and allow the camera and microphone. With no pet saved, it opens the Lost and Found page.'] },
          {
            head: ['Add ', numberWord(N.petPhotosMin), ' to ', numberWord(N.petPhotosMax), ' photos of your pet.'],
            body: ['Crop each photo close to your pet: the background counts too.'],
          },
          { head: ['Press Start Monitoring.'], body: ['Keep the page open in front and the device plugged in.'] },
          {
            head: ['Check each possible sighting against your photo.'],
            body: ['Go out calmly: ', { text: 'a rush can scare a lost cat away', href: LOST_PET_RESEARCH }, '.'],
          },
        ],
        outside: true,
        limits: [
          ['It cannot tell your pet from another animal, or from a cushion or a bag in similar colours.'],
          ['It sees only where there is light enough for the camera.'],
          ['The sighting shows on the device that watches. It sends no email or text.'],
          ['Lost and Found is for pets only.'],
        ],
        questionsTitle: 'Questions about a lost pet',
        questions: [
          {
            question: 'Will it tell me it is my pet?',
            answer: ['No. It shows a possible sighting, the camera’s picture beside your photo, for you to check. Another animal or anything in your pet’s colours can raise one.'],
          },
          {
            question: 'Does it work at night?',
            answer: [
              'Only where there is light enough for the camera to see. ',
              { text: 'Lost cats often come home in the middle of the night', href: LOST_PET_RESEARCH },
              ', so use a camera that sees in the dark too if you have one.',
            ],
          },
          {
            question: 'Where do I see a sighting?',
            answer: ['On the device that watches, with its picture. Check it when you wake and when you come in.'],
          },
          {
            question: 'How long should it watch?',
            answer: [
              'As long as the page stays open in front and the device has power. ',
              { text: 'Lost Pet Research advises keeping cameras up for at least two months', href: LOST_PET_RESEARCH },
              '.',
            ],
          },
          {
            question: 'Can a neighbour help?',
            answer: ['Yes. A friend or neighbour can run SafeOS on their own device with your pet’s photos. Their sightings stay on their device.'],
          },
          { question: 'Is it free?', answer: ['Yes. safeos.sh needs no account and has no paid plan.'] },
        ],
        more: [
          { text: 'How Lost and Found compares a pet’s photos', href: '/how-it-works/#lost-and-found' },
          { text: 'Security cameras for finding a lost indoor cat, from Lost Pet Research', href: LOST_PET_RESEARCH },
          { text: 'Image similarity by colour histogram, k-means and edges', href: '/blog/image-similarity-by-colour-and-edges/' },
          { text: 'Lost and Found with no AI model: colours and outline, on any device', href: GUIDE_PAGE.lostAndFoundNoModel },
          { text: 'Add your pet’s photos and set the Alert line', href: GUIDE_PAGE.lostAndFoundPhotos },
          { text: 'Several old or low-cost phones as cameras at once', href: GUIDE_PAGE.severalPhones },
          { text: 'An old phone as a pet camera while you are out', href: registered('pet-out').path },
          FAQ,
        ],
        card: [
          [
            'Point a camera at the yard or the porch. SafeOS compares what it sees with the colours and shape in your pet’s photos and alerts on a possible sighting. It cannot tell your pet from a look-alike, so post an alert on ',
            PAWBOOST,
            ' or ',
            PETCO_LOVE_LOST,
            ' too.',
          ],
        ],
        socialCard: card('lost-pet', 'The kitten clip in Lost and Found’s camera picture, with a box around a possible sighting.'),
      };

    case 'feeding-station':
      return {
        title: 'Feeding station camera for stray cats',
        description: `An old phone at a feeding station for stray cats names each cat or dog that comes, among ${N.animals} kinds of animal, and keeps one entry a visit with its time.`,
        h1: 'Use an old phone as a feeding station camera for stray cats',
        lead: [
          'To watch a feeding station for stray cats, prop an old phone, tablet or laptop where it sees the bowl and keep it plugged in. SafeOS names each cat or dog that comes, among the ',
          N.animals,
          ' kinds of animal it knows, and keeps one entry a visit in your browser: the time it came, how long it stayed and its picture, unless you turn that off.',
        ],
        limit: ['It says cat, never which cat: tell your cats apart by the pictures. ', NO_NAME_AT_THE_BOWL],
        stepsTitle: 'How to set up an old phone at a feeding station',
        steps: [
          {
            head: ['Choose a spot that sees the bowl.'],
            body: ['On your own porch or yard, close enough that a cat fills part of the picture, with light at feeding time.'],
          },
          {
            head: ['Plug in the device and open safeos.sh.'],
            body: ['Press ', setupLabel, '. The dashboard opens, set to ', wayName, '.'],
          },
          { head: pressStart, body: ['SafeOS saves An empty place as what it watches, then opens ', wayName, '.'] },
          { head: ['Press Download detection model.'], body: ['It downloads ', N.modelMb, ' MB from Google’s storage once, then runs with no connection.'] },
          {
            head: ['Press Start Monitoring.'],
            body: ['Each visit is kept in this browser with its time and how long it stayed, up to ', N.maxWildlife, ' by default, and its picture while Keep alert pictures is on.'],
          },
        ],
        outside: true,
        limits: [
          ['It knows ', N.animals, ' kinds of animal: ', listOf(N.animalNames), '.'],
          ['It says cat, never which cat.'],
          ['It sees only where there is light enough for the camera.'],
          ['The alert sounds on the device that watches. It sends no email or text.'],
        ],
        questionsTitle: 'Questions about a feeding station',
        questions: [
          {
            question: 'Will it tell me which cat came?',
            answer: ['No. It says cat. Each visit keeps its picture while Keep alert pictures is on, so you can tell your cats apart yourself.'],
          },
          {
            question: NO_NAME_QUESTION,
            answer: ['No. The model has no name for them. Another animal may be marked as a cat or a dog, or not at all.'],
          },
          { question: 'Does it work at night?', answer: ['Only where there is light enough for the camera. A porch light over the bowl helps.'] },
          {
            question: 'Can I check it from my own phone somewhere else?',
            answer: ['No. On safeos.sh the alert sounds on the device that watches, and it sends no email or text.'],
          },
          {
            question: 'What does it keep?',
            answer: ['Each visit with its time and how long it stayed, up to ', N.maxWildlife, ' by default, in this browser, and its picture while Keep alert pictures is on.'],
          },
          { question: 'Is it free?', answer: [FREE_ANSWER] },
        ],
        still: {
          src: '/uses/wildlife-sighting.jpg',
          width: 798,
          height: 388,
          alt: 'The Animals page’s camera picture of the kitten clip: a pale kitten sitting on a grey carpet.',
          caption: 'The kitten clip in the Animals page’s camera picture, while it watches.',
        },
        socialCard: card('feeding-station', 'The Animals page’s camera picture of the kitten clip: a pale kitten sitting on a grey carpet.'),
        more: [
          { text: 'The object-detection model in your browser', href: '/how-it-works/#models' },
          { text: 'An old phone to watch the door for a lost cat or dog', href: registered('lost-pet').path },
          { text: 'An old phone as a backyard wildlife camera', href: registered('wildlife').path },
          FAQ,
        ],
        card: [
          [
            'Point a phone at the bowl. It names each cat or dog that comes to eat, among the ', N.animals,
            ' kinds of animal it knows, and keeps one entry a visit, with its picture unless you turn that off.',
          ],
        ],
      };

    default:
      return {
        title: 'Use an old phone as a backyard wildlife camera',
        description: `Use an old phone, tablet or laptop as a backyard wildlife camera: SafeOS names ${N.animals} kinds of animal, birds among them, and keeps one entry a visit.`,
        h1: 'Use an old phone as a backyard wildlife camera',
        lead: [
          'To use an old phone, tablet or laptop as a backyard wildlife camera, point it at a feeder or a path. SafeOS’s Animals page uses an object-detection model to name ', N.animals,
          ' kinds of animal, birds, cats and dogs among them, and keeps one entry a visit with its picture in your browser unless you turn that off.',
        ],
        limit: ['It names only those ', N.animals, '. Another animal may be marked as a cat or a dog, or not at all.'],
        stepsTitle: 'How to set up an old phone as a backyard wildlife camera',
        steps: [
          {
            head: ['Choose a spot the camera can see.'],
            body: ['A feeder, a path or a patch of the yard, close enough that an animal fills part of the picture, away from glare.'],
          },
          {
            head: ['Plug in the device and open safeos.sh.'],
            body: ['Press ', setupLabel, '. The dashboard opens, set to ', wayName, '.'],
          },
          { head: pressStart, body: ['SafeOS saves An empty place as what it watches, then opens ', wayName, '.'] },
          { head: ['Press Download detection model.'], body: ['It downloads ', N.modelMb, ' MB from Google’s storage, then runs with no connection.'] },
          {
            head: ['Press Start Monitoring.'],
            body: ['Each visit is kept in this browser with its time and how long it stayed, up to ', N.maxWildlife, ' by default, and its picture while Keep alert pictures is on.'],
          },
        ],
        outside: true,
        limits: [
          ['It knows ', N.animals, ' kinds of animal: ', listOf(N.animalNames), '.'],
          ['It says bird, never which bird.'],
          ['Something small or far away may not start it.'],
          ['It sees only where there is light enough for the camera.'],
        ],
        questionsTitle: 'Questions about wildlife',
        questions: [
          {
            question: 'Which animals does it name?',
            answer: [`${capitalised(numberWord(N.animals))}: `, listOf(N.animalNames), '. It has no class for any other animal.'],
          },
          {
            question: 'Will it tell me what is digging in my garden at night?',
            answer: [
              'Only if it is one of the ', numberWord(N.animals),
              ' and there is light enough for the camera. Any other animal has no name in the model and may be marked as a cat or a dog, or not at all.',
            ],
          },
          { question: 'Does it tell which bird it is?', answer: ['No. It says bird.'] },
          { question: 'What does it keep?', answer: ['Each visit with its time and how long it stayed, up to ', N.maxWildlife, ' by default, in this browser, and its picture while Keep alert pictures is on.'] },
          {
            question: 'What does it download?',
            answer: ['An ', N.modelMb, ' MB object-detection model from Google’s storage, once you press Download detection model. After that it runs with no connection.'],
          },
          { question: 'Is it free?', answer: [FREE_ANSWER] },
        ],
        still: {
          src: '/uses/wildlife-sighting.jpg',
          width: 798,
          height: 388,
          alt: 'The Animals page’s camera picture of the kitten clip: a pale kitten sitting on a grey carpet.',
          caption: 'The kitten clip in the Animals page’s camera picture, while it watches.',
        },
        socialCard: card('wildlife', 'The Animals page’s camera picture of the kitten clip: a pale kitten sitting on a grey carpet.'),
        more: [
          { text: 'The object-detection model in your browser', href: '/how-it-works/#models' },
          { text: 'Object detection in the browser: COCO-SSD on TensorFlow.js', href: '/blog/object-detection-in-the-browser/' },
          { text: 'An old phone at a feeding station for stray cats', href: registered('feeding-station').path },
          { text: 'Animals: which kinds of animal it names, by size', href: GUIDE_PAGE.wildlifeAlerts },
          LOW_COST_PHONE,
          { text: 'An old phone to watch the door for a lost cat or dog', href: registered('lost-pet').path },
          FAQ,
        ],
        card: [
          [
            'Point a phone at a feeder or the yard. The Animals page names birds, cats and dogs among ', N.animals,
            ' kinds of animal and keeps one entry a visit, with its picture unless you turn that off.',
          ],
        ],
      };
  }
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** A small count as a word ("ten"), a larger one as figures. */
function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

function capitalised(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Each use's page words, in the registry's order. */
export const USE_WORDS: Readonly<Record<UseSlug, UsePageWords>> = Object.fromEntries(
  USES.map(({ slug }) => [slug, pageWords(slug)])
) as Record<UseSlug, UsePageWords>;

/** A sentence's parts as plain text, for a title, a description or a test. */
export function plainWords(words: Words): string {
  return words.map((part) => (typeof part === 'object' ? part.text : String(part))).join('');
}
