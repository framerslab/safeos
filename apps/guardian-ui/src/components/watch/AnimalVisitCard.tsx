'use client';

import { useRef } from 'react';
import { useAnimalAlertStore, type DetectionHistoryEntry } from '../../stores/animal-alert-store';
import { visitLength } from '../../lib/animal-visits';
import { clockTime } from '../../lib/clock-time';
import { ProblemMark } from '../dashboard/Drawn';

export function AnimalVisitCard({ visit, active }: { visit: DetectionHistoryEntry; active: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const acknowledge = useAnimalAlertStore((state) => state.acknowledgeDetection);
  const time = clockTime(visit.timestamp);
  const label = `${visit.displayName}, ${time}`;
  const duration = active ? 'In view now' : visitLength(visit.timestamp, visit.lastSeen);
  return (
    <article className="watch-visit" aria-label={label}>
      {visit.frameData && <img className="watch-visit__photo" src={visit.frameData} alt={label} />}
      <div>
        <h3>{!visit.acknowledged && <ProblemMark />} {visit.displayName}</h3>
        <p>Came into view at {time}</p>
        {duration && <p>{duration}</p>}
        <div className="watch-action-row">
          {visit.frameData && (
            <button ref={open} type="button" className="key key--outline" aria-label={`Open picture of ${label}`}
              onClick={() => dialog.current?.showModal()}>Open picture</button>
          )}
          {!visit.acknowledged && (
            <button type="button" className="key key--outline" aria-label={`Mark as seen, ${label}`}
              onClick={() => acknowledge(visit.id)}>Mark as seen</button>
          )}
        </div>
      </div>
      {visit.frameData && (
        <dialog ref={dialog} className="watch-visit__dialog" aria-label={label} onClose={() => open.current?.focus()}
          onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
          <div>
            <img src={visit.frameData} alt={label} />
            <button type="button" className="key key--outline" onClick={() => dialog.current?.close()}>Close picture</button>
          </div>
        </dialog>
      )}
    </article>
  );
}
