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
 * (sm:, md:, hover:, […]:). Each
 * failure names the file, the line and the class. The classes near type that
 * set no type stay allowed: truncate, line-clamp-*, break-words,
 * whitespace-*, text-left, text-center, text-right and colours.
 */

import fs from 'fs';
import path from 'path';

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

/** Each Tailwind type class in a file's text, as "line: class". */
function typeClasses(text: string): string[] {
  const found: string[] = [];
  text.split('\n').forEach((line, index) => {
    for (const match of line.matchAll(TYPE_CLASS)) found.push(`${index + 1}: ${match[0]}`);
  });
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
    typeClasses(fs.readFileSync(file, 'utf8')).map((hit) => `${path.relative(SRC, file)}:${hit}`)
  );
  expect(found).toEqual([]);
});

it.each([
  ['a size', '<p className="text-sm text-slate-400">', 'text-sm'],
  ['a size behind a variant', '<h2 className="type-part sm:text-3xl">', 'sm:text-3xl'],
  ['a pixel size', '<span className="text-[10px]">', 'text-[10px]'],
  ['a weight', "const key = 'px-3 font-semibold';", 'font-semibold'],
  ['the monospaced face', '<code className={`font-mono ${tone}`}>', 'font-mono'],
  ['an arbitrary face', '<h1 className="font-[family-name:var(--font-space-grotesk)]">', 'font-[family-name:var(--font-space-grotesk)]'],
  ['a line height', '<p className="leading-relaxed">', 'leading-relaxed'],
  ['letter spacing', '<p className="tracking-wider">', 'tracking-wider'],
  ['capitals', '<p className="uppercase">', 'uppercase'],
  ['a slant', '<p className="type-word italic">', 'italic'],
  ['a size inside a nested selector', "'[&_h2]:text-[1.5rem] [&_h2]:mt-8'", '[&_h2]:text-[1.5rem]'],
])('finds %s', (_, line, cls) => {
  expect(typeClasses(line)).toEqual([`1: ${cls}`]);
});

it.each([
  ['a role and a colour', '<p className="type-word text-slate-400">'],
  ['alignment and overflow', '<p className="text-center truncate whitespace-nowrap break-words line-clamp-2">'],
  ['an arbitrary colour', '<p className="text-[var(--color-steel-400)]">'],
])('passes %s', (_, line) => {
  expect(typeClasses(line)).toEqual([]);
});
