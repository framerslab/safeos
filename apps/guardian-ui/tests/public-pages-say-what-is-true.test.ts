/**
 * The public pages say what the software does
 *
 * Reads the source of every page a visitor can open before using the app (the
 * home page, About, Contact, FAQ, Help and its guides, the guides' index and
 * each guide's page with the registry that holds their words, the old
 * Tutorials and Tutorial addresses, the blog,
 * the old support address, Privacy, Terms, Security, Lost & Found and its
 * match gallery, Setup, the dashboard, Nap Mode and Settings, Sounds, where
 * the pet and elderly use pages send readers), every component those
 * pages and the root layout render (listed below with the page that renders
 * it; every file of the folders of the components built in the readable
 * look: the home page's, the visitor header's and footer's, and the app
 * header's and phone bar's), the root layout's
 * metadata, the helper that owns every page's title and cards, the sitemap,
 * the web app manifest, the social card, the README's diagram, the README's
 * product sections (its models, notification channels and privacy among
 * them), the security policy every page's footer links, the quick start
 * guide in docs/, and the changelog's Unreleased section. Code comments are
 * left out: the check is on what a visitor reads. It fails on any phrase from
 * two lists:
 *
 * - money words: SafeOS asks for no money and is not a charity, so no page
 *   says nonprofit, charity, donate, donation, tax-exempt, tax-deductible or
 *   501(c)(3), not even in the negative, and no page asks for a sponsorship
 *   or links the old /donate address (the changelog may name it once);
 * - claims the code does not back: each entry names what the code does
 *   instead, so a failure says why the phrase is untrue.
 *
 * The sample clip's record and its caption and description files say what is
 * in the clip (a kitten grooms itself and a dog barks), so they are read with
 * the money words and the health entries only: a caption that says a dog
 * barks is no claim that SafeOS recognises a bark, and no page says it does.
 *
 * Lost and Found's screens are read for score words too: the comparison is
 * of colours and coarse shape, so a sighting is a question the person
 * checks, never a match, a confidence or a quality.
 *
 * It also checks that every page naming babies carries the not-a-medical-
 * device sentence (the home page is read with the components it renders),
 * that each file describing the motion gate names the five-second check
 * during a Security alert, that the README names the cloud models the server
 * selects and claims no sound detection in its folder map for an analyser the
 * server never calls, that every public page has its own title, description, canonical
 * address and social card, that every internal link and every link into
 * the repository on GitHub has a destination, and that the blog's links to
 * lines of code are pinned to a commit and open the lines their words name.
 *
 * Two sentences are allowed to name breathing and SIDS: the statement that
 * SafeOS is not a medical device, and the newer wording setup shows while A
 * baby is chosen. Two shorter lines on the nap page are allowed too: the
 * question people type, "Does it monitor breathing?", whose answer is the
 * statement, and "Not a medical device." closing its search description,
 * which has no room for the whole statement. They are removed before the
 * check.
 *
 * The nap's words are read wider: every source file of the web app (its
 * pages, components, stores and library), with its code comments, is read for
 * three phrases that promise a parent more than a change in the picture, so
 * a preset's name, a setting's line or a comment a maintainer copies words
 * from cannot bring them back.
 */

import fs from 'fs';
import path from 'path';
import { FAQ_ITEMS, answerHtml, answerText } from '@/app/faq/questions';
import { MODEL_URL } from '@/lib/detection-model-facts';

const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..', '..');

function listFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, exts));
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

const app = (...parts: string[]) => path.join(APP_ROOT, ...parts);
const component = (...parts: string[]) => app('src', 'components', ...parts);

// Every file in these route folders is read, so a layout added beside a page
// (for its metadata) is read too.
const PUBLIC_ROUTES = [
  'how-it-works',
  'uses',
  'about',
  'faq',
  'help',
  'guides',
  'contact',
  'tutorials',
  'tutorial',
  'analytics',
  'profiles',
  'blog',
  'donate',
  'privacy',
  'terms',
  'security',
  'lost-found',
  'setup',
  'dashboard',
  'nap',
];
const PUBLIC_ROUTE_DIRS = PUBLIC_ROUTES.map((r) => app('src', 'app', r));

// Single files that must exist: a renamed file must be renamed here too.
// Each component is listed with the page that renders it.
const PUBLIC_FILES = [
  app('src', 'app', 'page.tsx'),
  app('src', 'app', 'layout.tsx'),
  app('src', 'app', 'sitemap.ts'),
  app('src', 'app', 'not-found.tsx'),
  component('home', 'HomeSections.tsx'), // home
  component('home', 'HomeRuns.tsx'), // home
  component('home', 'HomeDetection.tsx'), // home
  component('home', 'UseStartLink.tsx'), // home, the use pages
  app('src', 'lib', 'uses.ts'), // the footer, home, the use pages: each use's name and setup key
  app('src', 'lib', 'use-words.ts'), // home, the use pages: each use's words
  app('src', 'lib', 'guides.ts'), // /guides/ and each guide's page: every guide's words
  app('src', 'lib', 'guide-paths.ts'), // the header, the footer, Help, the FAQ, the use pages: each guide's address
  app('src', 'lib', 'guide-structured-data.ts'), // each guide's page: its structured data
  app('src', 'lib', 'contact.ts'), // the contact line, the contact page: the address and what happens to a message
  component('visitor', 'ContactLine.tsx'), // home, the guides, the FAQ, Help: the contact line
  component('home', 'HomeStart.tsx'), // home
  component('visitor', 'VisitorHeader.tsx'), // home and the other public pages
  component('visitor', 'VisitorFooter.tsx'), // home and the other public pages
  component('visitor', 'GitHubLink.tsx'), // visitor header and footer: the link to the code and its star count
  component('visitor', 'MakerMark.tsx'), // visitor footer, About, blog: the makers' marks
  app('src', 'lib', 'github-stars.ts'), // visitor header and footer: the star count's words
  component('visitor', 'LookSwitch.tsx'), // visitor header
  component('visitor', 'StartLink.tsx'), // visitor header and footer, home
  component('layout', 'SiteShell.tsx'), // root layout: every page
  app('src', 'lib', 'page-metadata.ts'), // every public page's title and cards
  app('src', 'app', 'settings', 'sounds', 'page.tsx'), // the pet and elderly use pages send readers to Settings, Sounds
  component('NotAMedicalDevice.tsx'), // home, FAQ, Help, Tutorials, blog post, Terms
  component('ModelDownloadProgress.tsx'), // Security
  component('CameraFeed.tsx'), // Security
  component('SecurityPanel.tsx'), // Security
  component('IntrusionGallery.tsx'), // Security
  component('LostFoundSetup.tsx'), // Lost & Found
  component('monitor', 'LostFoundComparison.tsx'),
  component('monitor', 'WatchFor.tsx'),
  component('SubjectPreview.tsx'), // Lost & Found
  component('MatchGallery.tsx'), // Lost & Found matches
  component('CameraPicker.tsx'), // Motion and sound
  component('DeviceConnections.tsx'), // Privacy
  component('Logo.tsx'), // header, not-found
  component('StatusBanner.tsx'), // root layout: every page
  component('KeyboardShortcutsModal.tsx'), // root layout: every page
  component('app', 'AppHeader.tsx'), // app pages
  component('app', 'PhoneBar.tsx'), // app pages but Setup
  app('public', 'manifest.json'),
  app('public', 'og-image.svg'),
  app('public', 'diagrams', 'how-it-works.svg'),
];

const README = path.join(REPO_ROOT, 'README.md');
const CHANGELOG = path.join(REPO_ROOT, 'CHANGELOG.md');
// The security policy: every page's footer links it.
const SECURITY = path.join(REPO_ROOT, 'SECURITY.md');
// The quick start guide, with its tips for each use and its privacy lines.
const QUICKSTART = path.join(REPO_ROOT, 'docs', 'QUICKSTART.md');
// The README's sections read with the pages: all of them before "Running from source".
const README_SECTIONS_READ = ['## How the deep learning runs in your browser', '## Models', '## Notification channels', '## Privacy guarantees'];

// Every file of the components built in the readable look is read, so one
// added there is read too.
const LOOK_COMPONENT_DIRS = [
  component('home'),
  component('visitor'),
  component('app'),
  component('settings'),
  component('dashboard'),
  component('watch'),
  // Setup's parts are built in the readable look.
  component('setup'),
  // The article frame the blog's posts and How it works render through.
  component('article'),
  // The use cards and the use pages' parts.
  component('uses'),
];

const SCANNED = Array.from(new Set([
  ...PUBLIC_FILES,
  ...PUBLIC_ROUTE_DIRS.flatMap((d) => listFiles(d, ['.tsx', '.ts'])),
  ...LOOK_COMPONENT_DIRS.flatMap((d) => listFiles(d, ['.tsx', '.ts'])),
]));

// The sample clip's record and its caption and description files, which say
// what is in the clip, and the record of the Lost and Found example's photos
// of the same kitten.
const CLIP_FILES = [
  app('public', 'home', 'sample-clip.json'),
  app('public', 'home', 'sample-clip.captions.vtt'),
  app('public', 'home', 'sample-clip.descriptions.vtt'),
  app('public', 'home', 'lost-found', 'photos.json'),
];

// The one statement that may name breathing and SIDS (the not-a-medical-device
// line); it is cut out before the phrases are matched.
const MEDICAL_SENTENCE = 'SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS.';
const BABY_STATEMENT = 'SafeOS is not a medical device. It does not watch breathing or any vital sign and cannot detect or prevent SIDS. Follow safe-sleep guidance.';
const ALLOWED_SENTENCES = [
  /SafeOS is not a medical device: it does not monitor breathing and cannot prevent SIDS\./g,
  /SafeOS is not a medical device\. It does not watch breathing or any vital sign and cannot detect or prevent SIDS\. Follow safe-sleep guidance\./g,
  /'Does it monitor breathing\?'/g,
  / Not a medical device\.'/g,
  // The three lines that name animals the model has no class for, each only to say it has none
  // (the FAQ's NO_OTHER_NAME and the feeding station page's NO_NAME_AT_THE_BOWL and NO_NAME_QUESTION).
  /It has no name for any other animal, such as a raccoon, a fox or a squirrel\./g,
  /A raccoon, an opossum or a skunk has no name in the model\./g,
  /Will it name a raccoon or an opossum that eats the food\?/g,
];

type Phrase = { pattern: RegExp; why: string };

const MONEY_WORDS: Phrase[] = [
  { pattern: /\bnon-?profit/i, why: 'SafeOS is not a nonprofit' },
  { pattern: /\bcharit(y|ies|able)\b/i, why: 'SafeOS is not a charity' },
  { pattern: /\bdonat(e|es|ed|ing|ions?|ors?)\b/i, why: 'safeos.sh asks for no donations' },
  { pattern: /\btax[- ]?(exempt|deductible)/i, why: 'no money word, not even in the negative' },
  { pattern: /501\s*\(\s*c\s*\)\s*\(\s*3\s*\)/i, why: 'no money word' },
  { pattern: /\bsponsor(s|ship|ships)?\b/i, why: 'safeos.sh asks for no sponsorship' },
  { pattern: /Support Us/, why: 'safeos.sh asks for no money' },
  { pattern: /\/donate\b/, why: 'the old support address is linked from nowhere' },
];

// Health: nothing measures breathing, illness, falls or confusion. These are
// also the claims the sample clip's own words are held to.
const HEALTH_CLAIMS: Phrase[] = [
  { pattern: /breath/i, why: 'nothing monitors breathing' },
  { pattern: /\billness|\bsick\b/i, why: 'nothing detects illness' },
  { pattern: /\b(falls|fallen|fall detection)\b(?!\s+back)/i, why: 'nothing detects falls' },
  { pattern: /\bconfusion\b/i, why: 'nothing detects confusion' },
  { pattern: /\bwellness\b/i, why: 'nothing checks anyone\'s wellbeing; the alerts are motion, sound and no movement' },
  { pattern: /health issue|vital signs?|\bapnea\b|heart rate|\bSIDS\b/i, why: 'SafeOS measures no health sign' },
  { pattern: /medical monitoring|medical[- ]device|\bclinical\b|critical[- ]care/i, why: 'SafeOS is not a medical device; only the one sentence says so' },
  { pattern: /"health"/, why: 'the web app is not a health app' },
];

const UNBACKED_CLAIMS: Phrase[] = [
  { pattern: /30 seconds (?:with none|below the alert line)/i, why: 'a Lost and Found run has a 60-second quiet window' },
  // Lost & Found: src/lib/visual-fingerprint.ts and src/lib/subject-matcher.ts
  { pattern: /cosine/i, why: 'the matcher scores colours and a weighted mix (compareFingerprints); no cosine similarity exists' },
  { pattern: /sobel/i, why: 'the edge grid is a difference between neighbouring pixels; there is no Sobel kernel' },
  {
    pattern: /missing (pet or )?persons?|(pets?|pet),? (or|and) (a )?(person|people)|pets, people|Pet\/Person/i,
    why: 'the matcher compares colours on your own camera; it does not find or identify a person',
  },
  {
    pattern: /Family member or friend|label="Person"/,
    why: 'the matcher is never offered for finding a person',
  },
  {
    pattern: /\ban(other)? animal (with|of) (your|the same|similar)/i,
    why: 'the matcher compares image regions (subject-matcher.ts); it never establishes that a region is an animal',
  },
  {
    pattern: /AI[- ]Enhanced|Higher accuracy, needs internet/i,
    why: 'the hybrid setting only slows the same local matcher from 500 to 900 ms (monitor/page.tsx)',
  },
  {
    pattern: /900 ms in the others/i,
    why: 'Lost and Found has two processing modes, local and hybrid (lost-found-store.ts), and every 900 ms is not twice a second (monitor/page.tsx)',
  },
  {
    pattern: /local\/offline AI|browser-based vision AI/i,
    why: 'the monitor runs no model; COCO-SSD runs on Security and Wildlife only',
  },
  // Storage and privacy: src/lib/pixel-detection.ts keeps three frames; the
  // ten-minute buffer, human review and the rate limiter exist only in the
  // optional server; src/lib/sync-service.ts does not encrypt.
  { pattern: /5\s*(–|-|&ndash;)\s*10[\s-]*min/i, why: 'the browser keeps three frames, not a 5 to 10 minute buffer' },
  { pattern: /\bblurr?ed\b|\banonymi[sz]/i, why: 'nothing blurs or anonymizes an image (human-review anonymizer returns undefined)' },
  { pattern: /\bencrypt/i, why: 'the sync service sends queued actions with no encryption step' },
  {
    pattern: /thresholds? per[- ]scenario|per[- ]scenario (confidence )?thresholds?/i,
    why: 'the detection threshold is a Security and Wildlife setting only',
  },
  {
    pattern: /misuse patterns|monitor(s|ing)? for misuse|track(s|ing)?\s+(potential\s+)?abuse|abuse prevention/i,
    why: 'safeos.sh has no server and no telemetry, so nothing watches for misuse',
  },
  { pattern: /rate[- ]limitation/i, why: 'safeos.sh has no server, so it rate-limits nothing' },
  { pattern: /systems operational/i, why: 'a fixed string with no status check behind it' },
  {
    pattern: /(data|video|audio|frames?|streams?|feed)\b[^.]{0,30}never leaves?|never leaves? your (device|browser)|always stays? local/i,
    why: 'the model download reaches Google and a connected server receives frames',
  },
  {
    pattern: /no data is sent to external servers|nothing is sent to external servers|all (ml inference|processing) (runs|happens) locally/i,
    why: 'the model download reaches Google and a connected server receives frames',
  },
  {
    pattern: /nothing leaves|processing happens either in your browser/i,
    why: 'a server with cloud keys sends frames to those providers when Ollama is down or fails (analysis-queue.ts)',
  },
  {
    pattern: /sends? a frame to that provider/i,
    why: 'cloud-fallback.ts tries OpenRouter, then OpenAI, then Anthropic, so with more than one key a frame one of them fails on goes to the next',
  },
  {
    pattern: /kept in memory and clear on reload/i,
    why: 'Monitor alerts are saved in IndexedDB and restored after a reload (monitoring-store.ts)',
  },
  {
    pattern: /gemini-flash-1\.5|gpt-4o-mini|claude-3-haiku/i,
    why: 'src/lib/analysis/cloud-fallback.ts selects other models',
  },
  // Email: src/lib/alerts/notification-manager.ts and the notifications page
  {
    pattern: /Every user of (the|that) deployment can (then )?opt in/i,
    why: 'the server key sends alert email only for an operator owner (notification-manager.ts)',
  },
  {
    pattern: /key[^.]{0,40}(stored in|stays in) (this|your) browser(&apos;|'|’)s local storage|only sent to the (API )?server when an alert (fires|dispatches|is dispatched)/i,
    why: 'the notifications page never saves a personal key (saveToStorage drops it)',
  },
  {
    pattern: /to the same address automatically/i,
    why: 'saving the notifications page does not turn on alert email; the test sends one message',
  },
  // Detection: the monitor runs no model; COCO-SSD runs on Security and Wildlife only
  { pattern: /AI Baby (&|&amp;|and) Pet Monitor|AI monitor for babies|AI-powered monitoring|Free AI monitoring|AI baby monitor|AI pet camera/i, why: 'the baby, pet and elderly monitor runs no model' },
  { pattern: /The AI will/i, why: 'the monitor page runs no model' },
  { pattern: /\bViT\b|transformers\.js/i, why: 'the ViT analyzer is not wired into the app' },
  { pattern: /night vision/i, why: 'nothing implements night vision' },
  { pattern: /unusual (activity|stillness)/i, why: 'nothing detects unusual activity' },
  // The one sentence that names a bark says the alert cannot tell it from another loud sound.
  { pattern: /(?<!cannot tell a )\bbark(s|ing)?\b|\bmeow/i, why: 'the sound alert is a loudness threshold; it recognises no animal sound' },
  { pattern: /cry (recognition|detection)|distress (detection|calls?)|distinguish between normal sleep sounds/i, why: 'a crying pattern only shows in the overlay; the alert is a loudness threshold' },
  { pattern: /escape attempt|\bescaping\b|\bescaped\b|escape artist/i, why: 'nothing detects an escape; the monitor compares frames' },
  { pattern: /theft prevention|intruder detection/i, why: 'Security counts people in view; it prevents nothing' },
  // Hosting and models: GitHub Pages serves the site's files; the model's files come from
  // storage.googleapis.com (detection-model-facts.ts MODEL_URL); only People and Wildlife load
  // the model (person-detection.ts, animal-detection.ts), and Lost and Found compares colours
  // and edges with none (subject-matcher.ts, visual-fingerprint.ts).
  {
    pattern: /GitHub(?: Pages)? (?:serves|hosts|delivers)[^.]{0,60}\bmodel|\bmodel(?:'s|’s)?(?: files)?[^.]{0,40}(?:from|on|served by|hosted (?:by|on)) GitHub/i,
    why: 'the model downloads from storage.googleapis.com (detection-model-facts.ts MODEL_URL), not from GitHub',
  },
  {
    pattern: /Lost (?:and|&|&amp;) Found[^.]{0,80}deep[- ]learning|deep[- ]learning[^.]{0,80}Lost (?:and|&|&amp;) Found|deep[- ]learning[^.]{0,40}(?:all|every|each) (?:four )?ways/i,
    why: 'only People and Wildlife run the deep-learning model; Lost and Found compares colours and edges (subject-matcher.ts)',
  },
  {
    pattern: /no motion, no inference|only (runs|fires?) when the screening|CV models only fire when/i,
    why: 'while Security is triggered or alerting it runs the model every five seconds without a motion gate (security/page.tsx, forceDetection)',
  },
  { pattern: /motion-triggered recording/i, why: 'Wildlife saves still frames, not recordings' },
  {
    pattern: /\b(wolf|wolves|coyotes?|foxes|fox|deer|rodents?|rabbits?|raccoons?|squirrels?|mice|opossums?|skunks?)\b/i,
    why: 'COCO-SSD knows ten animals: dog, cat, bird, horse, sheep, cow, elephant, bear, zebra, giraffe',
  },
  { pattern: /(?<![\d.])(19|18\.0|5|45)\s?MB\b/, why: 'the model download is 18.6 MB (manifest and weights)' },
  // Sensitivity: the monitor's threshold is 100 - sensitivity (monitor/page.tsx)
  {
    pattern: /higher sensitivity[^.]{0,60}fewer alerts|fewer alerts[^.]{0,60}higher sensitivity|Lower values are more sensitive/i,
    why: 'a higher sensitivity lowers the threshold and gives more alerts',
  },
  ...HEALTH_CLAIMS,
  // What SafeOS is called
  // Nap Mode: a nap watch is for a parent within earshot. It promises no
  // catch of a small movement, and its alert is not there to wake a parent
  // who sleeps.
  { pattern: /ultra-sensitive/i, why: 'a nap watch is for a parent within earshot and promises no small-movement catch' },
  { pattern: /rolling over|reaching arms|shifting position/i, why: 'a nap watch is for a parent within earshot and promises no small-movement catch' },
  { pattern: /\bwake you\b/i, why: 'a nap watch is for a parent within earshot; its alert is not there to wake a parent who sleeps' },
  { pattern: /\b(while|before) you rest\b/i, why: 'a nap watch is for a parent within earshot, never for a parent who sleeps' },
  // A stillness alert is never offered, shown or suggested for a baby.
  {
    pattern: /\bbab(y|ies)\b[^.!?]{0,200}\bno movement\b|\bno movement\b[^.!?]{0,200}\bbab(y|ies)\b/i,
    why: 'a no-movement alert is never offered, shown or suggested for a baby',
  },
  { pattern: /babysit/i, why: 'SafeOS is never called a babysitter, not even in the negative' },
  { pattern: /\bcarers?\b/i, why: 'SafeOS is never called a carer' },
  { pattern: /security systems?/i, why: 'SafeOS is never described as a security system' },
  // Promises and labels
  { pattern: /legally required/i, why: 'no law requires the setup notice' },
  { pattern: /less than 2 minutes/i, why: 'nothing measures how long setup takes' },
  { pattern: /humanitarian/i, why: 'Frame builds SafeOS and pays for it; it is not labelled as charity work' },
  { pattern: /never charge|always be free|always will be|free forever|will remain completely free|costs?, ever/i, why: 'the free promise is scoped to safeos.sh and the MIT-licensed code' },
  { pattern: /future optional service|usage-based costs/i, why: 'an unbuilt service with possible costs' },
  { pattern: /production-ready|cutting-edge/i, why: 'SafeOS is experimental' },
  { pattern: /coming soon/i, why: 'an empty block for an unbuilt video' },
  // Privacy: GitHub Pages logs each visitor's IP address
  { pattern: /nothing about you is collected|We collect nothing/i, why: 'the host logs each visitor\'s IP address' },
  // Storage: Wildlife keeps its sightings with their pictures in localStorage
  // (stores/animal-alert-store.ts); People's alerts (stores/security-store.ts and
  // client-db.ts) and the pets (stores/lost-found-store.ts and client-db.ts) are
  // in both localStorage and IndexedDB, and People's pictures in IndexedDB only.
  {
    pattern: /saved frames[^.]{0,100}\b(in|to) (its |(your|the) browser(\\?'|&apos;|’)s )?\[?IndexedDB/i,
    why: 'Wildlife keeps its sightings and their pictures in localStorage; People\'s alerts and the pets are in localStorage and IndexedDB, People\'s pictures in IndexedDB',
  },
  // Keep alert pictures: a People alert and a Wildlife sighting keep their
  // picture only while the switch is on (keptFrame in lib/alert-pictures/keeper.ts,
  // read by app/security/page.tsx and app/wildlife/page.tsx); People's copy in
  // localStorage keeps no picture (stores/security-store.ts partialize).
  {
    pattern:
      /\ba picture of each sighting|an alert and a saved picture|Each alert saves a picture|\bsaves? frames\b|People(\\?'|&apos;|’)s frames|People keeps \{[^}]*\} pictures|\} People pictures/i,
    why: 'a People alert and a Wildlife sighting keep their picture only with Keep alert pictures on (keeper.ts keptFrame), and People keeps its pictures in IndexedDB only: say so',
  },
  // The security policy: src/api/server.ts, src/auth/email-auth.ts,
  // src/api/routes/auth.ts and src/components/BackendSettings.tsx
  {
    pattern: /All AI processing runs in (your|the) browser/i,
    why: 'a server the person runs analyses frames with Ollama, or a cloud provider when Ollama is down or fails (analysis-queue.ts)',
  },
  {
    pattern: /No data leaves your device|Camera feeds are never transmitted/i,
    why: 'the model download reaches Google, the host logs addresses, a spoken alert may use an online voice and the monitor sends frames to a server the person connects',
  },
  { pattern: /\bJWT\b/, why: 'a server session token is 32 random bytes or a random UUID (email-auth.ts generateToken, routes/auth.ts)' },
  {
    pattern: /CORS configured for specific origins/i,
    why: 'name the setting: the server answers the origins in SAFEOS_ALLOWED_ORIGINS, or with none set safeos.sh, the app shells and localhost (server.ts)',
  },
  {
    pattern: /(backend|server) connections require HTTPS|cloud sync uses HTTPS/i,
    why: 'the app saves any server address it is given; nothing in it requires https (BackendSettings.tsx)',
  },
  { pattern: /within 48 hours/i, why: 'no answer time is promised' },
  { pattern: /permission each session/i, why: 'a browser may keep a camera permission between visits' },
  { pattern: /\d+\s?MB IndexedDB/i, why: 'the browser sets how much a site may store; SafeOS sets no figure' },
  { pattern: /Export IndexedDB data/i, why: 'Data on this device exports the settings alone' },
  // The README: public/sw.js, src/lib/ollama/client.ts, the web app's notifications
  { pattern: /activates after tabs[^.]{0,40}close/i, why: 'the service worker skips waiting once the new build is stored whole (public/sw.js)' },
  { pattern: /Every model runs client-side/i, why: 'the optional server runs Ollama and cloud models' },
  { pattern: /~\s?500\s?ms|\b2\s?(–|-|&ndash;)\s?5\s?s\b|\b5\s?(–|-|&ndash;)\s?10\s?s\b/, why: 'no run measured the server models\' latency' },
  { pattern: /llama3\.2-vision/i, why: 'the server pulls and uses moondream and llava:7b alone (ollama/client.ts)' },
  { pattern: /~\s?4\s?GB\b/, why: 'llava:7b is a 4.7 GB download (https://ollama.com/library/llava)' },
  { pattern: /push works straight from/i, why: 'the web app makes no push subscription; its notifications come from the open page' },
  // The integration guides: the web app makes no push subscription, and the
  // server refuses the frames it sends (the FAQ, "Do I need a server").
  {
    pattern: /notifications even when SafeOS is closed|wake the OS notification cent(?:er|re) even when|enable browser push manually/i,
    why: 'the web app makes no push subscription; its notifications come from the open page, so nothing alerts with the browser closed',
  },
  { pattern: /the only channel that works without a (monitoring )?server/i, why: 'push needs VAPID keys on a server, and the web app makes no push subscription' },
  {
    pattern: /the monitor sends camera frames to your API server, which analyses them/i,
    why: 'the server refuses the web app\'s frames because their message names no stream, so its models read none of them',
  },
  { pattern: /runs offline by default/i, why: 'the app works offline after one online visit has saved it, and People and Wildlife once their model is saved' },
  // Lost and Found: nothing measures a fingerprint's size
  { pattern: /(under|<)\s?1\s?KB/i, why: 'nothing measures the size of a fingerprint' },
  // Detection: lib/detection-model.ts asks for WebGL; TensorFlow.js runs on the processor without it
  {
    pattern: /graphics chip(?![^.]{0,100}processor)/i,
    why: 'without hardware WebGL, TensorFlow.js runs the model on the processor, slower (detection-model.ts setBackend)',
  },
  {
    pattern: /(?<!(up to|at most) )twice a second/i,
    why: 'Lost and Found checks every 500 ms only while the device keeps up (monitor/page.tsx setInterval)',
  },
  { pattern: /low-power state/i, why: 'nothing reads or sets the graphics chip\'s power state' },
  // Offline: the app opens with no connection once a visit has stored its files, and a browser may
  // delete them, so a heading never says it works offline by itself (public/sw.js, the offline list).
  {
    pattern: /<h[1-6][^>]*>\s*(?:SafeOS(?: Guardian)?|It|The app|Everything)? ?works offline\s*<\/h[1-6]>|<h[1-6][^>]*>\s*(?:SafeOS(?: Guardian)?|It|The app|Everything) works offline\b/i,
    why: 'the app runs offline after a visit has stored its files, and a browser may delete them: the words beside it say so, a heading alone does not',
  },
  // Spoken alerts: People, Wildlife and Lost & Found speak with a voice on this device, and
  // with an online voice once the person chooses one under Spoken alert voice
  // (tts-alerts.ts findSpokenAlertVoice); that voice's maker receives the words.
  {
    pattern: /No cloud uploads|nothing (is )?uploaded in PWA-only/i,
    why: 'a spoken alert in an online voice the person chose sends its words to the browser\'s maker (tts-alerts.ts)',
  },
  {
    pattern: /(speak (their|its) alerts?|a spoken alert) through one of the browser(&apos;|'|’)s voices|can go through one of the browser(&apos;|'|’)s online voices|some voices are an online service/i,
    why: 'spoken alerts use a voice on this device, and an online voice only once the person chooses one (tts-alerts.ts findSpokenAlertVoice)',
  },
  // People: src/app/security/page.tsx, src/components/IntrusionGallery.tsx and exportIntrusionFrames in src/lib/client-db.ts
  {
    pattern: /a moment to initiali[sz]e/i,
    why: 'People cannot start watching until its model has downloaded; the page reads "AI: Ready" then (security/page.tsx armBlockedReason)',
  },
  {
    pattern: /\bas evidence\b/i,
    why: 'the JSON and CSV keys download a list with each picture\'s time and its counts, not the pictures (client-db.ts exportIntrusionFrames), and nothing makes a picture evidence',
  },
  {
    pattern: /Add notes to|important detections/i,
    why: 'no screen adds a note to a saved People picture: the list only shows one that is there (IntrusionGallery.tsx)',
  },
  { pattern: /\bsix steps\b|Accept the Disclaimer|Choose Your Profile|Grant Permissions|Device Access/i, why: 'setup has two steps: it turns on the camera, then asks what the device is watching' },
  {
    pattern:
      /\bOpen (Motion and sound|Lost and Found|People|Wildlife)\b|(It|key) reads Open dashboard|names the way you came from|page of the way you came from|last key opens the page where the watch starts|Setup (then )?opens (the watch|Wildlife|People|Lost and Found|Motion and sound)/i,
    why: "setup's last key reads Open the dashboard and opens the dashboard whatever row opened setup (LastKey.tsx, use-finish.ts FINISH_HREF); the dashboard's Start watching starts the way the person came for",
  },
];

// Lost and Found's screens: setup, the pet's cards, the gallery, the
// full-screen pictures, the Lost & Found page and its gallery, the watch (the
// notification and the link to the saved pictures) and the store (the spoken
// line), and the app's setup, where A lost pet is an answer.
const LOST_FOUND_SCREENS = [
  component('setup', 'UseChoice.tsx'),
  component('LostFoundSetup.tsx'),
  component('monitor', 'LostFoundComparison.tsx'),
  component('monitor', 'WatchFor.tsx'),
  component('SubjectPreview.tsx'),
  component('MatchGallery.tsx'),
  component('LostFoundMediaOverlay.tsx'),
  app('src', 'app', 'lost-found', 'page.tsx'),
  app('src', 'app', 'lost-found', 'gallery', 'page.tsx'),
  app('src', 'app', 'monitor', 'page.tsx'),
  app('src', 'stores', 'lost-found-store.ts'),
];

const LOST_FOUND_SCORE_WORDS: Phrase[] = [
  {
    pattern: /\b(?:recognises?|recognizes?|identifies?) (?:your|a particular) (?:pet|cat|dog)\b|\b(?:finds?|identifies?|recognises?|recognizes?) (?:a|the|any) person\b/i,
    why: 'the optional model names animal kinds and leaves out people during comparison; a sighting never identifies a particular pet',
  },
  {
    pattern: /Match Detected|Potential Match|potential matches|matches found|consecutive match|Recent Matches|Match History|View Matches|High(est)? Confidence|Current Match Confidence|>\s*Confidence\s*<|% confidence|Fewer, accurate|likelihood of match|has been detected|when detected|colours match|can match too|better matching|improves matching/,
    why: 'Lost and Found compares colours and coarse shape: a sighting is a question the person checks, with no score, percentage or quality word',
  },
];

// The nap's words, read in every source file of the web app with its comments.
// A picture-change alert goes off on a small change in the picture, and a fan,
// a curtain or changing light can set it off too: no line names it as a catch
// of a small movement, sets SafeOS up for a shared bed or says it monitors
// sleep.
const NAP_WORDS: Phrase[] = [
  {
    pattern: /ultra-sensitive/i,
    why: 'a small change in the picture sets the alert off, and so can a fan, a curtain or changing light: say that',
  },
  { pattern: /co-sleep/i, why: 'SafeOS is never set up for a shared bed: a nap watch is for a parent within earshot' },
  { pattern: /sleep monitoring/i, why: 'SafeOS compares pictures and measures loudness; it monitors no one\'s sleep' },
  {
    pattern: /compares? each picture with the one before/i,
    why: 'the sleep check compares each picture with one taken two pictures earlier (getPrevious in lib/pixel-detection.ts): say "a moment earlier"',
  },
  { pattern: /smallest change in the picture/i, why: 'the most sensitive setting needs 3 changed pixels: say that' },
  { pattern: /pixels changed position/i, why: 'the check counts pixels whose value changed; no pixel moves' },
];
const NAP_WORD_DIRS = ['app', 'components', 'stores', 'lib', 'hooks', 'contexts', 'i18n'].map((dir) => app('src', dir));
const NAP_WORD_FILES = NAP_WORD_DIRS.flatMap((dir) => listFiles(dir, ['.ts', '.tsx', '.json']));

type Hit = string;

/** Blanks code comments (keeping line breaks) in a TypeScript source. */
function stripComments(file: string, source: string): string {
  if (!/\.(tsx?|jsx?)$/.test(file)) return source;
  const blank = (m: string) => m.replace(/[^\n]/g, ' ');
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/^[ \t]*\/\/.*$/gm, blank);
}

/** The text a visitor reads in a file: comments blanked, the allowed sentence cut. */
function readable(file: string): string {
  let source = fs.readFileSync(file, 'utf8');
  if (file === README) source = source.slice(0, source.indexOf('\n## Running from source'));
  if (file === CHANGELOG) {
    const start = source.indexOf('## [Unreleased]');
    const end = source.indexOf('\n## [', start + 1);
    source = source.slice(0, start).replace(/[^\n]/g, ' ') + source.slice(start, end < 0 ? undefined : end);
    // The changelog may name the old support address once.
    source = source.replace('`/donate`', '         ');
  }
  source = stripComments(file, source);
  for (const allowed of ALLOWED_SENTENCES) source = source.replace(allowed, (m) => m.replace(/\S/g, ' '));
  return source;
}

/**
 * Collapses whitespace so a phrase split over JSX lines still matches, and
 * keeps the original line of every character for the report.
 */
function collapse(source: string): { text: string; lineOf: number[] } {
  let text = '';
  const lineOf: number[] = [];
  let line = 1;
  let lastWasSpace = false;
  for (const ch of source) {
    if (/\s/.test(ch)) {
      if (!lastWasSpace) {
        text += ' ';
        lineOf.push(line);
      }
      lastWasSpace = true;
    } else {
      text += ch;
      lineOf.push(line);
      lastWasSpace = false;
    }
    if (ch === '\n') line += 1;
  }
  return { text, lineOf };
}

const rel = (file: string) => path.relative(REPO_ROOT, file);

function findPhrases(
  phrases: Phrase[],
  files: string[] = [...SCANNED, README, CHANGELOG, SECURITY, QUICKSTART],
  read: (file: string) => string = readable,
): Hit[] {
  const hits: Hit[] = [];
  for (const file of files) {
    const { text, lineOf } = collapse(read(file));
    for (const { pattern, why } of phrases) {
      const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g');
      for (const match of Array.from(text.matchAll(global))) {
        const at = match.index ?? 0;
        hits.push(`${rel(file)}:${lineOf[at]} "${match[0]}" (${why})`);
      }
    }
  }
  return hits;
}

// -----------------------------------------------------------------------------
// Routes and links
// -----------------------------------------------------------------------------

/** The folder of the route that answers an internal address, or null. */
function routeDir(address: string): string | null {
  const clean = address.split(/[?#]/)[0].replace(/\/+$/, '');
  let dir = app('src', 'app');
  for (const segment of clean.split('/').filter(Boolean)) {
    const next = path.join(dir, segment);
    if (fs.existsSync(next) && fs.statSync(next).isDirectory()) {
      dir = next;
      continue;
    }
    const dynamic = fs.readdirSync(dir).find((name) => /^\[[^\]]+\]$/.test(name));
    if (!dynamic) return null;
    dir = path.join(dir, dynamic);
  }
  return dir;
}

// Files the build writes into public/ before it exports (package.json "prebuild"), each with the
// script that writes it: a link to one has a destination while its script is there.
const BUILT_FILES: Record<string, string> = {
  '/third-party-notices.txt': app('scripts', 'generate-notices.mjs'),
};

function hasDestination(address: string): boolean {
  const clean = address.split(/[?#]/)[0];
  if (BUILT_FILES[clean]) return fs.existsSync(BUILT_FILES[clean]);
  if (fs.existsSync(app('public', clean)) && fs.statSync(app('public', clean)).isFile()) return true;
  const dir = routeDir(address);
  return !!dir && fs.existsSync(path.join(dir, 'page.tsx'));
}

/** GitHub's anchor for a markdown heading. */
function anchorOf(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/\s/g, '-');
}

function anchorsIn(markdownFile: string): Set<string> {
  const anchors = new Set<string>();
  for (const line of fs.readFileSync(markdownFile, 'utf8').split('\n')) {
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) anchors.add(anchorOf(heading[1]));
  }
  return anchors;
}

function linkProblems(): string[] {
  const problems: string[] = [];
  const internal = /(?:href=|href:\s*|quickStartUrl:\s*|learnMoreUrl:\s*)["'](\/(?!\/)[^"']*)["']/g;
  const repoLink = /https:\/\/github\.com\/framerslab\/safeos(?:\/(?:blob|tree)\/master\/([^#"'\s)`]+))?(?:#([\w-]+))?/g;
  for (const file of SCANNED.filter((f) => /\.tsx?$/.test(f))) {
    const source = stripComments(file, fs.readFileSync(file, 'utf8'));
    for (const match of Array.from(source.matchAll(internal))) {
      if (!hasDestination(match[1])) problems.push(`${rel(file)}: ${match[1]} has no page`);
    }
    for (const match of Array.from(source.matchAll(repoLink))) {
      const target = match[1] ? path.join(REPO_ROOT, match[1]) : README;
      if (!fs.existsSync(target)) {
        problems.push(`${rel(file)}: ${match[0]} names a file that does not exist`);
        continue;
      }
      if (match[2] && target.endsWith('.md') && !anchorsIn(target).has(match[2])) {
        problems.push(`${rel(file)}: ${match[0]} names a heading that does not exist`);
      }
    }
  }
  return problems;
}

// -----------------------------------------------------------------------------
// Metadata
// -----------------------------------------------------------------------------

// Every public address and whether search engines may index it.
const METADATA_ROUTES: { route: string; index: boolean }[] = [
  { route: 'how-it-works', index: true },
  { route: 'uses', index: true },
  { route: 'uses/[slug]', index: true },
  { route: 'about', index: true },
  { route: 'faq', index: true },
  { route: 'help', index: true },
  { route: 'help/integrations', index: true },
  { route: 'help/integrations/ollama', index: true },
  { route: 'help/integrations/push', index: true },
  { route: 'help/integrations/resend', index: true },
  { route: 'help/integrations/telegram', index: true },
  { route: 'help/integrations/twilio', index: true },
  { route: 'guides', index: true },
  { route: 'guides/[slug]', index: true },
  { route: 'contact', index: true },
  { route: 'tutorials', index: false },
  { route: 'tutorial', index: false },
  { route: 'blog', index: true },
  { route: 'blog/[slug]', index: true },
  { route: 'privacy', index: true },
  { route: 'terms', index: true },
  { route: 'security', index: false },
  { route: 'lost-found', index: false },
  { route: 'lost-found/gallery', index: true },
  { route: 'wildlife', index: false },
  { route: 'setup', index: false },
  { route: 'donate', index: false },
];

function metadataProblems(): string[] {
  const problems: string[] = [];
  for (const { route, index } of METADATA_ROUTES) {
    const dir = app('src', 'app', ...route.split('/'));
    const source = ['page.tsx', 'layout.tsx']
      .map((name) => path.join(dir, name))
      .filter((f) => fs.existsSync(f))
      .map((f) => stripComments(f, fs.readFileSync(f, 'utf8')))
      .join('\n');
    // A generateMetadata that reads its params awaits them on Next.js 15, so it may be async.
    if (!/export (const metadata|(?:async )?function generateMetadata)/.test(source)) {
      problems.push(`/${route}: no metadata of its own (it shows the home page's title and card)`);
      continue;
    }
    // pageMetadata() sets the title, description, canonical address, Open
    // Graph and X card from one set of values. appPageMetadata() sets the
    // same fields and always asks search engines not to index the page.
    if (!/\b(?:pageMetadata|appPageMetadata)\(/.test(source)) {
      problems.push(`/${route}: its social card is not its own (no pageMetadata or appPageMetadata call)`);
    }
    if (!index && !/noIndex:\s*true|\bappPageMetadata\(/.test(source)) problems.push(`/${route}: not marked noindex`);
  }
  return problems;
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('the public pages say what the software does', () => {
  it('reads every file it names', () => {
    const missing = [...PUBLIC_FILES, ...CLIP_FILES, README, CHANGELOG, SECURITY, QUICKSTART].filter((f) => !fs.existsSync(f)).map(rel);
    expect(missing).toEqual([]);
    // The README's models, notification channels and privacy are among its sections read.
    const readme = readable(README);
    expect(README_SECTIONS_READ.filter((heading) => !readme.includes(`\n${heading}\n`))).toEqual([]);
    expect(SCANNED.length).toBeGreaterThan(PUBLIC_FILES.length);
    // The home page's, the visitor shell's, the app frame's, Settings' own
    // rows' and the dashboard's files are among them.
    for (const dir of LOOK_COMPONENT_DIRS) expect([rel(dir), SCANNED.some((f) => f.startsWith(dir + path.sep))]).toEqual([rel(dir), true]);
  });

  it('the sample clip\'s record, captions and descriptions use no money word and make no health claim', () => {
    expect(HEALTH_CLAIMS.length).toBe(8);
    expect(findPhrases([...MONEY_WORDS, ...HEALTH_CLAIMS], CLIP_FILES)).toEqual([]);
  });

  it('the clip\'s words say what is in the clip, and no page says SafeOS recognises a sound', () => {
    // A caption may say a dog barks; that entry of the list is for pages.
    const clipWords = CLIP_FILES.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    expect(clipWords).toMatch(/a dog barks/);
    expect(clipWords).not.toMatch(/recogni[sz]e|detects? (a |the )?bark|SafeOS (hears|knows)/i);
  });

  it('no page uses a money word or asks for money', () => {
    expect(findPhrases(MONEY_WORDS)).toEqual([]);
  });

  it('no Lost and Found screen shows a score word', () => {
    expect(LOST_FOUND_SCREENS.filter((f) => !fs.existsSync(f)).map(rel)).toEqual([]);
    expect(findPhrases(LOST_FOUND_SCORE_WORDS, LOST_FOUND_SCREENS)).toEqual([]);
  });

  it('the blog explains how Lost and Found compares with no score or percentage', () => {
    const blog = stripComments('how-safeos-guardian-works.tsx', fs.readFileSync(app('src', 'app', 'blog', 'posts', 'how-safeos-guardian-works.tsx'), 'utf8'));
    const from = blog.indexOf('<h2>How Lost &amp; Found compares</h2>');
    expect(from).toBeGreaterThan(-1);
    const to = blog.indexOf('<h2>', from + 1);
    const section = blog.slice(from, to === -1 ? undefined : to);
    expect(section).toMatch(/compares/);
    expect(section.match(/\bscor\w*|\d+\s*%|per ?cent\w*/gi) ?? []).toEqual([]);
  });

  it('no page makes a claim the code does not back', () => {
    expect(findPhrases(UNBACKED_CLAIMS)).toEqual([]);
  });

  it('no source file of the web app, comments included, names a nap watch as a catch of small movements, a shared bed or sleep monitoring', () => {
    // The stores, the components and the library are read whole, beside the pages.
    for (const dir of ['stores', 'components', 'lib'].map((name) => app('src', name))) {
      expect([rel(dir), NAP_WORD_FILES.some((f) => f.startsWith(dir + path.sep))]).toEqual([rel(dir), true]);
    }
    expect(findPhrases(NAP_WORDS, NAP_WORD_FILES, (file) => fs.readFileSync(file, 'utf8'))).toEqual([]);
    // The pages' other reading, the guides and the changelog's Unreleased section among it, holds the same three.
    expect(findPhrases(NAP_WORDS)).toEqual([]);
  });

  it('every page that names babies says SafeOS is not a medical device', () => {
    const home = app('src', 'app', 'page.tsx');
    const pages = [
      home,
      ...PUBLIC_ROUTE_DIRS.flatMap((d) => listFiles(d, ['page.tsx'])),
    ];
    // The home page's words are in the components it renders, so it is read
    // with them: its use cards and their words among them.
    const homeComponents = [
      ...listFiles(component('home'), ['.tsx']),
      ...listFiles(component('uses'), ['.tsx']),
      app('src', 'lib', 'use-words.ts'),
    ];
    // Setup's words are in its parts, so the setup page is read with them.
    const setupPage = app('src', 'app', 'setup', 'page.tsx');
    const setupParts = listFiles(component('setup'), ['.tsx', '.ts']);
    const missing: string[] = [];
    for (const page of pages) {
      const layout = path.join(path.dirname(page), 'layout.tsx');
      const withParts = page === home ? homeComponents : page === setupPage ? setupParts : [];
      const files = withParts.length ? [page, ...withParts] : [page, ...(fs.existsSync(layout) ? [layout] : [])];
      const own = files.map((f) => stripComments(f, fs.readFileSync(f, 'utf8'))).join('\n');
      if (!/\bbab(y|ies)\b/i.test(own)) continue;
      const source = (withParts.length ? files : [page]).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
      if (!source.includes('<NotAMedicalDevice') && !source.includes(MEDICAL_SENTENCE) && !source.includes(BABY_STATEMENT)) {
        missing.push(rel(page));
      }
    }
    if (/\bbab(y|ies)\b/i.test(readable(README)) && !fs.readFileSync(README, 'utf8').includes(MEDICAL_SENTENCE)) {
      missing.push(rel(README));
    }
    expect(missing).toEqual([]);
    // The home page names babies, and carries the sentence under its baby entry.
    expect(homeComponents.some((f) => /\bbab(y|ies)\b/i.test(fs.readFileSync(f, 'utf8')))).toBe(true);
  });

  it('every description of the motion gate names the five-second check during a Security alert', () => {
    // The home page describes no gate: it names the four things that set off an alert.
    const describing = [
      app('src', 'app', 'blog', 'posts', 'how-safeos-guardian-works.tsx'),
      app('public', 'diagrams', 'how-it-works.svg'),
      app('src', 'app', 'how-it-works', 'page.tsx'),
      app('src', 'app', 'blog', 'posts', 'object-detection-in-the-browser.tsx'),
      app('src', 'app', 'faq', 'questions.ts'),
    ];
    const missing = describing.filter((f) => !/every five seconds/i.test(fs.readFileSync(f, 'utf8'))).map(rel);
    expect(missing).toEqual([]);
  });

  it('every paragraph that names the keys that start Animals and People names Download detection model', () => {
    // Start Monitoring on Animals is disabled and Start watching on People refuses
    // until the detection model is ready (wildlife/page.tsx, security/page.tsx),
    // and a device that has not saved it shows Download detection model
    // (ModelDownloadProgress.tsx). Each paragraph here sits on one line.
    const naming = [app('src', 'app', 'help', 'page.tsx'), app('src', 'app', 'faq', 'questions.ts'), QUICKSTART];
    const all = naming.flatMap((f) =>
      fs.readFileSync(f, 'utf8').split('\n')
        .map((line, i) => ({ where: `${rel(f)}:${i + 1}`, text: line.replace(/\*\*/g, '') })));
    // People's key reads Start watching; the old ARM SYSTEM is named nowhere.
    expect(all.filter(({ text }) => /ARM SYSTEM/.test(text)).map(({ where }) => where)).toEqual([]);
    const lines = all.filter(({ text }) => /Start Monitoring on Animals/.test(text));
    expect(lines.length).toBeGreaterThanOrEqual(naming.length);
    const missing = lines.filter(({ text }) => !/Download detection model/.test(text)).map(({ where }) => where);
    expect(missing).toEqual([]);
  });

  it('the README names the cloud models the server selects', () => {
    const fallback = fs.readFileSync(path.join(REPO_ROOT, 'src', 'lib', 'analysis', 'cloud-fallback.ts'), 'utf8');
    const models = Array.from(fallback.matchAll(/const \w+_MODEL = '([^']+)'/g)).map((m) => m[1]);
    expect(models.length).toBe(3);
    const readme = readable(README);
    expect(models.filter((m) => !readme.includes(m))).toEqual([]);
  });

  it('the README folder map claims no sound detection for an analyser the server never calls', () => {
    const readFolder = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return readFolder(full);
        return entry.name.endsWith('.ts') ? [full] : [];
      });
    const audio = path.join(REPO_ROOT, 'src', 'lib', 'audio');
    const callers = readFolder(path.join(REPO_ROOT, 'src'))
      .filter((file) => !file.startsWith(audio + path.sep))
      .filter((file) => /from '[^']*\/audio\//.test(fs.readFileSync(file, 'utf8')))
      .map(rel);
    const line = fs.readFileSync(README, 'utf8').split('\n').find((l) => /── audio\/\s+#/.test(l)) ?? '';
    const said = line.slice(line.indexOf('#') + 1).trim();
    if (callers.length === 0) {
      expect([said, /detect|recogni|identif|classif/i.test(said)]).toEqual([said, false]);
      expect(said).toMatch(/nothing in the server calls it/);
    }
  });

  it('every internal link and every link into the repository has a destination', () => {
    expect(linkProblems()).toEqual([]);
  });

  it('the blog\'s links to lines of code are pinned to a commit, so the lines stay the ones it quotes', () => {
    const blog = stripComments('how-safeos-guardian-works.tsx', fs.readFileSync(app('src', 'app', 'blog', 'posts', 'how-safeos-guardian-works.tsx'), 'utf8'));
    const toLines = Array.from(blog.matchAll(/href="(https:\/\/github\.com\/framerslab\/safeos\/blob\/[^"]*(CameraFeed\.tsx|monitor\/page\.tsx|person-detection\.ts)[^"]*)"/g))
      .map((m) => m[1]);
    expect(toLines.length).toBeGreaterThanOrEqual(3);
    expect(toLines.filter((link) => !/\/blob\/[0-9a-f]{40}\/[^#]+#L\d+-L\d+$/.test(link))).toEqual([]);
    // The lines a link opens are the lines its words name, and the reverse.
    const linked = new Set(toLines.map((link) => link.replace(/^.*#L(\d+)-L(\d+)$/, '$1-$2')));
    const named = new Set(Array.from(blog.matchAll(/(?:at lines|around lines|\/\/ lines) (\d+)(?:&ndash;|-)(\d+)/g))
      .map((m) => `${m[1]}-${m[2]}`));
    expect(named.size).toBeGreaterThanOrEqual(3);
    expect(Array.from(named).filter((range) => !linked.has(range))).toEqual([]);
    expect(Array.from(linked).filter((range) => !named.has(range))).toEqual([]);
  });

  // Why safeos.sh is free, and how to run a copy: each step the README and the FAQ give is
  // held to the file that makes it so, and both answers reach the FAQPage data.
  it('says why safeos.sh is free and how to run a copy, from what the code and the deploy hold', () => {
    const deploy = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'deploy-pages.yml'), 'utf8');
    const nextConfig = fs.readFileSync(app('next.config.js'), 'utf8');
    const layout = fs.readFileSync(app('src', 'app', 'layout.tsx'), 'utf8');
    const published = fs.readFileSync(app('scripts', 'check-published-home.mjs'), 'utf8');
    // A static export, built and deployed to GitHub Pages on a push to master or a manual run.
    expect(nextConfig).toMatch(/output: 'export'/);
    expect(deploy).toMatch(/on:\n  push:\n    branches: \[master\]/);
    expect(deploy).toContain('workflow_dispatch:');
    expect(deploy).toMatch(/permissions:\n  contents: read\n  pages: write\n  id-token: write/);
    expect(deploy).toContain('uses: actions/deploy-pages@');
    expect(deploy).toContain("github.ref == 'refs/heads/master'");
    // The steps a copy changes, each where the README and the FAQ say it is. A copy that has
    // followed them holds its own address in both places, so the two are read and held to one
    // origin; on this repository that origin is safeos.sh. GitHub ignores the CNAME file a
    // workflow writes, so a copy may leave that line as it is.
    const siteUrl = deploy.match(/NEXT_PUBLIC_SITE_URL: '([^']+)'/)?.[1] ?? '';
    const checked = published.match(/const address = '([^']+)';/)?.[1] ?? '';
    expect(siteUrl).toMatch(/^https:\/\/[^/]+$/);
    expect(checked).toBe(`${siteUrl}/`);
    if ((process.env.GITHUB_REPOSITORY ?? 'framerslab/safeos') === 'framerslab/safeos') {
      expect(siteUrl).toBe('https://safeos.sh');
      expect(deploy).toContain('echo "safeos.sh" > out/CNAME');
    }
    // No base path, and the worker at the root: a copy is served at the root of its address.
    expect(nextConfig).not.toMatch(/basePath|assetPrefix/);
    expect(layout).toContain("navigator.serviceWorker.register('/sw.js')");
    // The model's files come from Google's storage.
    expect(new URL(MODEL_URL).hostname).toBe('storage.googleapis.com');

    const readme = fs.readFileSync(README, 'utf8');
    const start = readme.indexOf('\n## Run your own copy\n');
    expect(start).toBeGreaterThan(-1);
    const end = readme.indexOf('\n## ', start + 1);
    const steps = readme.slice(start, end < 0 ? undefined : end);
    for (const step of [
      'Settings → Pages',
      '**GitHub Actions**',
      'NEXT_PUBLIC_SITE_URL',
      '.github/workflows/deploy-pages.yml',
      'apps/guardian-ui/scripts/check-published-home.mjs',
      '`<owner>.github.io`',
      'Custom domain',
      'DNS',
      'workflow_dispatch',
    ]) expect([step, steps.includes(step)]).toEqual([step, true]);
    // GitHub's commercial-use rule for Pages, quoted whole, not only its SaaS clause.
    expect(steps).toContain('"as a free web-hosting service to run your online business, e-commerce site, or any other website that is primarily directed at either facilitating commercial transactions or providing commercial software as a service (SaaS)"');
    // A copy publishes the legal pages as they stand, so the steps say to make them its own before it goes live.
    const yours = steps.indexOf('Make the copy yours.');
    expect(yours).toBeGreaterThan(-1);
    expect(yours).toBeLessThan(steps.indexOf('Push to master'));
    const yoursStep = steps.slice(yours, steps.indexOf('\n', yours));
    for (const part of ['Privacy, Terms, About and Help', 'operator', 'contact addresses', 'not run by Frame']) {
      expect([part, yoursStep.includes(part)]).toEqual([part, true]);
    }
    expect(steps).not.toMatch(/GitHub Pages (?:serves|hosts)[^.]{0,60}model/i);

    const item = (question: string) => FAQ_ITEMS.find((entry) => entry.question === question);
    const why = item('Why is SafeOS free?');
    const copy = item('Can I host my own copy?');
    expect([why, copy].every(Boolean)).toBe(true);
    const whyText = answerText(why!);
    expect(whyText).toMatch(/static site/);
    expect(whyText).toMatch(/GitHub Pages hosts it at no charge/);
    expect(whyText).toMatch(/deep-learning model People and Animals use/);
    expect(whyText).toMatch(/Google’s storage/);
    expect(whyText).not.toMatch(/Lost and Found/);
    const copyText = answerText(copy!);
    for (const step of ['GitHub Actions', 'NEXT_PUBLIC_SITE_URL', 'check-published-home.mjs', 'root of']) {
      expect([step, copyText.includes(step)]).toEqual([step, true]);
    }
    // The FAQPage data carries both, from the same records the page shows.
    for (const entry of [why!, copy!]) expect(answerHtml(entry, 'https://safeos.sh')).toContain(answerText(entry).slice(0, 40));
    expect(copy!.answer.some((part) => typeof part !== 'string' && part.href === 'https://github.com/framerslab/safeos#run-your-own-copy')).toBe(true);
  });

  it('every public page has its own title, description, canonical address and social card', () => {
    expect(metadataProblems()).toEqual([]);
  });
});

// -----------------------------------------------------------------------------
// Animals: the kinds the model names, one entry a visit, and no danger rating
// -----------------------------------------------------------------------------

describe('the pages that name kinds of animal say what the Animals page does', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { COCO_ANIMAL_CLASSES } = require('@/lib/animal-kinds') as { COCO_ANIMAL_CLASSES: string[] };
  const animalsPage = app('src', 'app', 'wildlife', 'page.tsx');
  const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

  it('the home page\'s lead names three kinds and counts the rest from the detector\'s own list', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { HOME_LEAD } = require('@/lib/page-metadata') as { HOME_LEAD: string };
    const named = HOME_LEAD.match(/names cats, dogs, birds and (\w+) other kinds of animal as they come into view\.$/);
    expect(named).not.toBeNull();
    for (const kind of ['cat', 'dog', 'bird']) expect([kind, COCO_ANIMAL_CLASSES.includes(kind)]).toEqual([kind, true]);
    expect(COUNT_WORDS.indexOf(named![1])).toBe(COCO_ANIMAL_CLASSES.length - 3);
  });

  it('each of the home page\'s four jobs opens a page the uses registry holds, or the list of uses', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { HOME_JOBS } = require('@/lib/page-metadata') as { HOME_JOBS: { words: string; href: string }[] };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { USES, USES_PATH } = require('@/lib/uses') as { USES: { path: string; way: string }[]; USES_PATH: string };
    expect(HOME_JOBS.map(({ words }) => words)).toEqual([
      'A lost cat or dog coming back to the door',
      'Strays at the food bowl',
      'Birds at a feeder or in the yard',
      'People, motion and sound in a room',
    ]);
    const pages = [USES_PATH, ...USES.map(({ path: page }) => page)];
    for (const { href } of HOME_JOBS) expect([href, pages.includes(href)]).toEqual([href, true]);
    // The strays and the yard open pages whose key starts the Animals page.
    for (const job of HOME_JOBS.slice(1, 3)) expect(USES.find(({ path: page }) => page === job.href)?.way).toBe('wildlife');
  });

  it('"one entry a visit" and "sounds once a visit" are what the Animals page does', () => {
    const page = readable(animalsPage);
    expect(page).toContain('sortIntoVisits(openVisits.current, alertableDetections)');
    const start = page.indexOf('if (started.length === 0) return;');
    expect(start).toBeGreaterThan(-1);
    // Every alert comes after the line that stops a visit that goes on: the save, the voice, the
    // tone, the notification and the flash.
    const after = page.slice(start);
    for (const alert of ['addDetections(kept)', 'tts.speak(', 'playForSeverity(', 'showBrowserNotification(', 'setIsFlashing(true)']) {
      expect([alert, after.includes(alert), page.indexOf(alert) > start]).toEqual([alert, true, true]);
    }
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { VISIT_GAP_MS } = require('@/lib/animal-visits') as { VISIT_GAP_MS: number };
    // "within a minute", as the home page's card says.
    expect(VISIT_GAP_MS).toBe(60_000);
    expect(readable(component('home', 'HomeDetection.tsx'))).toContain('again within a minute');
  });

  it('no page and no part of the Animals page rates how dangerous an animal is', () => {
    const files = [...SCANNED, animalsPage, app('src', 'lib', 'animal-detection.ts'), app('src', 'app', 'history', 'page.tsx')];
    const DANGER: Phrase[] = [{
      pattern: /EXTREME DANGER|High Risk|Low Risk|Exercise extreme caution|Please be cautious|Danger Level|Dangerous\b|Wildlife warning/,
      why: 'nothing rates how dangerous an animal is: COCO-SSD names a kind, and the Animals page keeps a visit',
    }];
    expect(findPhrases(DANGER, files)).toEqual([]);
  });

  it('the Animals page\'s switches name only the kinds the model knows, read from its own list', () => {
    const page = readable(animalsPage);
    for (const size of ['large', 'medium', 'small']) expect(page).toContain(`kindsOfSize('${size}')`);
    expect(findPhrases(UNBACKED_CLAIMS.filter(({ pattern }) => /raccoon/.test(pattern.source)), [animalsPage])).toEqual([]);
  });

  it('names a raccoon, an opossum, a skunk, a fox or a squirrel only in the lines that say the model has no name for it', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { NO_OTHER_NAME } = require('@/app/faq/questions') as { NO_OTHER_NAME: string };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { NO_NAME_AT_THE_BOWL, NO_NAME_QUESTION } = require('@/lib/use-words') as { NO_NAME_AT_THE_BOWL: string; NO_NAME_QUESTION: string };
    expect(NO_OTHER_NAME).toMatch(/^It has no name for any other animal/);
    expect(NO_NAME_AT_THE_BOWL).toMatch(/has no name in the model\.$/);
    expect(NO_NAME_QUESTION).toMatch(/^Will it name /);
    for (const kind of ['raccoon', 'opossum', 'skunk', 'fox', 'squirrel']) expect([kind, COCO_ANIMAL_CLASSES.includes(kind)]).toEqual([kind, false]);
    // The scan of every page, these lines cut, finds none of them anywhere else.
    expect(findPhrases(UNBACKED_CLAIMS.filter(({ pattern }) => /raccoon/.test(pattern.source)))).toEqual([]);
  });
});


it('describes the model comparison as an optional watch setting', () => {
  const answer = FAQ_ITEMS.find(({ question }) => question === 'Does Lost and Found need an AI model?');
  expect(answer).toBeDefined();
  const words = answer ? answerText(answer) : '';
  expect(words).toContain('The switch starts off.');
  expect(words).toContain('Turning it on uses the shared model.');
});
