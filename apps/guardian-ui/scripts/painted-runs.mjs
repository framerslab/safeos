// A page that plays a recorded run (a use page's run, section[data-run]) is captured once each
// run shows a painted picture. While its video plays: a frame the video has presented
// (requestVideoFrameCallback), with its time past 0 and a frame to show (readyState 2 or more).
// While nothing plays and no recording is loading: its still, loaded and decoded, and still the
// picture the run shows once the capture's last two frames are drawn (playback can start meanwhile
// and hide it). A run that shows neither within the time limit fails the capture, so a picture of
// an empty frame is never saved.

export const PAINTED_RUN_SECONDS = 15;

// In the page: for each run, what it shows once it shows a painted picture, or what it showed when
// the time ran out. It uses nothing outside itself.
export function paintedRuns(seconds) {
  const until = performance.now() + seconds * 1000;
  // The still a run shows: none while its recording plays or loads, else the still left unhidden.
  const shownStill = (section) => {
    const video = section.querySelector('video');
    if ((video && !video.hidden && video.getAttribute('src')) || section.querySelector('[data-loading]')) return null;
    return [...section.querySelectorAll('img')].find((image) => !image.closest('[hidden]')) ?? null;
  };
  const painted = (section) => new Promise((resolve) => {
    let presented = null;
    let asked = null;
    const look = () => {
      const video = section.querySelector('video');
      const loading = Boolean(section.querySelector('[data-loading]'));
      if (video && !video.hidden && video.getAttribute('src')) {
        if (asked !== video && typeof video.requestVideoFrameCallback === 'function') {
          asked = video;
          video.requestVideoFrameCallback(() => { presented = video; });
        }
        // A video held by a pause shows the frame it presented before.
        const shown = presented === video || (video.paused && video.currentTime > 0);
        if (shown && video.currentTime > 0 && video.readyState >= 2) {
          resolve({ run: section.dataset.run, shows: 'video', src: video.currentSrc, at: video.currentTime });
          return;
        }
      } else if (!loading) {
        const still = [...section.querySelectorAll('img')].find((image) => !image.closest('[hidden]'));
        if (still?.complete && still.naturalWidth > 0) {
          // The time limit holds while the still decodes too.
          let timer;
          const late = new Promise((done) => { timer = setTimeout(() => done('the still did not decode in time'), Math.max(0, until - performance.now())); });
          Promise.race([still.decode().then(() => null, () => 'the still did not decode'), late]).then((problem) => {
            clearTimeout(timer);
            if (problem) resolve({ run: section.dataset.run, shows: null, src: still.currentSrc, problem });
            else if (shownStill(section) === still) resolve({ run: section.dataset.run, shows: 'still', src: still.currentSrc });
            // Playback started while the still decoded: look again, for the video's presented frame.
            else requestAnimationFrame(look);
          });
          return;
        }
      }
      if (performance.now() > until) {
        resolve({
          run: section.dataset.run, shows: null, loading,
          video: video ? { hidden: video.hidden, src: video.getAttribute('src'), at: video.currentTime, ready: video.readyState } : null,
        });
        return;
      }
      requestAnimationFrame(look);
    };
    look();
  });
  const settle = (sections) => Promise.all(sections.map(painted))
    // Two frames more, so the picture each run shows is drawn.
    .then((runs) => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(runs)))))
    .then((runs) => {
      // A still counts only while it is still the picture its run shows; a run whose playback hid it
      // is looked at again, within the same time limit.
      const moved = runs.map((run, i) => run.shows === 'still' && shownStill(sections[i])?.currentSrc !== run.src);
      if (!moved.includes(true)) return runs;
      if (performance.now() > until) {
        return runs.map((run, i) => (moved[i] ? { run: run.run, shows: null, src: run.src, problem: 'playback hid the still and no frame was presented in time' } : run));
      }
      return settle(sections.filter((_, i) => moved[i])).then((again) => {
        let next = 0;
        return runs.map((run, i) => (moved[i] ? again[next++] : run));
      });
    });
  return settle([...document.querySelectorAll('section[data-run]')]);
}

export async function waitForPaintedRuns(page, seconds = PAINTED_RUN_SECONDS) {
  const runs = await page.evaluate(paintedRuns, seconds);
  const empty = runs.filter(({ shows }) => !shows);
  if (empty.length) {
    throw new Error(`No painted picture of its run within ${seconds} s on ${page.url()}, so no picture is saved: ${JSON.stringify(empty)}`);
  }
  return runs;
}
