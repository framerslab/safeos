/** @jest-environment node */
/**
 * Type comes from the roles, never from Tailwind
 *
 * Every page sets its words through the role classes of src/styles/type.css
 * (docs/DEVELOPMENT.md, "Type"). This reads every .ts and .tsx file under
 * src and fails each Tailwind class that sets type: a size (text-xs to
 * text-9xl, text-[…px], text-[length:…]), a weight or face (font-thin to
 * font-black, font-mono, font-sans, font-serif, font-display, font-[…]),
 * leading-*, tracking-*, case (uppercase, lowercase, capitalize,
 * normal-case) and slant (italic, not-italic), with any variant in front
 * (sm:, md:, hover:, […]:). It reads the strings that can hold classes
 * (string literals, a JSX attribute's among them, and template literals),
 * never the words between JSX tags or a comment, which a person reads. Each
 * failure names the file, the line and the class. The classes near type that
 * set no type stay allowed: truncate, line-clamp-*, break-words,
 * whitespace-*, text-left, text-center, text-right and colours.
 *
 * A key's weight follows its state: where a condition picks a key's classes
 * (chosen or not, current or not, waiting or ready), each branch names its
 * weight, `type-key` (700) or `type-key-rest` (400), and `type-key` never
 * stands in the fixed part of the class string.
 */

import fs from 'fs';
import path from 'path';
import ts from 'typescript';

const SRC = path.join(__dirname, '..', 'src');

const TYPE_CLASS = new RegExp(
  String.raw`(?<![\w\-\[/.])((?:[a-z0-9\-]+:|\[[^\]\s]*\]:)*)` +
    String.raw`(text-(?:xs|sm|base|lg|xl|[2-9]xl)|text-\[(?:[0-9.]+(?:px|rem|em)|length:[^\]\s]*)\]|` +
    String.raw`font-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|mono|sans|serif|display)|font-\[[^\]\s]*\]|` +
    String.raw`leading-(?:none|tight|snug|normal|relaxed|loose|[0-9]+|\[[^\]\s]*\])|` +
    String.raw`tracking-(?:tighter|tight|normal|wide|wider|widest|\[[^\]\s]*\])|` +
    String.raw`uppercase|lowercase|capitalize|normal-case|not-italic|italic)(?![\w\-\[])`,
  'g'
);

/** Parses a file as TypeScript, with JSX where its name ends in .tsx. */
function parse(text: string, name: string): ts.SourceFile {
  return ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true,
    name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/**
 * Each Tailwind type class in a file's code strings, as "line: class". Only
 * the strings that can hold class names are read: string literals (a JSX
 * attribute's among them) and the fixed parts of template literals. The
 * words between JSX tags and the comments are what a person reads or a note
 * on the code, never a class, so "with uppercase, lowercase, and a number"
 * in a hint is no class.
 */
function typeClasses(text: string, name = 'case.tsx'): string[] {
  const file = parse(text, name);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const start = node.getStart(file);
      for (const match of node.getText(file).matchAll(TYPE_CLASS)) {
        found.push(`${file.getLineAndCharacterOfPosition(start + (match.index ?? 0)).line + 1}: ${match[0]}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

it('finds no Tailwind class that sets type in src', () => {
  const files = sourceFiles(SRC);
  expect(files.length).toBeGreaterThan(100);
  const found = files.flatMap((file) =>
    typeClasses(fs.readFileSync(file, 'utf8'), file).map((hit) => `${path.relative(SRC, file)}:${hit}`)
  );
  expect(found).toEqual([]);
});

it.each([
  ['a size', '<p className="text-sm text-slate-400" />', 'text-sm'],
  ['a size behind a variant', '<h2 className="type-part sm:text-3xl" />', 'sm:text-3xl'],
  ['a pixel size', '<span className="text-[10px]" />', 'text-[10px]'],
  ['a weight', "const key = 'px-3 font-semibold';", 'font-semibold'],
  ['the monospaced face', '<code className={`font-mono ${tone}`} />', 'font-mono'],
  ['an arbitrary face', '<h1 className="font-[family-name:var(--font-space-grotesk)]" />', 'font-[family-name:var(--font-space-grotesk)]'],
  ['a line height', '<p className="leading-relaxed" />', 'leading-relaxed'],
  ['letter spacing', '<p className="tracking-wider" />', 'tracking-wider'],
  ['capitals', '<p className="uppercase" />', 'uppercase'],
  ['a slant', '<p className="type-word italic" />', 'italic'],
  ['a class in a template literal\'s branch', "<p className={`px-2 ${big ? 'text-lg' : 'type-word'}`} />", 'text-lg'],
  ['a size inside a nested selector', "'[&_h2]:text-[1.5rem] [&_h2]:mt-8'", '[&_h2]:text-[1.5rem]'],
])('finds %s', (_, line, cls) => {
  expect(typeClasses(line)).toEqual([`1: ${cls}`]);
});

it.each([
  ['a role and a colour', '<p className="type-word text-slate-400" />'],
  ['alignment and overflow', '<p className="text-center truncate whitespace-nowrap break-words line-clamp-2" />'],
  ['an arbitrary colour', '<p className="text-[var(--color-steel-400)]" />'],
  ['words a person reads that name a style', '<p className="mt-1 type-word">At least 8 characters with uppercase, lowercase, and a number</p>'],
  ['a comment that names a style', '// The heading was italic and in uppercase before the roles'],
])('passes %s', (_, line) => {
  expect(typeClasses(line)).toEqual([]);
});

// =============================================================================
// A key's weight follows its state
// =============================================================================

const FIXED_KEY = /(?<![\w-])type-key(?![\w-])/;

/** Unwraps parentheses round an expression. */
function bare(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? bare(node.expression) : node;
}

const CHOOSES: readonly ts.SyntaxKind[] = [
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
];

/** Whether an expression picks between classes by a condition: `a ? b : c`, `a && b`, `a || b`, `a ?? b`. */
function picks(node: ts.Expression): boolean {
  const e = bare(node);
  if (ts.isConditionalExpression(e)) return true;
  return ts.isBinaryExpression(e) && CHOOSES.includes(e.operatorToken.kind);
}

/**
 * Keys whose classes a condition picks while `type-key` (700) stands in the
 * fixed part of the class string, as "line: type-key". A key's state (chosen
 * or not, current or not, waiting or ready) sets its weight with its colours,
 * so each branch names its own: `type-key` where it is chosen, current or a
 * solid key, `type-key-rest` where it is at rest, waiting or inactive.
 */
function keysWithFixedWeight(text: string, name = 'case.tsx'): string[] {
  const file = parse(text, name);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isTemplateExpression(node)) {
      const fixed = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
      if (fixed.some((part) => FIXED_KEY.test(part)) && node.templateSpans.some((span) => picks(span.expression))) {
        const at = node.getStart(file) + node.getText(file).search(FIXED_KEY);
        found.push(`${file.getLineAndCharacterOfPosition(at).line + 1}: type-key`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

it('finds no key whose state picks its colours while its weight stays type-key', () => {
  const found = sourceFiles(SRC).flatMap((file) =>
    keysWithFixedWeight(fs.readFileSync(file, 'utf8'), file).map((hit) => `${path.relative(SRC, file)}:${hit}`)
  );
  expect(found).toEqual([]);
});

it.each([
  ['an option whose state picks its colours', "<button className={`px-3 type-key ${on ? 'bg-emerald-500' : 'bg-slate-700'}`} />"],
  ['a key whose state adds a colour', "<button className={`type-key border ${on && 'border-emerald-500'}`} />"],
  ['a key over two lines', "<button\n  className={`px-3 ${\n    on ? 'bg-emerald-500' : 'bg-slate-700'\n  } type-key`}\n/>"],
])('finds %s', (_, line) => {
  expect(keysWithFixedWeight(line)).toHaveLength(1);
});

it.each([
  ['a key whose branches name their weights', "<button className={`px-3 ${on ? 'type-key bg-emerald-500' : 'type-key-rest bg-slate-700'}`} />"],
  ['a rest key whose state picks its colours', "<button className={`type-key-rest ${on ? 'bg-a' : 'bg-b'}`} />"],
  ['a solid key whose variant is no state', '<button className={`type-key text-white ${styles.confirm}`} />'],
])('passes %s', (_, line) => {
  expect(keysWithFixedWeight(line)).toEqual([]);
});
