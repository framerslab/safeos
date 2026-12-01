// The report of scripts/lost-found-lookalikes.mjs, kept apart so a test can
// run it (scripts/lost-found-lookalikes.test.mjs).
//
// A watch's possible sightings are counted as the watch counts them: one
// entry a run (an alert_cache record of kind 'sighting'), its repeats inside
// the run left out. Only what the watch kept inside its watch counts, as the
// probe's verdict reads it (scripts/lost-found-verdict.mjs). The totals keep
// the true clips (the pet the watch was given) apart from the look-alikes, so
// a true clip's possible sighting is never counted as a false one. A watch
// that failed is not measured and counts for nothing.
import { judgeWatch } from './lost-found-verdict.mjs';

const tenths = (value) => Math.round(value * 10) / 10;
const whole = (value) => (typeof value === 'number' ? Math.round(value) : 'none');

/** What one watch of one clip with one set of photos kept, read as numbers. */
export function readWatchResult({ clip, set, liveAt, watchMs, alertLine, saveLine, saved, sightings }) {
  const judged = judgeWatch({ saved, sightings, liveAt, watchMs, alertLine });
  const first = judged.sightings[0] ?? null;
  return {
    clip: clip.id,
    role: clip.role,
    set,
    alertLine,
    saveLine,
    watchedSeconds: tenths(watchMs / 1000),
    plays: tenths(watchMs / 1000 / clip.seconds),
    sightings: judged.sightings.length,
    sightingSeconds: judged.sightings.map((entry) => tenths((entry.at - liveAt) / 1000)),
    firstSightingSeconds: first ? tenths((first.at - liveAt) / 1000) : null,
    repeats: judged.sightings.reduce((sum, entry) => sum + (entry.repeats ?? 0), 0),
    firstParts: first
      ? { colour: first.colour, mainColours: first.mainColours, edges: first.edges, size: first.size }
      : null,
    framesSaved: judged.saved.length,
    framesOverLine: judged.overLine,
  };
}

/** A watch that could not be measured, with the reason. */
export function failedWatch({ clip, set, reason, alertLine = null, saveLine = null }) {
  return { clip: clip.id, role: clip.role, set, alertLine, saveLine, failed: reason, sightings: null };
}

/** The totals for each set of photos, in the order the sets were first watched. */
function totalsBySet(clips, watches) {
  const sets = [...new Set(watches.map((entry) => entry.set))];
  const roleOf = new Map(clips.map((clip) => [clip.id, clip.role]));
  return sets.map((set) => {
    const inSet = watches.filter((entry) => entry.set === set);
    const measured = inSet.filter((entry) => !entry.failed);
    const truth = measured.filter((entry) => roleOf.get(entry.clip) === 'true');
    const lookalikes = measured.filter((entry) => roleOf.get(entry.clip) === 'look-alike');
    return {
      set,
      trueClips: truth.length,
      trueClipsRaised: truth.filter((entry) => entry.sightings > 0).length,
      lookalikeClips: lookalikes.length,
      lookalikeClipsRaised: lookalikes.filter((entry) => entry.sightings > 0).length,
      lookalikeSightings: lookalikes.reduce((sum, entry) => sum + entry.sightings, 0),
      notMeasured: inSet.length - measured.length,
    };
  });
}

/** The whole report: what was watched, each watch and the totals for each set. */
export function buildReport({ commit, run, clips, watches, sets = [] }) {
  return {
    commit,
    run,
    clips: clips.map(({ id, role, name, kind, seconds, licence, sha256 }) => ({ id, role, name, kind, seconds, licence, sha256 })),
    sets,
    watches,
    totals: totalsBySet(clips, watches),
  };
}

/** Each watch that was not measured, as "clip, set S: reason". */
export function unmeasured(report) {
  return report.watches.filter((entry) => entry.failed).map((entry) => `${entry.clip}, set ${entry.set}: ${entry.failed}`);
}

const partsWords = (entry) => (entry
  ? `colour ${whole(entry.colour)}, main colours ${whole(entry.mainColours)}, edges ${whole(entry.edges)}, size ${whole(entry.size)}`
  : 'none');

/** The job summary: a table for each set of photos, then its totals. Numbers only. */
export function summaryMarkdown(report) {
  const nameOf = new Map(report.clips.map((clip) => [clip.id, clip.name]));
  const lines = [
    '## Lost and Found and the look-alike clips',
    '',
    `Commit ${report.commit}${report.run ? `, run ${report.run}` : ''}. Each clip played through the fake camera to the watch at the app's default settings, `
      + 'with "Toffee" saved from the set\'s photos. A possible sighting is counted as the watch counts it: one a run.',
    '',
  ];
  for (const totals of report.totals) {
    const setLine = report.sets.find((entry) => entry.set === totals.set);
    lines.push(`### Set ${totals.set}${setLine ? `: ${setLine.photos}` : ''}`, '');
    lines.push('| Clip | Role | Watched (s) | Plays | Possible sightings | First at (s) | Parts of the first | Frames saved |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const entry of report.watches.filter((watch) => watch.set === totals.set)) {
      const clip = `${entry.clip} ${nameOf.get(entry.clip) ?? ''}`.trim();
      if (entry.failed) {
        lines.push(`| ${clip} | ${entry.role} | not measured: ${entry.failed} | | | | | |`);
        continue;
      }
      const first = entry.firstSightingSeconds === null ? 'none' : String(entry.firstSightingSeconds);
      lines.push(`| ${clip} | ${entry.role} | ${entry.watchedSeconds} | ${entry.plays} | ${entry.sightings} | ${first} | ${partsWords(entry.firstParts)} | ${entry.framesSaved} |`);
    }
    lines.push('');
    lines.push(`True clips with a possible sighting: ${totals.trueClipsRaised} of ${totals.trueClips}. `
      + `Look-alike clips with a possible sighting: ${totals.lookalikeClipsRaised} of ${totals.lookalikeClips}, `
      + `${totals.lookalikeSightings} possible sightings in all.${totals.notMeasured ? ` Not measured: ${totals.notMeasured}.` : ''}`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}
