/**
 * The question every delete asks
 *
 * An alert dialog over a veil, named by its question, as the alert pictures'
 * question is: focus starts on the key that keeps, Escape keeps, and Tab
 * moves between its two keys alone. Under 480 px the two keys stand full
 * width, the deleting key first; from 480 px they share one row.
 *
 * @module components/history/DeleteQuestion
 */

'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface DeleteQuestionProps {
  question: string;
  deleteWords: string;
  keepWords: string;
  onDelete: () => void;
  onKeep: () => void;
}

export function DeleteQuestion({ question, deleteWords, keepWords, onDelete, onKeep }: DeleteQuestionProps) {
  const id = useId();
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { keepRef.current?.focus(); }, []);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onKeep();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      (document.activeElement === keepRef.current ? deleteRef : keepRef).current?.focus();
    }
  };
  return createPortal(
    <div className="alert-pictures-overlay history-question-veil">
      <div role="alertdialog" aria-modal="true" aria-labelledby={id} className="alert-pictures-question history-question" onKeyDown={onKeyDown}>
        <p id={id} className="history-question__words">{question}</p>
        <div className="history-question__keys">
          <button ref={deleteRef} type="button" className="alert-pictures-key" onClick={onDelete}>{deleteWords}</button>
          <button ref={keepRef} type="button" className="alert-pictures-key" onClick={onKeep}>{keepWords}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default DeleteQuestion;
