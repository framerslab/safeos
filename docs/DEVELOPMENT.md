# SafeOS Guardian - Development Guide

This guide covers local development setup, testing, code style, and contribution guidelines.

---

## Prerequisites

- **Node.js** 20.19 or later on the 20 line, 22.12 or later on the 22 line, or
  24 and up; CI runs Node 20. sharp 0.35 needs 20.9
  ([its changelog](https://sharp.pixelplumbing.com/changelog/v0.35.0/)), and
  Vite, which Vitest runs on, needs 20.19 or 22.12 (the `engines` of `vite` in
  `package-lock.json`)
- **npm** (comes with Node.js; CI uses npm)
- **Bash** and the **SQLite CLI** (`sqlite3`), required by the default server test
  suite to exercise the documented backup and recovery commands
- **Ollama** (optional, for LLM-enhanced analysis)

---

## Local Setup

### 1. Clone the Repository

```bash
git clone https://github.com/framerslab/safeos.git
cd safeos
```

### 2. Install Dependencies

```bash
# Server (repository root)
npm ci --legacy-peer-deps

# Web app
cd apps/guardian-ui
npm ci
cd ../..
```

Both folders install from their committed `package-lock.json`, and `npm ci`
installs exactly what it lists. The root takes `--legacy-peer-deps` because two
of its packages name an optional peer in a version the server does not use:
`@framers/sql-storage-adapter` 0.4 names `better-sqlite3` ^12 and the server
uses ^11, and `openai` 4 names Zod 3 and the server uses Zod 4. The server
calls neither through that peer: the adapter opens the `better-sqlite3` the
server installs, and no code imports the OpenAI SDK's Zod helpers. To change a
package, see [Dependencies](#dependencies).

Commands below run from the repository root unless they start with
`cd apps/guardian-ui`.

### 3. Start Development Servers

```bash
# Start both API and UI
npm run dev

# Or separately:
npm run api   # API on port 3001
npm run ui    # UI on port 3000
```

### 4. (Optional) Setup Ollama

```bash
# Install Ollama
brew install ollama  # macOS

# Start server
ollama serve &

# Pull models
ollama pull moondream
ollama pull llava:7b
```

---

## Project Structure

```
safeos/
├── src/                    # Backend source code
│   ├── api/                # Express API
│   ├── db/                 # Database layer
│   ├── lib/                # Core libraries
│   ├── queues/             # Job queues
│   └── types/              # TypeScript types
├── apps/
│   └── guardian-ui/        # Next.js frontend
├── tests/                  # Test suites
│   ├── unit/               # Unit tests
│   └── integration/        # Integration tests
├── docs/                   # Documentation
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## Available Scripts

Repository root (the server):

| Script | Description |
|--------|-------------|
| `npm run dev` | Start API + UI in development mode |
| `npm run api` | Start API server only |
| `npm run ui` | Start UI dev server only |
| `npm run build` | Compile the server with `tsc` (fails on a type error) |
| `npm run build:ui` | Build the web app's static export |
| `npm test` | Run the server's Vitest suite (`tests/`) |
| `npm run test:watch` | Run the server's tests in watch mode |
| `npm run test:coverage` | Run the server's tests with coverage |
| `npm run lint` | Run ESLint on `src` and `tests` (`eslint.config.js`) |
| `npm run typecheck` | Type check the server |
| `npm run ollama:check` | Verify Ollama connection |
| `npm run ollama:pull` | Pull required Ollama models |

`apps/guardian-ui` (the web app):

| Script | Description |
|--------|-------------|
| `npm test` | Run the web app's Jest suite (`apps/guardian-ui/tests`) |
| `npm run lint` | Run `next lint` (`.eslintrc.json`). The lockfile carries no ESLint, so first run `npm install --no-save eslint@8.57.1 eslint-config-next@15.5.29`, the same command CI runs |
| `npx tsc --noEmit` | Type check the web app |
| `npm run build` | Build the static export into `out/`. Its `prebuild` step first runs `node scripts/generate-site-qr.mjs`, which writes the home page's QR code of the site's address (`NEXT_PUBLIC_SITE_URL`, read from the environment and the same `.env` files Next.js reads, or `https://safeos.sh`) to `public/home/site-qr.svg` with the `qrcode` package, then `node scripts/generate-notices.mjs`, which writes `public/third-party-notices.txt` from `package-lock.json`: each package the lockfile does not mark `dev` or `devOptional` (an optional package npm left out on the build machine, such as a compiler build for another platform, is not listed), with its version, its licence and the first copyright line of its licence file, the COCO dataset's line, the three fonts the site serves itself (Inter, Space Grotesk and JetBrains Mono, which `next/font/google` downloads at build time) with their copyright lines, and each package's licence text whole, once for the packages that share it word for word (a package with no licence file of its own and the licence Apache-2.0 takes `scripts/licenses/Apache-2.0.txt`), then each font's SIL Open Font License 1.1 text from `scripts/licenses/` (the font's `OFL.txt` from the google/fonts repository, committed, never fetched). Neither file is committed |

---

## Testing

### Running Tests

```bash
# Server tests
npm test

# Run specific test file
npm test -- tests/unit/frame-analyzer.test.ts

# Run with coverage
npm run test:coverage

# Watch mode (re-runs on file changes)
npm run test:watch

# Web app tests
cd apps/guardian-ui && npm test && cd ../..

# Web app: Lost & Found in a browser (Chromium), the way CI runs it
cd apps/guardian-ui
NEXT_PUBLIC_STATIC_MODE=true npm run build
npx playwright install chromium
python3 -m http.server 4173 --bind 127.0.0.1 --directory out &
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npx playwright test e2e/lost-found-edge.spec.ts --project=chromium

# Web app: Watch for on Monitor (Chromium) on the same served build; its axe
# checks read axe-core, a dev dependency that npm ci installs
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npx playwright test e2e/watch-for.spec.ts --project=chromium

# Web app: the alert walk (Chromium) on the same served build, the way CI runs it
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npx playwright test e2e/alerts-repeat.spec.ts --project=chromium

# Web app: the alert pictures walk; its sample-clip walks read the clip's .y4m and
# .wav made with ffmpeg, as CI makes them
ffmpeg -nostdin -v error -y -i public/home/sample-clip.mp4 -an -pix_fmt yuv420p /tmp/sample-clip.y4m
ffmpeg -nostdin -v error -y -i public/home/sample-clip.mp4 -vn -ac 1 -ar 48000 -c:a pcm_s16le /tmp/sample-clip.wav
SAMPLE_CLIP_Y4M=/tmp/sample-clip.y4m SAMPLE_CLIP_WAV=/tmp/sample-clip.wav PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 \
  npx playwright test e2e/alert-pictures.spec.ts --project=chromium --workers=2 --grep-invert "A watch alert.s notification"
# The notification walks run alone: a notification waits 300 ms for its picture
SAMPLE_CLIP_Y4M=/tmp/sample-clip.y4m SAMPLE_CLIP_WAV=/tmp/sample-clip.wav PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 \
  npx playwright test e2e/alert-pictures.spec.ts --project=chromium --workers=1 --grep "A watch alert.s notification"

# Web app: a Lost and Found sighting (Chromium) on the same served build
PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npx playwright test e2e/lost-found-sighting.spec.ts --project=chromium
```

The browser test (`apps/guardian-ui/e2e/lost-found-edge.spec.ts`) enrols a
subject from a striped picture, feeds Chromium's fake camera the same stripes
from a clip it writes itself, starts the monitor and reads the Edge value the
sighting's alert keeps as data. The sighting walk
(`apps/guardian-ui/e2e/lost-found-sighting.spec.ts`) hands the watch a canvas
camera drawing the same stripes and checks the sighting's entry, its pictures
beside the pet's photo, its run and repeats, the live box, the opened picture,
History, keeping off, Delete all pictures and the notification. The alert
pictures walk (`apps/guardian-ui/e2e/alert-pictures.spec.ts`) checks each
alert's picture, box and close-up on the card, the live box, the opened
picture, History, Keep alert pictures and its notice, the room rule, other
tabs and profiles, the notification's picture, the privacy page and the
third-party notices, from the sample clip on Chromium's fake camera and from
canvas cameras. Where it doubles the text it reads a page at rest: the text
step answers when the transitions the new size starts have ended and the
page's size holds through three frames, and a row is measured from one
reading of the page, both boxes in one call. At 320 px it opens the watch's
Alert pictures fold, doubles the text and checks that each open fold shows
the whole of its content. With `PLAYWRIGHT_BASE_URL` set, Playwright
tests the site at that address and starts no development server. CI runs this
spec, the sighting walk, the alert walk (`apps/guardian-ui/e2e/alerts-repeat.spec.ts`),
which hands the monitor a canvas camera whose picture keeps changing and checks
when its alerts come again, and the alert pictures walk. The walk needs desktop Chromium and skips under the
other projects in `playwright.config.ts`. CI also runs the files listed in
the "Web app Lost & Found browser test" and "Web app History and gallery
browser test" jobs of `.github/workflows/ci.yml`; the other files in `apps/guardian-ui/e2e` run only by hand.

A test that fails on master for a reason not yet fixed is marked with the
runner's own known-failure marker (`it.fails` in Vitest, `test.failing` in
Jest) and a one-line reason, and is listed in issue 2. It still runs: the
marker turns red the day the test starts passing, so the mark comes off with
the fix.

### Test Structure

```
tests/
├── unit/
│   ├── frame-analyzer.test.ts
│   ├── escalation.test.ts
│   ├── content-filter.test.ts
│   └── ...
└── integration/
    ├── api/
    │   ├── streams.test.ts
    │   ├── alerts.test.ts
    │   └── ...
    └── websocket.test.ts
```

### Writing Tests

```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FrameAnalyzer } from '../../src/lib/analysis/frame-analyzer';

describe('FrameAnalyzer', () => {
  let analyzer: FrameAnalyzer;

  beforeEach(() => {
    analyzer = new FrameAnalyzer();
  });

  it('should detect motion above threshold', async () => {
    const result = await analyzer.analyze({
      frameData: 'base64...',
      motionScore: 15,
      audioLevel: 5,
    });

    expect(result.concernLevel).toBe('medium');
  });

  it('should fallback to cloud when local fails', async () => {
    vi.spyOn(analyzer, 'analyzeLocal').mockRejectedValue(new Error('Ollama unavailable'));

    const result = await analyzer.analyze({ frameData: 'base64...' });

    expect(result.isCloudFallback).toBe(true);
  });
});
```

---

## Code Style

### TypeScript Guidelines

- Use strict mode (`"strict": true`)
- Prefer `interface` over `type` for object shapes
- Use descriptive variable names
- Document complex functions with JSDoc

```typescript
/**
 * Analyze a video frame for safety concerns.
 *
 * @param frame - Frame data with motion/audio context
 * @returns Analysis result with concern level and description
 */
export async function analyzeFrame(frame: FrameInput): Promise<AnalysisResult> {
  // Implementation
}
```

### API Route Guidelines

- Use Zod schemas for all input validation
- Use standardized error responses
- Scope all queries by `user_id` for multi-tenancy
- Include pagination for list endpoints

```typescript
// Good: Validated, scoped, paginated
router.get('/', validate(ListQuerySchema, 'query'), async (req, res) => {
  try {
    const db = await getSafeOSDatabase();
    const profileId = getProfileId(req);
    const { limit, offset } = req.query;

    const results = await db.all(
      'SELECT * FROM items WHERE user_id = ? LIMIT ? OFFSET ?',
      [profileId, limit, offset]
    );

    res.json({ results, pagination: { total, limit, offset, hasMore } });
  } catch (error) {
    console.error('Failed to list items:', error);
    internalError(res, 'Failed to list items');
  }
});
```

### Error Handling

Use the standardized error utilities in `src/api/utils/errors.ts`:

```typescript
import { notFound, unauthorized, internalError, badRequest } from '../utils/errors';

// Examples
unauthorized(res);                     // 401
notFound(res, 'Stream');              // 404: "Stream not found"
badRequest(res, 'Invalid date range'); // 400
internalError(res, 'Database error'); // 500
```

### Frontend Guidelines

- Use functional components with hooks
- Use Zustand for state management
- Use Tailwind CSS for styling. Type is the exception: words take their face, size, weight and line from the role classes below, never from Tailwind's type classes
- Ensure touch targets are at least 44x44px
- Support responsive breakpoints (mobile, tablet, desktop)

#### Type

Every page sets its words in the home page's type: two faces, two weights and one size for each job. Space Grotesk sets headings, the wordmark and figures read before their words; Inter sets everything else; JetBrains Mono sets code and nothing else. The weights are 400 and 700. Body text is 18 px on 28 px lines (20 on 30 from 1440 px), every other word 16 on 24, and nothing is set under 16 px but a block of code (15 px) and the watch chooser's option words under 360 px (15 px).

Each role is a class in `apps/guardian-ui/src/styles/type.css` that reads the `--type-*` and `--weight-*` tokens of `src/styles/design-system.css`. A size is CSS px at 1x, written size/line, at each width step:

| Role | Class | Face | Weight | Under 768 px | From 768 px | From 1024 px | From 1440 px |
|---|---|---|---|---|---|---|---|
| headline | `.type-headline` | Space Grotesk | 700 | 30/34 | 40/46 | 48/52 | 52/56 |
| part | `.type-part` | Space Grotesk | 700 | 26/32 | 30/36 | 32/40 | 36/44 |
| entry | `.type-entry` | Space Grotesk | 700 | 20/26 | 20/26 | 20/26 | 22/28 |
| group | `.type-group` | Space Grotesk | 700 | 16/24 | 16/24 | 16/24 | 16/24 |
| numeral | `.type-numeral` | Space Grotesk | 700 | 28/32 | 32/36 | 40/44 | 40/44 |
| wordmark | `.type-wordmark`, `.type-wordmark-second` | Space Grotesk | 700 over 400 | 16/18 | 16/18 | 16/18 | 18/20 |
| body | `.type-body` | Inter | 400 | 18/28 | 18/28 | 18/28 | 20/30 |
| word | `.type-word` | Inter | 400 | 16/24 | 16/24 | 16/24 | 16/24 |
| label | `.type-label` | Inter | 700 | 16/24 | 16/24 | 16/24 | 16/24 |
| key | `.type-key`, `.type-key-rest` | Inter | 700, 400 at rest | 16/24 | 16/24 | 16/24 | 16/24 |
| start key | `.type-start` | Inter | 700 | 18/24 | 18/24 | 18/24 | 18/24 |
| readout | `.type-readout` | Inter | 400 | 16/24 | 16/24 | 16/24 | 16/24 |
| code | `.type-code`, `pre` | JetBrains Mono | 400 | 15/24 | 15/24 | 15/24 | 15/24 |
| link | `.type-link` | Inter | 700 | the size and line of the words around it | | | |

An element takes the role of what it is for, never of its tag: a page's first heading is the headline; a part of a page (a document's section, the watch's "Watch for") a part; the title of one thing (a card, a list item, a question, a dialog) an entry; a short heading over a group of rows a group; a total read before its words a numeral. Every sentence a person reads is body, and so are the words of a field and of a checkbox's option. A caption, a hint, a meta line or a value beside a row's name is a word; an item's, a field's or a column's name and a badge's words are a label; the words of a key, a tab or an option are a key (`.type-key` on a solid key, the chosen option and the current view, `.type-key-rest` on an outlined key at rest and a waiting or inactive one; where a key's state picks its colours, the same condition picks its weight); a reading, a time, a count or an id is a readout, with tabular figures. Code in a sentence (`code`, `kbd`, `samp`) keeps the size of the words around it. Headings set balanced lines and sentences pretty ones. Case is the words' own: no rule sets capitals or spaces letters but the wordmark's and the home page's lockup line, and no word is slanted.

Words with no class of their own take a role from their tag where the tag names what they are for: a `button`, a `[role="tab"]`, a `[role="menuitem"]` and a `summary` are a key at rest (400), an `h1` is the headline, a `th` a label, a `td` a readout, and the words in an `input`, a `select` and a `textarea` are body. These defaults stand over the browser's and Tailwind's base styles and under any class, so a solid key, the chosen option and the current view still carry `.type-key`, and a button that holds a card's title carries the title's role. Every other element (`p`, `li`, `span`, `div`, `a`) reads as body by inheritance, which is right for a sentence; give it a role class when it is not one: an empty state's title is an entry, a link drawn as a key is a key. An element that holds only an icon takes no role.

The home page and the pages built in the look (`visitor.css`, `app.css`, `settings.css`, `watch.css`, `watch-for.css`, `setup.css`, `alert-pictures.css`, `history.css`) set the same roles through their own classes, which read the same tokens. A new page or part uses the role classes, or a class of its own that reads the tokens; it adds no size, weight, face, leading, tracking or case of its own.

The root's size is 100 per cent, so every role follows the browser's text size. **Larger text** (Settings, Look) adds `html.large-text`, which steps each role under 24 px one step up: body 20/30 (22/34 from 1440 px), word, label, key, readout and group 18/28, start key 20/28, entry 22/28 (24/30 from 1440 px) and code 17/26. The headline, a part, a numeral and the wordmark keep their sizes.

Four tests hold it:

- `tests/type-classes.test.ts` (Jest) reads every `.ts` and `.tsx` file under `src` and fails each Tailwind class that sets type (`text-xs` to `text-9xl`, `text-[…px]`, `font-medium`, `font-semibold`, `font-mono`, an arbitrary face, `leading-*`, `tracking-*`, `uppercase`, `italic` and the rest), naming its file, line and class. It reads the strings that can hold classes (string literals, a JSX attribute's among them, and template literals), never the words between JSX tags or a comment, so a hint that says "uppercase" is no class. Alignment, overflow and colour classes stay allowed. It also fails a key whose classes a condition picks (chosen or not, current or not, waiting or ready) while `type-key` stands in the fixed part of the class string: each branch names its weight, `type-key` or `type-key-rest`, with its colours.
- `tests/type-defaults.test.ts` (Jest) reads `type.css` and fails a tag default whose face, size, line or weight differs from its role's class, and one whose selector a class could not override.
- `tests/type-docs.test.ts` (Jest) reads the table above against `type.css` and the tokens, every class a row names (the key's rest class and the wordmark's second line among them), and fails a row whose face, weight or size differs from the code.
- `e2e/type-system.spec.ts` (Playwright, in CI's Lost & Found browser job) opens every page, each post of the blog and each use's page among them, at 320, 390, 768, 1280 and 1440 px (two phones and one width at each step of the sizes) in both looks, on a first visit and on a device that has been set up, and at 390 px with Larger text on. Once the page's words have settled, it reads the page again a few frames later until two reads agree, so a page caught as it changes (an old address that forwards from a page built in the look to one that is not) is judged at rest. It reads the computed face, weight, size and line height of every visible element with words of its own and of every text field, and fails one that matches none of the roles above at that width, naming the route, width, look, state, the element, its words and the values read. It also fails a style that sets capitals or spaces letters outside the wordmark, a `button`, a tab or a menu row whose own words read as a sentence (Inter 400 at the body's size), and a page wider than its viewport at 320 px, naming the elements that run past its edge. Two more checks read inside a page at 320 px, where a row can run past its card while the page stays inside its viewport: the Resend guide's rows of a badge and a heading hold their words, with Larger text and without, and QuickSettingsPanel's sensitivity readout holds "100%" in its box with Larger text (no page draws the panel, so the check reads the readout's classes from its source and sets them on a served page). A walk that fails uploads its screenshots and traces as the `type-walk-results` artifact. Five settings outside the table are allowed by name: the home's large lockup from 768 px (`.home-lockup`), the home diagram's stage names in Space Grotesk 700 at the body's size (`.home-diagram__label`), the caption under the home's recordings, whose letters close by 0.03 em at 352 px and under (`.home-run__caption`), the watch chooser's 15 px option words under 360 px (`.watch-for__option`) and the 16.25 px words of the pages built in the look at 340 px and under (`.app-shell--look` sets the word size token to 16.25 px there, and the walk reads that token on the element). A line height may differ from the role's by half a pixel, and body's may be 1.55 times its size, as the home's sentences set it (27.9 px on 18); a select's line is not read, since Chromium draws a select's words on its own line whatever the page sets.

---

## Database Migrations

Migrations are handled automatically in `src/db/index.ts`. To add a new migration:

1. Add SQL to the `migrations` array
2. Migrations run in order on startup
3. Each migration only runs once

```typescript
const migrations: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS new_table (
        id TEXT PRIMARY KEY,
        ...
      );
    `,
  },
];
```

---

## API Development

### Adding a New Route

1. Create route file in `src/api/routes/`
2. Add validation schemas in `src/api/schemas/`
3. Register route in `src/api/server.ts`
4. Write tests in `tests/integration/api/`

```typescript
// src/api/routes/example.ts
import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { ExampleSchema } from '../schemas';

export const exampleRoutes = Router();
exampleRoutes.use(requireAuth);

exampleRoutes.get('/', validate(ListExampleSchema, 'query'), async (req, res) => {
  // Implementation
});

// src/api/server.ts
import { exampleRoutes } from './routes/example';
app.use('/api/example', exampleRoutes);
```

### Adding Validation Schemas

```typescript
// src/api/schemas/index.ts
import { z } from 'zod';

export const ExampleQuerySchema = z.object({
  limit: z.coerce.number().min(1).max(100).default(50),
  offset: z.coerce.number().min(0).default(0),
  status: z.enum(['active', 'inactive']).optional(),
});
```

---

## Continuous Integration

Every pull request into `master` runs the five required CI jobs and the
required Pages build. Add the `pictures` label to run the browser walks,
account form pictures, Compose ports check and Pictures workflow. The
browser and capture jobs also run every Monday and on manual dispatch.
The five CI checks, Compose ports and the Pages build also run on master
pushes. Look-alikes, Phone and Dependencies have their own triggers.

| Workflow | Job | What it proves |
|---|---|---|
| `ci.yml` | Server type check and lint | `tsc --noEmit` on `src` has no errors; ESLint on `src` and `tests` has no errors (explicit `any` is reported as a warning) |
| `ci.yml` | Server tests | The Vitest suite passes and meets the coverage thresholds in `vitest.config.ts`; the coverage summary (`coverage-summary.json`, `lcov.info`) is uploaded as the `server-coverage` artifact |
| `ci.yml` | Server build | `npm run build` (`tsc`) compiles the server |
| `ci.yml` | Web app type check and lint | `tsc --noEmit` and `next lint` pass for `apps/guardian-ui` |
| `ci.yml` | Web app tests | The web app's Jest suite passes, and every animation named in `src/styles/*.css` and `src/app/**/*.css` has its `@keyframes` in the CSS the app ships (`apps/guardian-ui/scripts/css-animations.test.mjs`, with `node --test`), and the look-alike job's report counts one possible sighting a run, keeps the kitten's own out of the look-alikes' total and writes a row for every clip in every set (`apps/guardian-ui/scripts/lost-found-lookalikes.test.mjs`, with `node --test`). The job checks out the whole history: the sitemap test compares the day `src/lib/page-last-changed.ts` gives `/uses/`, the use pages and the home page with the UTC author day of the last commit that changed their files, merge commits left out (`git log`) |
| `ci.yml` | Web app Lost & Found browser test | In Chromium, on the static build: a subject enrolled from a striped picture is compared with the same stripes on the fake camera, and the sighting's saved alert keeps an Edge score above 0 (`apps/guardian-ui/e2e/lost-found-edge.spec.ts`); setup, the watch's pet meter and card, an alert's notification and full-screen pictures, the gallery and each page's title show no score, percentage or quality word, and a pet's count follows the pictures kept for it, and the FAQ's answer on how Lost and Found compares a pet's photos, the AI-models answer and the lead of the home's How it works read as written (`apps/guardian-ui/e2e/lost-found-words.spec.ts`); a sighting tops the alert list with the camera's picture, its box, the close-up and the pet's saved photo, repeats on its entry after the Cooldown Period, starts a new entry after 40 seconds out of view, opens large, lists in History beside an earlier version's frame with no score, keeps nothing with keeping off, sends a notification with no pet photo, and fills the pet's count and the gallery, where a delete reaches History too (`apps/guardian-ui/e2e/lost-found-sighting.spec.ts`); Monitor's Watch for offers Motion and sound and Lost and Found with the pet's photo, name, count and Change pet, No pet saved and Add a pet, Choose a pet, the comparison starting and stopping with the choice during a watch, setup and Monitor showing one choice, one row from 320 to 768 px, and axe finding nothing at 390 and 1280 px in both looks (`apps/guardian-ui/e2e/watch-for.spec.ts`, with axe-core from the dev dependencies); a press on the app header's GitHub mark, and then on the footer's GitHub link, during a watch on Monitor opens a new tab each time while the watch goes on with its camera live (`apps/guardian-ui/e2e/github-link-new-tab.spec.ts`); with Keep alert pictures off, People watches a canvas camera with two people in view and one allowed until its alert, which is saved with no frame and no thumbnail, nothing in local storage holds a picture, and History lists the alert with its time and count and no picture, at 390 and 1280 px, whose captures the job uploads as `people-keep-off-pictures` (`apps/guardian-ui/e2e/people-keep-pictures-off.spec.ts`) |
| `ci.yml` | Web app History and gallery browser test | In Chromium, on the static build, each test run once: the app header's brand and its Website link open the home page, each app page's own back link says Dashboard and opens it, with none on History and Help, and on a phone focus on Website goes to the brand when larger text folds Website away (`apps/guardian-ui/e2e/site-link.spec.ts`); History's first screen, Delete alert, the select state, Clear history by age, by what a Show choice lists and whole, and Delete all alert pictures each ask once and delete from every store the app keeps, which a reload confirms; under the reload notice every deleting key is inactive and names the notice; from 768 px a row's keys stand in one column of equal widths 8 px apart, and at 1280 px a People row's picture is a Motion row's size; the select bar's question gives focus back to its key; at 320 px under 200% text keys that do not fit start at the row's start, focus after a delete skips an inactive arrow key and the end of History clears the select bar; the select bar's words start where the rows do at 1280 and 1600 px; with a server of its own, History's three views start where its heading does at 768 and 1280 px; the page holds still behind a delete question (`apps/guardian-ui/e2e/history-delete.spec.ts`); People's gallery deletes an opened picture and all its pictures, its bar of ticked pictures stays one row with arrow keys at 320 px, and Lost and Found's gallery asks before Delete all, counting what a filter hides, and before a selection's delete, with its tick boxes in 44 px targets (`apps/guardian-ui/e2e/gallery-delete.spec.ts`); the footer's five Uses links, from any page, and the home page's five use cards each open their use's page under `/uses/`, which the export holds with the use's h1, and the sitemap lists `/uses/` and the five use pages (`apps/guardian-ui/e2e/use-pages.spec.ts`). Then, on the same build, Jest reads the exported HTML of `/uses/` and the five use pages (`apps/guardian-ui/tests/export/`, run with `SAFEOS_EXPORT=out`): one title with the searched phrase, short enough to show whole; one description of 160 characters or fewer; one h1; the canonical address on https://safeos.sh; a BreadcrumbList; the sitemap entry with its day; links from the footer, the home page's cards and `/uses/`; the lead as the first paragraph after the h1, naming the searched phrase; links to each use page from a post or an FAQ answer and from How it works, in words other than the use's name; and a neighbouring use in each page's Read more |
| `ci.yml` | Web app alert walk | In Chromium, on the static build, with a test camera whose picture keeps changing and a tone on the microphone (`apps/guardian-ui/e2e/alerts-repeat.spec.ts`): a continuing motion, pixel or sound event alerts again once the longer of its severity's cooldown and the Cooldown Period has passed, on its one card with "Repeated N times"; a rise to critical alerts at once; a picture that pauses for a moment now and then is one event; after Stop and Start, or with a detector turned off and on again, a new event alerts at once on a new card. Then, from the sample clip on Chromium's fake camera (its `.y4m` and `.wav` made with ffmpeg in the job) and from canvas cameras, with two workers, and its notification walks after them with one (`apps/guardian-ui/e2e/alert-pictures.spec.ts`): each alert's picture, box and close-up on its card, the live box, the opened picture with Show the box, Save picture and Delete picture, History's rows, Keep alert pictures with its notice, ages and Delete all pictures, the room rule, other tabs and profiles, the notification's picture, the privacy page's sentences, its table of what leaves this device read whole at 390 px with no sideways scroll, and `/third-party-notices.txt`, and setup's camera step carrying the notice's choice. Both specs skip under Firefox; the same step then checks Settings > Notifications in Firefox itself (`apps/guardian-ui/e2e/notification-picture-firefox.spec.ts`), where the notification's picture switch is inactive because Firefox shows a notification's words alone |
| `ci.yml` | Compose ports | `scripts/check-compose-ports.sh` resolves every compose file (overrides on top of each base, every profile on) with `docker compose config` and fails when a service other than the `caddy` proxy publishes a port on any address but loopback (`127.0.0.0/8`, `::1`) or uses host networking; the fixtures in `scripts/testdata/compose-ports` must be rejected or accepted as their folder names say |
| `deploy-pages.yml` | build | The static export builds in static mode (no API, no analytics ids). On `master` it then deploys GitHub Pages; this is the only workflow that deploys the site |
| `deploy-pages.yml` | Check the published home | After a master deployment, Chromium checks the live home at phone and desktop widths and compares served HTML and the recording inventory with the build, and plays every run |
| `deploy-pages.yml` | Tell IndexNow what changed | Master only, after the published home's check, and only when the build listed changed addresses: posts them to IndexNow (see "A new page in the sitemap and IndexNow" below). A refusal prints a warning and never fails the deploy |
| `release-notes.yml` | Post the release to the team's channel | After each master push whose Pages deploy succeeded: one message in the team's Discord releases channel says in plain words what went live, with a link to safeos.sh, tagging nobody (`scripts/release-notes.mjs`; see "Messages to the team's channels" below). A pull request's build posts nothing |
| `staff-posts.yml` | Tell the team's channel of new posts | After each master push whose Pages deploy succeeded and every 20 minutes: each blog post and guide the live sitemap lists for the first time goes to the team's Discord posts channel with its title and link, at most one message an hour, never twice (`scripts/staff-posts.mjs`; see "Messages to the team's channels" below). A failure is a warning and never fails the run |
| `docker-publish.yml` | Build & push | On `master`, builds and pushes `ghcr.io/<owner>/safeos-api` and `ghcr.io/<owner>/safeos-ui` for `linux/amd64` and `linux/arm64` (a 64-bit Raspberry Pi pulls the same tags). Also available by manual dispatch from `master`. Each platform builds on a runner of its own architecture (`ubuntu-24.04` and `ubuntu-24.04-arm`), with no QEMU emulation; on `master` the job "Build & push" of each image joins the two platforms' digests under the tags. This is the only workflow that publishes images |
| `pictures.yml` | Capture pictures | Screenshots of the web app (see below), with browser checks of the home page and the app's pages for the pull request's own build. A page with a recorded run is captured once each run shows a painted picture, a frame its video has presented or its loaded still, and the capture fails after 15 seconds without one (`apps/guardian-ui/scripts/painted-runs.mjs`). Each use page's first screen is captured again under reduced motion, down to its run's caption (`uses-<use>-still-<width>-<look>.png`); on the pull request's own build that fails when the nap, pet or elderly parent page's first picture of the Watching run is not its alert still. The same walk holds the public header to one row on the guides' index, a guide's page and the contact page at 320, 360, 390, 430, 480, 768, 1024 and 1280 px: no control off the screen, under 44 px tall or set under 13 px, and the links each width holds (`apps/guardian-ui/scripts/header-checks.mjs`). On that build it also opens How it works, the six technical posts, the FAQ, the blog's index, `/uses/`, the five use pages, `/guides/`, every guide's page and `/contact/` at 390 and 1280 px (the use pages, the guides and the contact page at 320 px too) in both looks and fails when a navigation row (the header's row, the page's trail, the links under an article) takes more than one row or a link in it wraps, when the page scrolls sideways, when a heading of the page's words is drawn in the other look's ink, when the served page lacks its canonical address or (except the blog's index) its one JSON-LD graph, or when a word reads under the readability rule: body text (headings and the words of paragraphs and list items) under 18 px or 12:1 against the colour behind it, any other word (links, code, captions, tables, the meta row, the trail, the diagrams' words, the search field's placeholder, a step's numeral) under 15 px or 7:1, a glyph such as the trail's separator under 4.5:1 (`apps/guardian-ui/scripts/article-checks.mjs`, results in `article-checks.json` in the `pictures` artifact) |
| `pictures.yml` | Capture the home page pictures | Makes stills from the sample clip through Chromium's fake camera, the sharing card and install pictures, and captures each alert picture state |
| `pictures.yml` | Record the home page runs | Runs only on a manual run with `record` set to true, never on a pull request or a push. Records Lost and Found's wide dark variant with each answer from the page 0.25 s late, which must hold its possible sighting 2.5 seconds, then records the app on the chosen ref and publishes the complete `home-runs` artifact |
| `pictures.yml` | Crop the use pages' cards | Crops each use page's shared-link card, a 1200 by 630 JPEG with no words in it, from the camera picture of its run's committed poster or the Wildlife capture, and `/uses/`'s card from the three side by side (`apps/guardian-ui/scripts/use-cards.mjs`), into the `use-cards` artifact; the files are committed under `apps/guardian-ui/public/uses/`. It records nothing |
| `pictures.yml` | Check the committed home runs | Checks the committed files and their hashes, source ancestry and available producer bytes; a change to a source the demos were recorded from does not fail it |

`measure.yml` (Measure) runs every Monday on `master` and by hand. It records how fast the watch,
the detection model and Lost & Found matching run in Chromium with the CPU
slowed, and a slow number does not fail it. See [Performance](./PERFORMANCE.md).

`lost-found-lookalikes.yml` (Look-alikes) is apart from these too: it runs
only when a file of Lost and Found's comparison or of the job itself changes,
on a pull request and on `master`, and by hand. Its one job, "Compare Lost and
Found with look-alikes", plays the kitten and six look-alike clips to the Lost
and Found watch and reports the possible sightings each raises. See
[Lost and Found and the look-alike clips](#lost-and-found-and-the-look-alike-clips).

`phone.yml` (Phone) is apart from these too: it runs on a pull request that
changes the workflow or `apps/guardian-ui/scripts/lost-found-phone.mjs`, and by
hand (`gh workflow run phone.yml -f ref=<branch>`). Its one job, "Lost and Found
on a phone", starts an Android 13 emulator with 2 GB of memory
(`reactivecircus/android-emulator-runner`), serves the static build to it
through `adb reverse` and drives the phone's own Chrome for Android (Chrome
109) with Playwright's Android API. Chrome's fake camera and microphone read
the home page's sample clip. The walk waits for Android's first boot to end
(BOOT_COMPLETED posted, every broadcast queue idle, the one-minute load under 8,
240 s at most) before Chrome starts, enrols "Toffee" with the example's three
photos and watches for 85 s. It passes when the watch raises a possible sighting
and starts its alert sound, with the camera live at the end. The
`lost-found-phone` artifact holds the phone's screen recording, with the
sighting's card brought into view, a picture of the page, the result
(`lost-found-phone.json`: the phone, its Android and Chrome versions, the
counts, and a memory reading of the phone, Chrome's processes and the page every
5 s), the phone's log, Android's reasons for any Chrome process that ended and
its memory reports. An emulated phone runs Chrome for Android's own code, not a
phone's camera or its speed.

The star count beside the public header's GitHub link is read when the site is
built, never by a visitor's browser. Before the build, `deploy-pages.yml` and
`pictures.yml` run `apps/guardian-ui/scripts/read-github-stars.mjs`. It asks
GitHub's REST API for the repository once
([Get a repository](https://docs.github.com/en/rest/repos/repos#get-a-repository),
the field `stargazers_count`) and appends `NEXT_PUBLIC_GITHUB_STARS` and
`NEXT_PUBLIC_GITHUB_STARS_DATE` to the job's environment; the build writes them
into every page (`apps/guardian-ui/src/lib/github-stars.ts`). The script needs
no token. The workflows give it the run's own read-only token, because GitHub
counts a request without one against the runner's address, at 60 requests an
hour ([Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)).
When GitHub does not answer within ten seconds, answers with an error, or
answers with anything but a whole number above zero, the script prints a
warning, writes nothing and ends with success: the pages then show the link's
word alone. To see a count in a local build, set the two values yourself, for
example `NEXT_PUBLIC_GITHUB_STARS=58 NEXT_PUBLIC_GITHUB_STARS_DATE=2026-11-18 npm run build`.

`deps.yml` (Dependencies) is apart from these as well: it runs when a
`package.json`, a `package-lock.json` or the workflow itself changes, on a pull
request and on `master`, and every Monday at 06:17 UTC. See
[Dependencies](#dependencies).

Concurrency: a newer push to a pull request cancels that pull request's older
runs, and a pull request never cancels a run on `master`. On `master`, every
commit's checks run to the end (each run has its own group). The Pages deploy
and the image publish run one at a time and a running one is never cancelled;
while one runs, only the newest waiting one is kept, so when several commits
land at once the site and the `latest` images go straight to the newest. The
Dependencies workflow's runs on `master` and its weekly run share one group in
the same way.

### Dependencies

The server (the repository root) and the web app (`apps/guardian-ui`) each
install from a committed `package-lock.json`. `deps.yml` checks them:

| Job | Runs | What it proves |
|---|---|---|
| Lockfiles | On a pull request | Each committed `package-lock.json` is what npm resolves from its `package.json`. On Node 20 the job runs `npm install --package-lock-only --ignore-scripts` in both folders (the root with `--legacy-peer-deps`), uploads the two results as the artifact `lockfiles`, and fails when either differs from the committed file or the committed file is missing. It installs nothing and runs no package's script |
| Dependency audit (root) | On a pull request, on `master` and every Monday | `npm audit --audit-level=high` on the root's committed lockfile finds no advisory rated high or critical, in the packages the server runs and in the ones its tests and tools use. It prints advisories rated moderate or low and they do not fail it |
| Dependency audit (apps/guardian-ui) | On a pull request, on `master` and every Monday | The same check on the web app's committed lockfile, in the packages the site ships and in the ones its build, tests and tools use |

A lockfile is changed by committing the Lockfiles job's files, never by a
resolve on a developer's machine, so every lockfile comes from the same npm on
the same Node. To change a dependency:

1. Edit the `package.json` (the root's or `apps/guardian-ui`'s) and push.
2. Lockfiles fails and names its artifact. Download it to a folder outside the
   clone: `gh run download <run id> -n lockfiles -D <folder>`.
3. Copy `<folder>/package-lock.json` and
   `<folder>/apps/guardian-ui/package-lock.json` over the committed files, read
   the diff (`git diff --stat`, and the versions of the packages that changed),
   commit and push. Lockfiles passes on that commit.

The audit runs every Monday because an advisory can be published against a
lockfile that has not changed. When it fails, raise the package in
`package.json` to a version the advisory names as patched and take the lockfile
from the Lockfiles job. When the package comes in through another package that
has no release with the patched version, give it one with an
[`overrides`](https://docs.npmjs.com/cli/v10/configuring-npm/package-json#overrides)
entry in the root `package.json`. The root holds one: `engine.io-client` 6.6.8,
which `socket.io-client` brings in, asks for `ws` ~8.21.0, and
[GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) is
patched in `ws` 8.23.0, so the override gives it the root's own `ws`. The web
app holds four, each for a package that a parent pins below its patched
release: `postcss` (Next.js 15 pins 8.4.31; the override gives it the app's own
`postcss`), `protobufjs` (`onnx-proto` asks for 6.x), `sharp`
(`@xenova/transformers` asks for 0.32) and `tar` (the Capacitor CLI 5 asks for
6.x). The Capacitor CLI 5 reads a default export that `tar` 7 and 8 do not
have, so its `cap add`, `cap sync`, `cap update` and `cap migrate` cannot
unpack their templates with the patched `tar`; nothing in this repository runs
them.

npm 10 keeps a package that the committed lockfile already holds when an
override for it is added, so the Lockfiles job's result would carry the old
version. Delete that folder's `package-lock.json` in the push that adds or
changes an override: the job then resolves every package afresh, and the diff
shows any other package that moved to a newer release.

### A new page in the sitemap and IndexNow

A use page comes from the uses registry, `apps/guardian-ui/src/lib/uses.ts`,
and its words from `apps/guardian-ui/src/lib/use-words.ts`. The sitemap
(`apps/guardian-ui/src/app/sitemap.ts`) lists `/uses/` and every use in the
registry, so a new entry there is in the sitemap at the next build. Each
address gives the day `apps/guardian-ui/src/lib/page-last-changed.ts` holds for
it as its `<lastmod>`: the use pages share `USES_LAST_CHANGED`. Change that day
in the commit that changes a use page's words, its registry entry or its route,
to that commit's UTC day. The home page shows the use cards, so a change to
`use-words.ts` or `uses.ts` moves the home page's day (`'/'`) too; a change
inside `src/app/uses/` alone does not. `tests/sitemap-articles.test.ts` fails
when a day and the history disagree. It reads the author day of the last
commit that changed the files, merge commits left out, so a merge or a rebase
on a later day keeps the day; a squash merge would make a new commit on the
day of the merge, so these pull requests merge with a merge commit. A new use also needs its card
(`public/uses/<slug>-card.jpg`, from the Pictures workflow's `use-cards`
artifact; `/uses/` has its own, `public/uses/uses-card.jpg`) and its searched phrase in `tests/export/use-pages-export.test.ts`.

Search engines hear about the change in two ways. Google reads the sitemap that
`robots.txt` names and takes a sitemap through Search Console; it retired its sitemap ping, which
answers 404
([Google, June 2023](https://developers.google.com/search/blog/2023/06/sitemaps-lastmod-ping)).
For the engines that take IndexNow (Bing, Yandex, Naver, Seznam, Yep and the
others on [its list](https://www.indexnow.org/searchengines.json)), the master
deploy's build job runs `apps/guardian-ui/scripts/indexnow-urls.mjs` before the
deploy replaces the live sitemap. It lists each address whose `<lastmod>` is
new or changed, and each address the new sitemap drops. After the deploy and
the published home's check, the job "Tell IndexNow what changed" runs
`apps/guardian-ui/scripts/indexnow-ping.mjs`: it waits for the live site to
serve the key file, then posts that one list to
`https://api.indexnow.org/indexnow`
([protocol](https://www.indexnow.org/documentation),
[FAQ](https://www.indexnow.org/faq)). Every address sent counts toward the
site's crawl quota, so an unchanged page is never sent. The key is the
32-character file `apps/guardian-ui/public/<key>.txt`, whose text is its own
name; it is public by design, since a search engine reads it from the site.

What IndexNow does not hear, and why:
- A page changed twice in one UTC day keeps its sitemap day, so the second
  deploy that day lists nothing new for it. The list follows the sitemap.
- When the live sitemap cannot be read (three tries, 30 seconds each, ten
  seconds apart), or answers with no `<url>` entry, the build lists nothing
  and warns. Sending every address
  on a guess would spend the site's crawl quota.
- When the published home's check fails, the ping does not run: a deploy that
  failed its check is not announced. The next deploy compares with the sitemap
  that deploy published, so those addresses reach search engines through the
  sitemap alone.

### Messages to the team's channels

Two workflows tell the team's Discord channels what safeos.sh publishes. Both
read the live site, never a visitor's data, and no message tags anyone
(`allowed_mentions` with an empty `parse` list). safeos.sh has no accounts and
no newsletter, so there is no sign-up message.

**Releases.** `release-notes.yml` runs after "Deploy SafeOS Guardian to GitHub
Pages" completes. For a master push whose deploy succeeded (build, deploy and
the published home's check), `scripts/release-notes.mjs` waits for
`https://safeos.sh/` to answer, reads the pull requests merged since the last
announced commit, asks for a short summary in plain words through AgentOS
(the message lists the pull request titles when that call fails) and posts it
with a link to the site. The ref `refs/release-notes/last-announced` holds the
last announced commit; the first run records the live commit and posts
nothing. A cancelled or failed deploy posts nothing, and the next deploy that
succeeds covers its commits. Secrets: `DISCORD_RELEASES_WEBHOOK_URL` (unset:
nothing is posted) and `RELEASE_NOTES_OPENAI_API_KEY`. A run by hand with
`head=<sha>` writes the message to the run's summary and posts nothing;
`-f base=<sha> -f dry_run=false` posts a range again.

**New posts.** `staff-posts.yml` runs after the same deploys and every 20
minutes.
`scripts/staff-posts.mjs` reads `https://safeos.sh/sitemap.xml`; each address
under `/blog/<slug>/` and `/guides/<slug>/` is a post (the index pages and the
use pages are not). A post not told before goes to the posts channel with its
page's `og:title` and its link:

```
**New guide**
[Use several old phones as cameras at the same time](https://safeos.sh/guides/several-phones/) · safeos.sh
```

Several at once are one message, `**3 new posts**` and a line each, ten at
most; the rest wait for the next message. The rules:
- What was told is kept in `told.json` on the ref `refs/staff-feed/posts`: the
  told addresses and the time of the last message. The job pushes it with its
  own token, and a push that is not a fast-forward is refused, so a post is
  claimed by one run only.
- The first run marks every post the sitemap lists as told and sends nothing.
- At most one message an hour. A post found within the hour waits for the
  first run after the hour is up.
- A post whose page does not answer yet waits for a later run.
- Before it claims a post, the job looks at the webhook: one Discord says is
  gone (401, 403 or 404) sends and records nothing.
- The posts are marked told before the message is sent. A message Discord
  refuses (a 4xx answer), or one that never reached it, is taken back (the
  give-back is pushed up to four times) and goes out an hour later (the
  refusal counts as the hour's try). A message whose answer is lost on the
  way back, or is a server or gateway error (5xx), stays told, and the run's
  warning names its posts: check the channel, and post by hand any that is
  missing. The posts of a run cut between its claim and its message stay told
  too. Each may have been posted, and a post is never told twice.
- An unreadable sitemap or record sends nothing and changes nothing. Every
  failure is a warning naming its kind; no line holds the webhook address.

Secret: `DISCORD_POSTS_WEBHOOK_URL` (unset: nothing is read, recorded or
sent). A run by hand is a dry run that writes the message to the run's
summary; `-f dry_run=false` makes it a real run. The tests are
`tests/scripts/staff-posts.test.ts`, on the script's real path (a local site
and Discord over HTTP, and a bare repository for the record), and
`tests/scripts/release-notes.test.ts`.

### Pictures

`pictures.yml` builds the static site, serves it inside the job, opens each
route in Chromium with Playwright at 390, 820, 1280 and 1920 pixels wide (one
width for each layout), in the light and the dark look, and uploads the
full-page PNG files as the run's `pictures` artifact
(`<route>-<width>-<look>.png`).

Pull-request picture runs also capture the base commit with the same routes,
widths and looks. The `pictures` artifact contains the proposed change and
`pictures-before` contains the base, so visible changes can be compared without
a separate manual workflow run. Camera-dependent and authenticated states still
need to be identified separately in the pull request. The
`monitoring-pictures-before` and `monitoring-pictures-after` artifacts show
the same Wildlife movement control, Picture change alert, People picture
count, detection pitch settings, watch audio settings and spoken alert
settings, with an online voice and with no voice, at 390 px in dark and
1280 px in light. A route the base commit's
build answers 404 for, and whose page the base commit lacks (a page the pull
request adds), is logged as `not in the base build: <route>` and skipped in the
base capture, not failed (`apps/guardian-ui/scripts/base-routes.mjs`). A 404 for
a page the base commit holds fails, as does any 404 in the pull request's own
capture or in a run without `PICTURE_VERSION`.

When `/setup/` is among the routes, both versions also capture setup with the
camera refused (`setup-camera-refused-<width>-<look>.png`): the two-step setup
names the block on its first step, the earlier six-step setup on its camera step
after a request. Both versions also capture the page setup's last key opens
from `/setup/?next=lost-found` and `/setup/?next=monitor` (setup's addresses
for Lost and Found and for Motion and sound) at 390 and 1280 px in both looks
(`setup-end-<way>-<width>-<look>.png`), and step 2 with that key before it is
pressed (`setup-key-<way>-<width>-<look>.png`). For the pull request's own build the job **Walk setup** walks
setup's two steps (`apps/guardian-ui/scripts/setup-checks.mjs` runs the setup
walks of `apps/guardian-ui/scripts/app-checks.mjs`): each state of the camera
(allowed, blocked before and after a press, the question closed, refused with
its permission unread, in use, missing, a saved camera gone, no camera request in
the browser, stopped), focus once the camera opens from a key in step 2's
picture and focus left where a click on the page's words put it while the camera
asks, one press of Back on step 1 after step 2's entry is reloaded or reached
by the browser's back button, each of
the five answers and its words, the last key to the dashboard from every way's
row with the dashboard's line naming that way, a device whose setup is done sent
on from a way's row to the dashboard, the dashboard's line and key after a lost
pet with and without a saved pet, a run again, storage refused, offline, the
layouts at every width, sizes and contrast against the readable look's figures,
and the pictures the look is judged on. The camera in these walks is a stand-in
that draws a changing picture with a quiet track or noise, and one walk uses
Chromium's own fake camera and microphone. A finding fails the run.

When `/dashboard/` is captured, both versions also capture the dashboard after
setup (`dashboard-setup-<width>-<look>.png`), and the pull request's own build
checks that each of the four ways to watch opens its page. For the pull
request's own build the script also walks the app's pages
(`apps/guardian-ui/scripts/app-checks.mjs`): the header, the phone bar and the
footer at every width from 320 px, each page with scripts off and with its
script held, the dashboard in each state (before setup, the camera blocked or
in use, the camera blocked with A lost pet chosen and no pet saved, notifications blocked or not asked, a second tab, alerts new, the
stores held, a private window) at every width with its first screen counted,
sizes and contrast against the readable look's figures, the old addresses and
the offline page, and Settings: the list of settings pages with each row's
value and axe on the settings parts, its first screen counted with each of its
rows whole above the phone bar, Lost and Found's pet, quiet hours read by the
page's clock, a server's rows and Your own server's page, the alert volume's
knob, filled track and edged empty track read from its pixels on the page's own
ground, a browser that
refuses storage, the focus order clear of the app's header and the phone bar,
larger text, the list's values offline, every control
of `apps/guardian-ui/scripts/settings-inventory.json` changed and read back from
its store, and the clears pressed on Data on this device. A settings walk fails
on any browser confirm box. The camera in these walks is a stand-in that draws a
changing picture, and the browser's answers for the camera and notifications
are given by the script. A finding fails the run.

- On a pull request: add the label `pictures`. It runs on the labelling and on
  every later push to that pull request, for the routes in `DEFAULT_ROUTES`
  (home, How it works, `/uses/` and the five use pages, monitoring, setup,
  dashboard, history, settings, Data on this device, Alert sounds,
  notifications, models, nap, admin, privacy, FAQ and help).
- Every Monday: captures the default routes on `master`.
- By hand: Actions, Pictures, Run workflow. Give a branch, tag or commit and the
  routes separated by spaces (for example `/ /about/ /faq/`).
- The capture script is `apps/guardian-ui/scripts/capture-pictures.mjs`; with
  the export served locally it runs as
  `node scripts/capture-pictures.mjs http://127.0.0.1:4173 pictures / /monitor/`.

Download the artifact from the run's summary page, or with
`gh run download <run id> -n pictures`.

When the route list includes `/`, both builds capture the first visit at
390 × 844 and 1440 × 900 in both looks at a device scale of 2. The proposed
build also captures the HTML diagram, the expanded Lost and Found card, the
device steps, the uses and the closing section. The device pictures include
the full server section. On the proposed build only, full-page home captures
wait for the QR image to decode and check the resulting pixels for the QR code
in both looks; the base build and the local command above take the page as it
stands.

The walk in `apps/guardian-ui/scripts/home-checks.mjs` checks the playable hero,
poster placement and the header and Menu, native disclosure grouping, QR,
and the anchored sections before and after setup. Fresh browsers follow the
lost-pet and wildlife links through setup's two steps and open the chosen way
without a camera. The first visit checks that requests stay on the site's
origin and records any camera, microphone or notification permission
requests. The starting page and disclosures also have offline and script-off
coverage.

The walk pairs the screenshot PNGs with CSS word ranges. It opens each
disclosure in turn to measure its text and the privacy link. The CI step
requires the ranges whenever the route list includes `/`. It runs
`python3 -I scripts/contrast-sample.py` with Pillow to measure stroke
contrast from the same 2× pixels and verify font sizes, glyphs and edges.
The `pictures` artifact includes `home-readability.json` with the named
ranges, measured ratios, sizes and any failures. For the runs, the walk
projects each recorded word onto the visible poster and samples both looks
at 320, 390, 768, 1024, 1280 and 1440 px. A poster word must display at
least 14 CSS px with 7:1 contrast on the captured page. Each player's title
is sampled on the page's own picture at 390 and 1440 px, and a title whose
letters are missing from it fails.

The Pages build hashes `out/index.html`. After the master Pages deploy,
`apps/guardian-ui/scripts/check-published-home.mjs` opens
[the published home](https://safeos.sh/) with service workers blocked. It
compares the HTML with the build hash and the manifest with the checkout.
It checks delivered sizes and hashes for every file, plays every run at
phone and desktop widths, then follows the technical link and opens setup.
It retries stale responses using a fresh context for each attempt.

The control names below are reserved for a future measurement decision.
The home loads no analytics library and sends no events.

| Event | Properties |
| --- | --- |
| `how_card_opened` | `card` is `motion`, `sound`, `people_animals`, `lost_found`, `offline` or `storage` |
| `use_start_clicked` | `use` is `baby_nap`, `pet_out`, `elderly_parent`, `lost_pet` or `wildlife` |
| `start_setup_clicked`, `open_dashboard_clicked` | `placement` is the hero, header, Menu, closing or footer |
| `setup_again_clicked`, `menu_opened` | No properties |
| `demo_run_viewed` | `run` and `state` from the manifest |
| `demo_runs_paused`, `demo_runs_played` | `run` from the manifest |
| `look_switched` | `to` is `dark` or `light` |
| `nav_link_clicked`, `footer_link_clicked`, `outbound_link_clicked` | `target` and `placement` describe the link and where it was pressed |

It then walks what every public page shares
(`apps/guardian-ui/scripts/public-chrome-checks.mjs`): the row's links at 820,
1024, 1280, 1440 and 1920 pixels with GitHub and its star count; a row that
runs short, which gives up GitHub first, then Privacy; every request each
public page and each app page makes for ten seconds, none of it to another
host; the keys of every public page; the footer's makers and About's part on
who builds SafeOS. For the key sheet it lays the four kinds of key out on a
public page with the site's own stylesheet, pictures each at rest, under the
pointer, focused, pressed and inactive in both looks, measures its label, edge,
ring and glyph from the picture's pixels, and saves the pictures side by side
as `keys-sheet-<look>.png`. Both versions of a pull request also capture the
public header and footer on their own (`site-header-<width>-<look>.png`,
`site-footer-<width>-<look>.png`), the open Menu at 390 pixels
(`site-menu-390-<look>.png`) and About's part
(`about-builders-<width>-<look>.png`), so the two read side by side.

#### Recordings on the home page

The demos the home page plays are recorded once and committed under
`apps/guardian-ui/public/home/runs/`. CI never records them: the Pictures job
**Record the home page runs** runs only when someone starts Pictures by hand
with `record` set to true, and no check fails because a page or script the
demos were recorded from has changed since. Record them again only when what
they show should change (see "Recording the demos again" below).

The job builds the app and runs
`apps/guardian-ui/scripts/home-runs.mjs`. It records the two runs the home
page plays, in the page's order: Lost and Found, then Watching. The use pages
play the same files, one run a page (`apps/guardian-ui/src/components/uses/UseRun.tsx`):
Watching on the nap, pet and elderly parent pages, Lost and Found on the lost
pet page. The wildlife page has no recorded run; it shows a still of the
Wildlife page's camera picture while it watches the sample clip, from the
Measure workflow's Wildlife probe (`wildlife-cat-2.png` of Measure run
46401778852 on `5888e27`, cropped to the camera picture below its LIVE mark,
798 by 388 pixels, so it holds no words), committed as
`apps/guardian-ui/public/uses/wildlife-sighting.jpg`.
Lost and Found enrols "Toffee"
through `/lost-found/` from photo 1 alone (`public/home/lost-found/photo-1.jpg`,
a photo taken on another day; photos 2 and 3 are stills from the recording the
clip comes from, so the run never enrols them) and opens the watch from the
page's Start Monitoring. Before the recording it opens the fake camera and
microphone once and closes them, so the browser's capture service runs when
Start watching is pressed. The page notes the press and the moment the frame
shows the live picture, which must come by 3.5 seconds into the run; a
variant whose camera starts later is recorded again, at
most twice. Its failure gives the camera's time from the press and the
press's time in the run. It
holds Watch for with Toffee's one saved photo for
two seconds, then presses Start watching, and the watch compares the sample
clip at the app's default Lost and Found settings. The possible sighting must
arrive before five seconds; from five seconds the run holds its entry, the
camera's picture beside the saved photo, through the end of the nine-second run.
The watch compares the camera's frames on the page's main thread, and on a slow
runner a call from the recorder waits there behind a comparison, so one call,
made before the possible sighting, leaves the steps from the sighting to the
held entry to the page: it waits for the entry's pictures, decodes them and
waits for five seconds itself, then in one task brings the entry into view in
one jump, settles it and reads its parts and words. The hold counts from the
first frame of the last unbroken run of frames recorded after that task that
show what the run's last frame shows, cut to the crop, within 12 grey levels
on average at 160 by 100 pixels:
the camera's own frames are drawn apart from the page's, so a frame recorded
just after the task can still show the camera where the entry comes, and it
does not count. The frames it reads are those recorded by the end of the run,
once their files are written; a frame that comes in while they are written is
not among them. That frame must come by 6.5 seconds, and the entry's close-up
and camera's picture must be in by then; a run that misses either fails with
the time of each step, from the press of Start watching to that frame or to
each picture that came, and each run writes the same times to the job's log.
Before the
runs, the job records the wide dark variant once with each answer the page
gives the recorder 0.25 seconds late from the live picture on
(`HOME_RUN_LATE_ANSWERS`, which writes no manifest), as answers come on a slow
runner, and that run must keep the same times. The delay is 0 or whole
milliseconds from 0.001 to 2147483.647 seconds, the delays a Node timer waits
as it is given. On a slow runner the
comparison itself held the main thread for 3.7 of the 5.1 seconds from the
press to the hold, 3.2 seconds of it in two colour reads, the colour histogram,
which made a string key for each pixel, and the dominant colours, which made an
object for each; the entry's pictures are saved in steps that each wait behind
a comparison, and they were not in by 6.5 seconds. The watch's grids count into typed arrays and make no string or object for a
pixel, and the clustering stops at the round that leaves its centroids as
they were. Histogram requests above 4,096 grid cells store only the buckets
the image uses. Their channel lookups preserve level numbers above 255.
`tests/colour-reads-same.test.ts` holds their answers to those of the
per-pixel reads they replaced, kept in the test as they were, and holds a
320 by 240 frame's reads to at most a quarter of those reads' time. The entry's pictures are two
JPEGs the page encodes from a canvas. On the page's main thread Chromium
encodes such a JPEG in the thread's idle time and starts it at once only when
no idle time has come in one second; on a slow runner the comparison left so
little idle time that the pictures came 2.2 seconds after the page asked for
them. The recorder's browser (`launchSampleDevice` in
`scripts/home-run-seed.mjs`) runs with `NoIdleEncodingForWebTests`, the
setting Chromium's own web tests use, which encodes them on a worker thread,
and before each Lost and Found run the page encodes a 640 by 480 JPEG while
it is kept busy with no idle time: one that takes a second or more fails the
run. Its Motion
starts at its least sensitive setting and its microphone hears silence, so no
other alert joins the entry; a run with any other alert fails. The recorder hands the page
the files the run's `photos` name and nothing else, reads each file once and gives the file
input those bytes; the run's entry in `runs.json` lists them as `enrolled`, each with the
SHA-256 of the bytes handed over. Watching shows the kitten facing the camera
and walking past it. Motion crosses its line and the watch scrolls to the
alert and its saved picture for at least 2.5 seconds.
The producer captures native frames and encodes silent MP4s and WebP posters, with AVIF
alternatives when available. It records the source commit, run URL, clip
credits, visible words, recording positions and file hashes in `runs.json`.

For Watching it also saves an alert still for each size and look,
`watching-<size>-<look>-alert.webp` beside the run's files, the same size as
the run's video. It shows the Motion meter past its line with the new alert
and its picture under it, with as much of the camera picture above the meters
as the crop leaves (26 CSS px in the square crop and 64 in the wide one, in
the committed stills). The wide crop holds the whole entry with its keys; the
square one ends under the entry's picture. The run's hold
brings Alerts to the crop's top, so the meter and the alert never share one
of its frames. The still comes from a short take of its own, after the run's
four variants: a new context at the variant's size, look and crop, with no
screencast, so the run, its hold and their checks stay as they are. In the
take the alert list stands straight under the camera and its meters, with
Stop watching and the camera menu after it. Once the motion alert from the
walk shows its picture while Motion is over its line, the page brings the
meters and the alert into the crop, settles it so that no word or key is cut
at its edges, and the recorder takes a DevTools screenshot. A take in which
Motion falls under its line before the screenshot is taken again, twice at
most. The variant's entry in `runs.json` names the still under `alert` with
its file, the clip's time and the Motion reading at that moment and the words
it shows; the run's `alertDescription` says in words what the still shows.
The use pages show the still before the run plays and after its two passes,
with `alertDescription` as its text; the home page shows the posters.

The home page plays the square recordings at every width. Its two players
stand side by side from 768 px, where a player is at most about 470 px wide,
and the wide recordings need a 560 px frame (Lost and Found) and a 672 px
frame (Watching) for their smallest words to show at 14 px. A use page's
run plays the wide recording from 1280 px, where its frame is about 730 px
wide, and the square one below that (Lost and Found's page plays the square
one at every width). The recorder
makes both sizes. The square crop starts at a 390 px source view. Given its smallest label size
`s` in CSS px, recapture at the largest even width up to `288 * s / 14`
when the 288 px home box would display a label under 14 px. The source
viewport must remain at least 320 px. The even width gives H.264 even
dimensions at 3×. The wide recordings and posters are 1920 by 1200 native
pixels. Watching crops a 768 by 480 CSS pixel window below the app header
in a 768 by 548 viewport at 2.5×. Lost and Found crops a 640 by 400 window below the app header
in a 640 by 640 viewport at 3×, so its entry's words show a fifth larger in
the home's frame than a 768 px window would show them; in it the entry sets
the camera's picture beside the pair of pictures and the words, while the
square crop holds the close-up and the saved photo with the question under
them. The square crop cannot hold the whole camera frame with the meters under
it, so from the press of Start watching to the hold at five seconds the page
moves up, before each paint, by the fewest pixels that keep the pet's row,
"Comparing with Toffee’s photos", whole above the crop's foot; the camera's
picture gives up its top. A Lost and Found recording that cuts a word at the
crop's edges when the camera's live picture comes fails.

The home's hero shows both demos at once, each in its own player: Lost and
Found, then Watching. Under 768 px the players stack, Lost and Found on top;
from 768 px they stand side by side, Lost and Found on the left, under the
words and the start key; from 1280 px they stand beside the words. Each player
plays its own recording, muted and looping, once a quarter of it is in view
and the page shows, and holds its frame otherwise. Its Play example or Pause
key sits at the top left of its frame (44 px or more), above the recording and
never over it. "Play example" is named with its words whole, then the
example it plays ("Play example: Lost and Found", "Play example: Watching"),
so a person who says the words on the key reaches it; "Pause" is named for
the run ("Pause Watching"). Every corner
of both recordings shows words in some frame (Lost and Found's "Watch for" and
"Mute alerts" in its first two seconds, Watching's "Alerts" from its alert on,
words at both feet), and the recorder keeps the word boxes of the held moment
alone, so the key stands outside the recording's box
(`.home-run__screen`, square) rather than over a spot that one poster leaves
clear. Under reduced motion, Save-Data, 2g and slow-2g each player shows
its poster and plays only on its key. A recording that does not load keeps its
picture and says so under its frame; its key loads it again.

Under each frame the player's title stands on the left and its start call
at the frame's right edge: "Lost and Found" with "Watch for your lost pet",
"Watching" with "Start watching". Each stays on one line. When the row is too
short for both, as for Lost and Found at 320, 360, 768, 1280 and 1440 px, the
call stands on the line under its title, still at the right edge. Each of those
lines is 44 px tall, and side by side the two players share their rows (a
subgrid of the pair), so the titles stand level and the captions stand level.
The caption follows; each poster and video is named by what its poster shows
(`HOME_RUN_ALT` in `src/lib/home-runs.ts`), apart from the caption. The
sentence "To get an alert when a person or one of 10 kinds of animal comes
into view, set up People or Wildlife." with its two links sits once, under
both players. Each call opens the dashboard, the app's hub, with its way:
`/dashboard/?way=lost-found`, `/dashboard/?way=monitor`,
`/dashboard/?way=security` and `/dashboard/?way=wildlife` (`startHref` in
`src/lib/app-routes.ts`), in the served HTML and the same on every device.
The use cards' and use pages' keys do the same, in the same words on every
device (`UseStartLink`), and the three for Motion and sound also name their
answer (`&use=baby`, `&use=pet`, `&use=elderly`). The dashboard takes the query
out of the address as it opens, with no reload, and remembers the way for its
Start watching (`takeStartWay` in `src/lib/start-watch.ts`; a refused write
is held for the visit). A named use waits in the tab's session storage until
a press records it, so a reload before the press keeps it, and a call that
names no use clears it. Its line names the way on every device.
On a device whose setup is not done its key also reads Start watching and
does setup's camera step there (`src/components/dashboard/FirstStart.tsx`):
it asks for the camera and the microphone with setup's own request, saves
setup with the answer that fits the way (A lost pet for Lost and Found; the
named use, else the device's use, else An empty place for People and
Wildlife and A pet for Motion and sound), then starts the way as Start
watching does on a set-up device. A refusal or a camera that does not start
says setup's sentence for it, the key reads Try again, and Open setup opens
`/setup/?next=<way>`. A second press while the browser asks is let go.
Under the statement it says where the picture goes, as setup's camera step
does (`src/lib/picture-line.ts`), and, when the answer it records is A baby
or An elderly relative, what setup says with that answer (`UseSafety` in
`src/components/setup/UseChoice.tsx`): for A baby its statement with the
safe-sleep and cord guidance, for An elderly relative the line on asking
another adult. Setup stays at `/setup/` and ends on the dashboard.

The pull request's capture walks the players (`scripts/home-run-checks.mjs`):
both play at once on a desktop screen and one player's key pauses that player
alone; at 320, 360, 390, 430, 480, 768, 820, 1024, 1280, 1440 and 1920 px the
players stack or stand side by side in the runs' order, each key is a 44 px
key inside its frame and clear of the recording's square, each title and each
call is one line (its words at most 1.6 times its line-height tall), each call
stands on its title's row or on the line under it at the frame's right edge,
side by side the titles and the captions stand level,
nothing in the players is under 14 px and the page does not scroll sideways
(every one of these is read at a width before that width fails, and the
failure names each that did not hold);
with the text at 200 per cent each call stands on its title's row or under it; the
viewport and a hidden page hold playback; a press, Enter and a tap do what the
key reads; each recording loops; reduced motion, Save-Data, 2g and slow-2g
load no recording before Play; a failed recording or poster keeps the frame's
size; Tab goes through each player's key and call in turn, then the People
and Wildlife links. The home walk (`scripts/home-checks.mjs`) checks at 390 and 1280 px in
both looks that both players show with their titles and keys, that no key
covers its recording and that each plays its own recording in view (`home-both-demos-<width>-<look>.png` and
`home-both-demos-player-<width>-<look>.png`), and reads the calls at 320, 360,
390, 430, 480, 768 and 1280 px in both looks: each call 44 px tall in the ink
at the bold weight with a 2 px underline in the look's green, on its title's
row or the line under it, under its frame, the People and Wildlife sentence under both players in
the caption's tone with a 44 px target on each link, and no sideways scroll. It presses each
link on a fresh device and on a device whose setup is done: each opens the
dashboard, the query leaves the address, the start line names the call's way
and the key reads Start watching. The app walk (`scripts/app-checks.mjs`)
presses each call on a fresh device with its own camera: the key asks for the
camera and the microphone, saves setup and opens the way's page; it saves
the dashboard after "Watch for your lost pet" and "Start watching" as
`call-dashboard-<way>-<width>-<look>.png` at 390 and 1280 px in both looks,
and opens the nap's call (`/dashboard/?way=monitor&use=baby`) on a fresh device,
checks setup's notice for A baby under the statement with its two links, and
saves it as `call-dashboard-nap-<width>-<look>.png`. With scripts off the titles, captions, posters, links and the sentence
show as served. It saves the players with their calls as
`home-calls-<width>-<look>.png` at 390 and 1280 px.

The Pictures job checks every recorded word on the exported home poster.
Each word needs 7:1 pixel contrast and a displayed font size of at least
14 px. The sampler checks the projected font size against the visible ink
and allows one device pixel at each stroke edge for raster rounding.
Missing or unreadable word boxes fail the check.

| Limit | Square | Wide |
| --- | ---: | ---: |
| An MP4 | 400,000 bytes | 1,200,000 bytes |
| A poster | 60,000 bytes | 120,000 bytes |
| One run and its largest poster | 460,000 bytes | 1,300,000 bytes |
| Complete set in one look | 2,300,000 bytes | 6,600,000 bytes |

An MP4 that leaves less of its run's limit than a whole poster's limit is
encoded once more at a lower quality, so a wide MP4 over 1,180,000 bytes is
made smaller before its posters are made.

The first poster is Lost and Found's possible sighting, "Could this be
Toffee?", with the camera's picture beside the saved photo. Watching's poster
shows the kitten facing the camera between 22 and 25
seconds of the sample clip. Watching uses the uncropped view of the same
footage in `public/home/sample-clip.wide.mp4`. Its timestamps correspond to
20 to 28.2 seconds of the sample clip. The credit and conversion command
are in `public/home/sample-clip.wide.json`. The watch records the Motion
crossing and alert from the walk at 25.2 to 26.8 seconds. The camera holds
the clip’s final frame after it ends, so the alert stays in view without a
second alert from a loop. Only the recorder adjusts the camera and alert
layout to fit the capture. Each player holds
its poster for reduced motion and data saving until its key is pressed. Once the service worker has
saved the app, an eligible visit saves both looks' square WebP posters, and
Watching's two square alert stills for the use pages, as an optional batch, whether it loads the home page or reaches it through a
link inside the app. Offline, each player shows its saved picture.
Save-Data, 2g, slow-2g and reduced motion defer the poster batch. Each
player fetches its own recording, and the worker leaves video
and range requests to the network.

##### Recording the demos again

A change to the app does not need new demos. When what a demo shows should
change, record both again on the branch that holds the change, then import
the run's manifest and all its files together in one commit:

```bash
# Record on the branch (a manual run that only records), then wait for it.
gh workflow run pictures.yml --ref <branch> -f ref=<branch> -f record=true
gh run list --workflow pictures.yml --branch <branch> --event workflow_dispatch --limit 1
gh run watch <run id>
```

```bash
# Replace files named by the old manifest, including AVIFs the new run may omit
# and Watching's alert stills.
artifact_dir="$(mktemp -d)" &&
gh run download <run id> -n home-runs -D "$artifact_dir" &&
node --input-type=module - <<'JS' &&
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const publicDir = 'apps/guardian-ui/public';
const manifestFile = join(publicDir, 'home/runs/runs.json');
const { runs } = JSON.parse(readFileSync(manifestFile, 'utf8'));
for (const { variants } of runs) {
  for (const looks of Object.values(variants)) {
    for (const { video, poster, alert } of Object.values(looks)) {
      for (const { path } of [video, ...Object.values(poster), ...(alert ? [alert.webp] : [])]) {
        rmSync(join(publicDir, path), { force: true });
      }
    }
  }
}
rmSync(manifestFile);
JS
cp "$artifact_dir"/* apps/guardian-ui/public/home/runs/
```

This keeps the garden source files, which live beside the recorded outputs.
**Check the committed home runs** checks every file `runs.json` names and its
hash, and the producer record. It compares the available artifact with every
committed byte. It never compares the sources with the ones the demos were
recorded from: `inputDigest` and `inputs` in `runs.json` only say what the
recording run read.
It then reads the encoded frames of each committed Watching recording with
`scripts/home-run-held.mjs`: the last 2.5 seconds must show the alert the
watch scrolled to, not the camera from the moment Motion crossed its line,
and every frame of them must hold still. It reads each Lost and Found
recording too: its poster, the run's first held frame, must show the entry the
last 2.5 seconds hold, with a mean difference of at most 12 grey levels at
160 by 100 pixels, the bound the Watching check holds its frames to, and not
the camera from before the entry came into view. While recording, the producer moves each held page (Lost
and Found's Watch for, its camera frame and its possible sighting's entry, and the Watching alert)
by the fewest pixels that keep every line of words whole at the
crop's edges, and fails a held frame that still cuts a word. All but the camera
frame also keep every key, link and switch whole. It also waits for a recorded
frame of each held page; when the screencast sends none, because the page
stopped changing, a DevTools screenshot of the same size is kept as that
frame.
The same job runs `scripts/home-run-scripts.test.mjs` with `node --test`:
tests of the screencast timing, the flash check, the held-alert check, the
Lost and Found poster check, on generated frames and
clips; a test that the recorder's list holds Lost and Found first and
Watching second; and a test that the committed runs fail when the
Lost and Found entry's `enrolled` files differ from the run's `photos` or from
their SHA-256 in `public/home/lost-found/photos.json`, which **Check the
committed home runs** also checks.
Pages checks the exported media files and their hashes before uploading a
deployable build.

#### The home page's own pictures

The job "Capture the home page pictures" makes monitor stills, the install
screenshots and the sharing card:

1. It builds the same commit and converts the committed sample clip,
   `apps/guardian-ui/public/home/sample-clip.mp4`, to a `.y4m` and a `.wav`
   file with ffmpeg. Neither is committed.
2. `apps/guardian-ui/scripts/home-captures.mjs` starts Chromium with
   `--use-fake-device-for-media-stream`, `--use-file-for-fake-video-capture`
   and `--use-file-for-fake-audio-capture`, with the camera and microphone
   granted, so the unchanged monitor reads the clip through its real camera
   path.
3. For each look it seeds a finished setup and the Custom preset in
   `scripts/home-capture-settings.json` (the default preset with pixel
   detection off), opens `/monitor/`, presses "Start watching" and waits
   until the alert list holds a motion alert and the Motion meter reads
   "Over the line".
4. It saves the three crops in both looks (`capture-phone-*`,
   `capture-portrait-*`, `capture-landscape-*`, each a `.png` and a `.webp`;
   the portrait crop is the 390 px watch's camera frame with its live
   picture and the meters under it, at its own ratio, and the job fails a
   frame that cuts a meter),
   `screenshots/dashboard.png` and `screenshots/monitoring.png` (the two the
   web app manifest names), the shared-link card `home/card.jpg` (from
   `scripts/home-card.html`, a page the site does not serve) and
   `home/provenance.json`: the run, the commit, the clip's sha256 and each
   file's viewport, width, height and bytes.

A crop is kept only at the size it asks for: one that runs past the edge of
the screen is saved cut short, and the job fails on it. The landscape crop is
16:10 from the top of the 1280 px monitor's grid; where the grid starts too
far down the 1000 px screen for it, the script first moves the page up until
the crop ends inside the screen.

The files are uploaded as the run's `home-pictures` artifact. To ship them,
download it and copy it over `apps/guardian-ui/public/`:

```bash
gh run download <run id> -n home-pictures -D /tmp/home-pictures
cp -R /tmp/home-pictures/home /tmp/home-pictures/screenshots apps/guardian-ui/public/
```

`tests/home-capture-files.test.ts` fails when a capture, the card or an install
screenshot is missing or differs from `provenance.json`, and when the clip's
record (`public/home/sample-clip.json`) lacks its source, author, licence or
words. A pull request that changes what the monitor draws commits the captures
again from its own run.

#### The alert pictures

After the home captures, the same job runs
`apps/guardian-ui/scripts/alert-picture-captures.mjs <base-url> <out-dir> <y4m> <wav>`
on the served site. It seeds a device with the notice about alert pictures
answered, raises alerts from the sample clip and saves each state at 390 by 844
and 1440 by 900, in both looks, at a device scale factor of 2, clipped to the
state's own part of the page: `card`, `sound-card`, `card-failed`, `opened`, `history`,
`watch-group`, `settings-group`, the count at the top of Data on this device as
`data-count`, `notice`, `notification-setting`, `live-box`, then, with a striped pet enrolled and a striped clip it writes,
`sighting` and, in the same visit, the dashboard's Since you last looked as
`dashboard-sighting`. Each file is `alert-<state>-<width>-<look>.png`. A state it cannot
reach fails the step and names the state. The files are the run's
`alert-pictures` artifact; a pull request that changes them copies them into
`docs/pictures/pr-<number>/alert/` with a README naming the run.

#### The Lost and Found probe

After the home and alert captures, the job's step "Probe Lost and Found on the sample clip"
runs `apps/guardian-ui/scripts/lost-found-probe.mjs` on the same build and the
same fake camera files. It tries two sets of the photos under
`apps/guardian-ui/public/home/lost-found/`, each on a browser and device of
its own: set A is the three photos, and set B is photo 1 alone, the photo
taken on another day, which the home page's Lost and Found run enrols
(photos 2 and 3 are stills from the recording the clip comes from). For each
set it enrols "Toffee" through `/lost-found/` as a person would, checks that
the pet was saved on the device with the set's photos in the order it added
them, starts the watch on the sample clip at the app's default Lost and Found
settings and reads what the watch keeps every 2 s for 85 s, three plays of
the clip, and once more 3 s after, for a frame still being saved. Its log,
one line a set, gives the alert line, save line and colour sensitivity.
On a build that keeps sightings it says the build keeps no frame under the alert
line, gives the first alert's time as "a sighting, its score not kept" with its
four parts, says there is no best score because the watch saved no frame, then
gives the counts of frames and sightings, the seconds after the watch went live at
which each sighting was kept, and the verdict. On an earlier build
that saves frames it gives the first saved frame's time and score, the first
alert with its score, its four parts and its region, and the best score with
its four parts. Only what the watch kept inside the 85 s counts. Every set
runs, and the step fails when the watch does not alert for a set, when the
camera does not start or its picture is not live at the end, and when any
step of the walk or of the database reads fails, with a picture of the page,
`failed-lost-found-probe-<set>.png`. A set that fails, from reading its photos
and starting the browser on, still gives its entry, with the run, the commit and
the settings read before it failed (null where none were read), and the next
set runs. Its result, `lost-found-probe.json`, holds
one entry a set under `sets` and is in the
run's `home-pictures` artifact beside `home/`. Each set of photos the probe
tries is copied into the `tried` list of `public/home/lost-found/photos.json`,
the tries that did not alert as well as those that did, with the digests of
the photos and the clip each ran on (a try that failed before the settings were
read has no alert line), and the newest try of set A and of set B
must have alerted on the committed photos and clip. The list is held by
`tests/home-lost-found-photos.test.ts`, with each
photo's size, digest, source, crop box and licence, so a photo or the clip
changed without a new probe fails the test.

#### Lost and Found and the look-alike clips

The workflow `lost-found-lookalikes.yml` (Look-alikes) has one job, "Compare
Lost and Found with look-alikes". It builds the static site from the commit,
serves it inside the job and runs
`apps/guardian-ui/scripts/lost-found-lookalikes.mjs`, which plays seven clips
to the Lost and Found watch through Chromium's fake camera at the app's
default settings and counts the possible sightings each raises. The clips,
their records and their licences are in
`apps/guardian-ui/e2e/fixtures/lookalikes/` (`clips.json`, `NOTICE.md`); they
are test inputs only, never served.

| Clip | What it shows | Kind | Licence |
|---|---|---|---|
| T1 | The kitten the example's photos show: the home page's sample clip (true) | video, 28.2 s | CC0 1.0 |
| L1 | Another champagne Burmese kitten, on a yellow studio background | still | CC BY-SA 3.0 |
| L2 | A dark Burmese of the same household as the kitten | still | CC0 1.0 |
| L3 | A chocolate Burmese outdoors | still | CC BY 2.0 |
| L4 | A cream cat walking outdoors, far away and then close | video, 17.1 s | CC BY-SA 4.0 |
| L5 | Two dogs, a pale Labrador and a white and tan Boxer, on a lawn | video, 17.9 s | CC BY 2.0 |
| L6 | The empty beige carpet below the kitten in photo 1's original | still | CC0 1.0 |
| L7 | A person walking past in cream and brown | video, 17.8 s | CC BY 3.0 |

The watch compares only the parts of the picture that moved (Motion priority,
on by default), so a still that never moved would be compared on the first
frame alone. Inside the job each still becomes a 36 s clip on a grey 640 by
480 frame, which it crosses from left to right in 4 s, 4 s into each 12 s,
three times. ffmpeg makes each clip's `.y4m` and `.wav` on the runner and
deletes them after the clip; a file that is not the one its record names
(its SHA-256) is not played.

Each clip is watched twice, each time on a browser and device of its own, as
the probe does: with photo 1 alone (set B, the home page run's photo) and with
the three photos (set A). For each watch the script enrols "Toffee" through
`/lost-found/`, starts the watch, waits 85 s and 3 s more, and reads what the
watch kept from the browser's database. It keeps the default comparison unless dispatched with Compare only cats on.
It reads the camera's phase every 2 s and once at the end, and listens for the
app's warning that an alert could not be saved. A watch whose camera was not
live at a read, even if it came back, or that lost an alert's save, is not
measured: the first compared nothing for a while, and the second's alert was
held in memory where the database read cannot find it.

It runs on a pull request or a push to `master` that changes one of these
files, and by hand:

- `apps/guardian-ui/src/lib/subject-matcher.ts`, `visual-fingerprint.ts`,
  `pet-photo-limits.ts`, `detection-model.ts` and `alert-event.ts` (how a run
  of checks becomes one alert)
- `apps/guardian-ui/src/stores/lost-found-store.ts`,
  `src/components/LostFoundSetup.tsx` (where the photos' fingerprints are
  made), `src/app/monitor/page.tsx` (the watch's Lost and Found loop) and
  `src/lib/watch-numbers.ts` (how often it compares)
- `apps/guardian-ui/src/stores/monitoring-store.ts` and `src/lib/client-db.ts`
  (how an alert is kept, where the job reads its possible sightings)
- the job's own files: the workflow, `scripts/lost-found-lookalikes*.mjs`,
  `scripts/lost-found-walk.mjs`, `scripts/lost-found-verdict.mjs`,
  `scripts/home-capture-settings.json` (the settings the walk seeds),
  `e2e/fixtures/lookalikes/`, `public/home/sample-clip.mp4` and
  `public/home/lost-found/`

A change to the app's dependencies alone does not start it: the comparison's
own code imports no package.

To run it by hand on a branch (the workflow must be on `master` for this):

```bash
gh workflow run lost-found-lookalikes.yml --ref <branch> -f compare_by_kind=true
gh run watch "$(gh run list --workflow lost-found-lookalikes.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
gh run download <run-id> --name lost-found-lookalikes
```

To run it on your own machine (Chromium from Playwright and ffmpeg; about 25
minutes of watching):

```bash
cd apps/guardian-ui
NEXT_PUBLIC_STATIC_MODE=true NEXT_PUBLIC_API_URL= NEXT_PUBLIC_WS_URL= npm run build
npx playwright install chromium
python3 -m http.server 4173 --bind 127.0.0.1 --directory out &
node scripts/lost-found-lookalikes.mjs http://127.0.0.1:4173 /tmp/lookalikes /tmp/lookalike-camera
node --test scripts/lost-found-lookalikes.test.mjs   # the report's own test, no browser
```

How to read it. The job summary has a table for each set of photos, one row a
clip:

- **Role**: `true` for the kitten, `look-alike` for the others.
- **Watched (s)** and **Plays**: 85 s, and how many times the clip played in
  them (a still's clip holds three crossings a play).
- **Possible sightings**: counted as the watch counts them, one a run: a run
  starts with a check at or over the alert line and ends after 60 s of checks below it. A pause in checks restarts that window, so a clip that keeps raising checks gives one possible sighting
  in the 85 s, and repeats inside a run are left out.
- **First at (s)**: seconds after the watch went live, or `none`.
- **Parts of the first**: colour, main colours, edges and size held by the
  first possible sighting's entry. The watch keeps no score for a check, so a
  clip with no possible sighting shows none.
- **Frames saved**: frames the watch saved; this build saves none.

Under each table: how many true clips raised a possible sighting, and how
many look-alike clips did, with their possible sightings in all. A true
clip's sighting is never counted with the look-alikes'. The same numbers, with
each watch's alert and save lines and the time of every possible sighting,
are in `lost-found-lookalikes.json` in the run's `lost-found-lookalikes`
artifact (no picture is kept). A row that reads "not measured" names why; the
job fails only then. A possible sighting on a look-alike fails nothing: the
job measures, and a change to the comparison is read against the numbers on
`master`. These numbers stay in CI and pull requests; none is shown on the
site as a rate.

---

## Pull Request Checklist

Before submitting a PR, ensure:

- [ ] All tests pass (`npm test` at the root and in `apps/guardian-ui`)
- [ ] TypeScript compiles without errors (`npm run typecheck`, and `npx tsc --noEmit` in `apps/guardian-ui`)
- [ ] Linting passes (`npm run lint`, and `npm run lint` in `apps/guardian-ui`)
- [ ] New features have tests
- [ ] API changes are documented
- [ ] No hardcoded secrets or credentials
- [ ] Multi-tenancy is enforced (user_id scoping)
- [ ] Pagination is implemented for list endpoints
- [ ] Error handling uses standardized utilities
- [ ] Touch targets are at least 44x44px (UI changes)
- [ ] Responsive design works on mobile (UI changes)

---

## Debugging

### API Debugging

```bash
# Enable debug logging
DEBUG=safeos:* npm run api

# Check database contents
sqlite3 db_data/app.sqlite3 ".tables"
sqlite3 db_data/app.sqlite3 "SELECT * FROM streams LIMIT 5;"
```

### Ollama Debugging

```bash
# Check Ollama status
curl http://localhost:11434/api/version

# List available models
curl http://localhost:11434/api/tags

# Test model inference
curl -X POST http://localhost:11434/api/generate \
  -d '{"model":"moondream","prompt":"Hello"}'
```

### WebSocket Debugging

Use browser DevTools Network tab (WS filter) or:

```bash
# wscat for CLI testing
npm i -g wscat
wscat -c ws://localhost:3001/ws
```

Send an `authenticate` message with a live session within five seconds and
wait for `connected`. See [WebSocket API](API.md#websocket-api); do not put a
session token in the URL.

---

## Environment Setup Tips

### VS Code Extensions

- ESLint
- Prettier
- TypeScript Vue Plugin (Volar)
- Tailwind CSS IntelliSense

### Recommended .vscode/settings.json

```json
{
  "editor.formatOnSave": true,
  "editor.codeActionsOnSave": {
    "source.fixAll.eslint": true
  },
  "typescript.preferences.importModuleSpecifier": "relative"
}
```

---

## See Also

- [Performance](./PERFORMANCE.md)
- [Architecture Overview](./ARCHITECTURE.md)
- [Configuration Reference](./CONFIGURATION.md)
- [API Documentation](./API.md)
