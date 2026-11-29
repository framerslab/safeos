/**
 * The question every delete asks
 *
 * An alert dialog over a veil, named by its question, as the alert pictures'
 * question is: focus starts on the key that keeps, Escape keeps, and Tab
 * moves between its two keys alone. The page behind it holds still. Under
 * 480 px the two keys stand full width, the deleting key first; from 480 px
 * they share one row.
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
  // The page holds still behind the question: no wheel, touch or key scrolls it, and it scrolls
  // again once the question closes. The scrollbar's room stays, so nothing behind moves sideways.
  useEffect(() => {
    const root = document.documentElement;
    const before = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
    const gutter = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (gutter > 0) root.style.paddingRight = `${gutter}px`;
    return () => {
      root.style.overflow = before.overflow;
      root.style.paddingRight = before.paddingRight;
    };
  }, []);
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
