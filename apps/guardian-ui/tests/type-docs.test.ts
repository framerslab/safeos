/** @jest-environment node */
/**
 * The Type table in docs/DEVELOPMENT.md says what the code sets
 *
 * Each row of the table under "Type" names a role's classes, face, weight and
 * size/line at the four width steps. This reads src/styles/type.css for each
 * class's face, weight and the tokens it reads (a row of two classes gives
 * their weights in order), and src/styles/design-system.css
 * (and type.css's own tokens) for each token's value at each step, and fails
 * a row whose words differ from the code, naming the role and both values.
 * The link's row gives no size of its own and is read for none.
 */

import fs from 'fs';
import path from 'path';

const APP = path.join(__dirname, '..');
const read = (...parts: string[]) => fs.readFileSync(path.join(...parts), 'utf8');

type Declarations = Record<string, string>;
interface Rule {
  selectors: string[];
  declarations: Declarations;
  media: string;
}

/** Every rule of a stylesheet, with the media query it sits in. */
function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const walk = (body: string, media: string) => {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < body.length && depth > 0) {
        if (body[j] === '{') depth += 1;
        else if (body[j] === '}') depth -= 1;
        j += 1;
      }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(inner, head);
      else if (!head.startsWith('@')) {
        const declarations: Declarations = {};
        for (const line of inner.split(';')) {
          const colon = line.indexOf(':');
          if (colon > 0) declarations[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
        }
        rules.push({ selectors: head.split(',').map((s) => s.trim()), declarations, media });
      }
      i = j;
    }
  };
  walk(text, '');
  return rules;
}

const STEPS = ['', '@media (min-width: 48em)', '@media (min-width: 64em)', '@media (min-width: 90em)'];
const FACES: Record<string, string> = {
  'var(--font-display)': 'Space Grotesk',
  'var(--font-sans)': 'Inter',
  'var(--font-mono)': 'JetBrains Mono',
};
const WEIGHTS: Record<string, string> = { 'var(--weight-bold)': '700', 'var(--weight-regular)': '400' };

/** A token's value in px at each of the four steps, from the :root rules. */
function tokens(css: string): (name: string) => number[] {
  const roots = rulesOf(css).filter((r) => r.selectors.includes(':root'));
  return (name: string) => {
    let value = NaN;
    return STEPS.map((step) => {
      for (const rule of roots.filter((r) => r.media === step)) {
        const raw = rule.declarations[name];
        if (raw) value = parseFloat(raw) * (raw.endsWith('rem') ? 16 : 1);
      }
      return value;
    });
  };
}

/** Each row's mismatch with the code, as "role: what the doc says, what the code sets". */
function mismatches(docs: string, typeCss: string, designCss: string): string[] {
  const section = docs.slice(docs.indexOf('#### Type'));
  const rows = section
    .split('\n')
    .filter((line) => /^\| [a-z ]+ \| `\.type-/.test(line))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    // A link takes the size of the words around it, so its row gives none.
    .filter((cells) => /^\d+\/\d+$/.test(cells[4]));
  const fromDesign = tokens(designCss);
  const fromType = tokens(typeCss);
  const token = (name: string) => {
    const own = fromType(name);
    return own.every((v) => Number.isNaN(v)) ? fromDesign(name) : own;
  };
  const rules = rulesOf(typeCss).filter((r) => r.media === '');
  const problems: string[] = [];
  for (const [role, classes, face, weight, ...sizes] of rows) {
    // A row may name two classes ("700 over 400", "700, 400 at rest"): each is
    // read, and the weights the row gives are taken in the classes' order.
    const named = [...classes.matchAll(/`(\.type-[a-z-]+)`/g)].map((m) => m[1]);
    const weights = weight.match(/\d{3}/g) ?? [];
    named.forEach((cls, i) => {
      const who = named.length > 1 ? ` for ${cls}` : '';
      const own: Declarations = {};
      for (const rule of rules.filter((r) => r.selectors.includes(cls))) Object.assign(own, rule.declarations);
      const codeFace = FACES[own['font-family']] ?? own['font-family'];
      if (codeFace !== face) problems.push(`${role}: face ${face}${who}, the code sets ${codeFace}`);
      const codeWeight = WEIGHTS[own['font-weight']] ?? own['font-weight'];
      const want = weights[i] ?? weights[0];
      if (codeWeight !== want) problems.push(`${role}: weight ${want}${who}, the code sets ${codeWeight}`);
      const size = own['font-size']?.match(/^var\((--[\w-]+)\)$/)?.[1];
      const line = own['line-height']?.match(/^var\((--[\w-]+)\)$/)?.[1];
      if (!size || !line) {
        problems.push(`${role}: ${cls} reads no size or line token`);
        return;
      }
      const sizeAt = token(size);
      const lineAt = token(line);
      sizes.forEach((said, step) => {
        const set = `${sizeAt[step]}/${lineAt[step]}`;
        if (said !== set) problems.push(`${role}: ${said} at step ${step + 1}${who}, the code sets ${set}`);
      });
    });
  }
  if (rows.length < 13) problems.push(`the table holds ${rows.length} roles with a class, not 13`);
  return problems;
}

const docs = read(APP, '..', '..', 'docs', 'DEVELOPMENT.md');
const typeCss = read(APP, 'src', 'styles', 'type.css');
const designCss = read(APP, 'src', 'styles', 'design-system.css');

it("the Type table holds each role's face, weight and sizes as the code sets them", () => {
  expect(mismatches(docs, typeCss, designCss)).toEqual([]);
});

it('finds a size the table gives wrongly', () => {
  const wrong = docs.replace('| body | `.type-body` | Inter | 400 | 18/28 |', '| body | `.type-body` | Inter | 400 | 17/28 |');
  expect(wrong).not.toBe(docs);
  expect(mismatches(wrong, typeCss, designCss)).toEqual(['body: 17/28 at step 1, the code sets 18/28']);
});

it('finds a weight the table gives wrongly', () => {
  const wrong = docs.replace('| label | `.type-label` | Inter | 700 |', '| label | `.type-label` | Inter | 600 |');
  expect(wrong).not.toBe(docs);
  expect(mismatches(wrong, typeCss, designCss)).toEqual(['label: weight 600, the code sets 700']);
});

it('finds a weight the code sets wrongly for the second class in a row', () => {
  const wrong = typeCss.replace('.type-key-rest {\n  font-weight: var(--weight-regular);', '.type-key-rest {\n  font-weight: var(--weight-bold);');
  expect(wrong).not.toBe(typeCss);
  expect(mismatches(docs, wrong, designCss)).toEqual(['key: weight 400 for .type-key-rest, the code sets 700']);
});
