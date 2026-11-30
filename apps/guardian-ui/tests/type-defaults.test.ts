/** @jest-environment node */
/**
 * A tag that names a purpose takes that purpose's role
 *
 * Words with no class of their own take a role from their tag where the tag
 * names what they are for (src/styles/type.css, "Words with no class of
 * their own"): a button, a tab, a menu row and a summary are a key at rest,
 * an h1 the headline, a th a label, a td a readout, and the words in a
 * field body. This reads type.css and fails a default whose face, size, line
 * or weight differs from its role's class, and a default whose selector
 * would outweigh a class, since any class must be able to set the element.
 */

import fs from 'fs';
import path from 'path';

const typeCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'type.css'), 'utf8');

type Declarations = Record<string, string>;

/** The declarations of every rule outside a media query that names the selector, later rules over earlier. */
function declarationsOf(css: string, selector: string): Declarations {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const found: Declarations = {};
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1].split(',').map((s) => s.trim());
    if (!selectors.includes(selector)) continue;
    for (const line of match[2].split(';')) {
      const colon = line.indexOf(':');
      if (colon > 0) found[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
    }
  }
  return found;
}

const TYPE = ['font-family', 'font-size', 'line-height', 'font-weight'] as const;

/** Each tag default and the class of the role it stands for. */
const DEFAULTS: [string, string][] = [
  ['html button', '.type-key-rest'],
  ['html summary', '.type-key-rest'],
  ["html body :where([role='tab'])", '.type-key-rest'],
  ["html body :where([role='menuitem'])", '.type-key-rest'],
  ['html h1', '.type-headline'],
  ['html th', '.type-label'],
  ['html td', '.type-readout'],
  ['html input', '.type-body'],
  ['html select', '.type-body'],
  ['html textarea', '.type-body'],
];

/** What a default sets differently from its role's class, as "selector: property default, role". */
function differences(css: string): string[] {
  const problems: string[] = [];
  for (const [selector, role] of DEFAULTS) {
    const own = declarationsOf(css, selector);
    const wanted = declarationsOf(css, role);
    for (const property of TYPE) {
      if (!wanted[property]) problems.push(`${role}: sets no ${property}`);
      else if (own[property] !== wanted[property]) {
        problems.push(`${selector}: ${property} ${own[property] ?? 'unset'}, ${role} sets ${wanted[property]}`);
      }
    }
  }
  return problems;
}

/** A selector's weight as [ids, classes and attributes, tags], reading :where() as nothing. */
function weightOf(selector: string): [number, number, number] {
  const counted = selector.replace(/:where\([^)]*\)/g, '');
  const ids = (counted.match(/#[\w-]+/g) ?? []).length;
  const classes = (counted.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) ?? []).length;
  const tags = (counted.match(/(?:^|[\s>+~])[a-z][\w-]*/g) ?? []).length;
  return [ids, classes, tags];
}

it("each tag default sets its role's face, size, line and weight", () => {
  expect(differences(typeCss)).toEqual([]);
});

it('a table cell keeps its figures one width, as a readout does', () => {
  expect(declarationsOf(typeCss, 'html td')['font-variant-numeric']).toBe('tabular-nums');
  expect(declarationsOf(typeCss, '.type-readout')['font-variant-numeric']).toBe('tabular-nums');
});

it.each(DEFAULTS.map(([selector]) => selector))('%s weighs more than a tag and less than a class', (selector) => {
  const [ids, classes, tags] = weightOf(selector);
  expect([ids, classes]).toEqual([0, 0]);
  // Tailwind's base names one tag and comes later in the sheet; two tags stand over it.
  expect(tags).toBeGreaterThanOrEqual(2);
});

it('finds a default that drifts from its role', () => {
  const wrong = typeCss.replace(
    /(html td \{[^}]*font-weight: )var\(--weight-regular\)/,
    '$1var(--weight-bold)'
  );
  expect(wrong).not.toBe(typeCss);
  expect(differences(wrong)).toEqual(['html td: font-weight var(--weight-bold), .type-readout sets var(--weight-regular)']);
});

it('finds a default a class could not override', () => {
  expect(weightOf("html [role='tab']")).toEqual([0, 1, 1]);
  expect(weightOf('html .page button')).toEqual([0, 1, 2]);
});
