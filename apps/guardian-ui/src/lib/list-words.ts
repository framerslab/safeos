/**
 * A list in words, as a sentence says it in en-GB: "a, b, c and d", or with
 * "or" for a choice. Joined here rather than by Intl.ListFormat, which Safari
 * before 14.1 and Chrome before 72 do not have.
 *
 * @module lib/list-words
 */
export function listOf(items: readonly (string | number)[], joiner: 'and' | 'or' = 'and'): string {
  const words = items.map(String);
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${joiner} ${words[words.length - 1]}`;
}
