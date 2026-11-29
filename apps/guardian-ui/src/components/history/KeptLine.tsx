/**
 * History's kept line
 *
 * One line above the list says how many alerts History holds, how many alert
 * pictures this device keeps and for how long, beside the key that deletes
 * every alert picture: the same key, count and question as Settings,
 * Detection and the watch's settings. The alerts' words stay.
 *
 * @module components/history/KeptLine
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { deleteAllPictures, useKeptCount, useListLine } from '@/lib/alert-pictures/keeper';
import { useAlertPicturesStore } from '@/stores/alert-pictures-store';
import {
  afterWords, deleteAllFailed, deleteAllKey, deleteAllPicturesQuestion, deletedPictures, deletePicturesKey,
} from '@/lib/alert-pictures/words';
import { ProblemGlyph } from '@/components/alert-pictures/Glyphs';
import { KEEP_IT, KEEP_THEM, RELOAD_FIRST } from '@/lib/history-delete';
import { DeleteQuestion } from './DeleteQuestion';

const OUT_OF_ROOM = 'This device is out of room, so new alert pictures are not kept. Free space on the device to keep them.';

/** "152 alerts in History. 37 alert pictures are kept on this device, deleted after 3 days." */
export function keptLineWords(alerts: number, pictures: number, keep: boolean, days: number | null): string {
  const first = alerts === 1 ? '1 alert in History.' : `${alerts} alerts in History.`;
  if (!keep) return `${first} Alert pictures are not kept.`;
  if (pictures === 0) return `${first} No alert pictures are kept.`;
  const kept = pictures === 1 ? '1 alert picture is kept on this device' : `${pictures} alert pictures are kept on this device`;
  return `${first} ${kept}${days === null ? ' until you delete them.' : `, deleted after ${afterWords(days)}.`}`;
}

export function KeptLine({ alerts, blocked }: { alerts: number; blocked: boolean }) {
  const count = useKeptCount();
  const line = useListLine();
  const keep = useAlertPicturesStore((state) => state.keep);
  const days = useAlertPicturesStore((state) => state.deleteAfterDays);
  const [ready, setReady] = useState(false);
  const [asking, setAsking] = useState(false);
  // A refused Delete all: its line names the key as it reads now, and leaves with the last picture.
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState('');
  const key = useRef<HTMLButtonElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { setReady(true); }, []);

  if (!ready || count === null) return <div className="history-kept history-kept--wait" aria-hidden="true" />;

  const remove = async () => {
    setAsking(false);
    const answer = await deleteAllPictures();
    if (answer.result === 'failed') {
      setFailed(true);
      requestAnimationFrame(() => key.current?.focus());
      return;
    }
    setFailed(false);
    // How many it deleted, a picture kept after the question was asked among them.
    setSaid(deletedPictures(answer.count));
    requestAnimationFrame(() => lineRef.current?.focus());
  };

  return (
    <div className="history-kept">
      <div className="history-kept__words">
        <p ref={lineRef} tabIndex={-1} className="history-kept__line">{keptLineWords(alerts, count, keep, days)}</p>
        <p className="sr-only" role="status" aria-live="polite">{said}</p>
        {line === 'out-of-room' && (
          <p className="history-problem"><ProblemGlyph /><span>{OUT_OF_ROOM}</span></p>
        )}
        {failed && count > 0 && (
          <p className="history-problem" role="alert"><ProblemGlyph /><span>{deleteAllFailed(count)}</span></p>
        )}
      </div>
      {count > 0 && (
        <button
          ref={key}
          type="button"
          className="alert-pictures-key history-kept__key"
          aria-disabled={blocked ? 'true' : undefined}
          aria-describedby={blocked ? 'history-reload-first' : undefined}
          onClick={() => { if (!blocked) setAsking(true); }}
        >
          {deleteAllKey(count)}
        </button>
      )}
      {asking && (
        <DeleteQuestion
          question={deleteAllPicturesQuestion(count)}
          deleteWords={deletePicturesKey(count)}
          keepWords={count === 1 ? KEEP_IT : KEEP_THEM}
          onDelete={() => void remove()}
          onKeep={() => { setAsking(false); requestAnimationFrame(() => key.current?.focus()); }}
        />
      )}
      {blocked && count > 0 && <span className="sr-only">{RELOAD_FIRST}</span>}
    </div>
  );
}

export default KeptLine;
