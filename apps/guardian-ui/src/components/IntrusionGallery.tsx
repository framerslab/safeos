'use client';

/**
 * Intrusion Gallery Component
 * 
 * Displays captured intrusion frames with timestamps, person counts,
 * and export/delete functionality.
 * 
 * @module components/IntrusionGallery
 */

import { useState, useEffect, useCallback, useId, useRef, type RefObject } from 'react';
import {
  IconDownload,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconAlertTriangle,
  IconClock,
} from './icons';
import { moreThanWatchAllows, peopleInView, peopleAtTime, timeWords } from '../lib/alert-pictures/words';
import { DeleteQuestion } from './history/DeleteQuestion';
import { KeyRow } from './alert-pictures/KeyRow';
import { ProblemGlyph } from './alert-pictures/Glyphs';
import {
  DELETE_THIS_PICTURE, PICTURE_ALONE_QUESTION, PICTURE_REFUSED, allRefused, deleteAllPicturesKey, deleteSelectedPicturesQuestion,
  READ_FAILED, TRY_AGAIN, deleteSomePicturesKey, deletedPicturesWords, openPictureName, peopleDeleteAllQuestion, selectionRefused,
  tickPictureName,
} from '../lib/gallery-delete-words';
import {
  readAllIntrusionFrames,
  deleteIntrusionFrame,
  clearAllIntrusionFrames,
  acknowledgeIntrusionFrame,
  exportIntrusionFrames,
  getIntrusionStats,
  type IntrusionFrameDB,
} from '../lib/client-db';
import { useSecurityStore } from '../stores/security-store';

// =============================================================================
// Types
// =============================================================================

interface IntrusionStats {
  totalIntrusions: number;
  unacknowledged: number;
  last24Hours: number;
  last7Days: number;
  averagePersonCount: number;
}

// =============================================================================
// Sub-Components
// =============================================================================

/** Focus left with a key that is gone: it stands on the page itself. */
const focusIsLost = () => !document.activeElement || document.activeElement === document.body;

interface FrameCardProps {
  frame: IntrusionFrameDB;
  isSelected: boolean;
  onSelect: () => void;
  onView: (opener: HTMLButtonElement | null) => void;
}

function FrameCard({
  frame,
  isSelected,
  onSelect,
  onView,
}: FrameCardProps) {
  const openerRef = useRef<HTMLButtonElement>(null);
  const overLimit = frame.personCount > frame.allowedCount;
  const timeAgo = getTimeAgo(frame.timestamp);

  return (
    <div
      className={`relative group rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
        isSelected
          ? 'border-emerald-500 ring-2 ring-emerald-500/50'
          : frame.acknowledged
          ? 'border-slate-700 opacity-75'
          : 'border-red-500/50 hover:border-red-400'
      }`}
      onClick={() => onView(openerRef.current)}
    >
      {/* Thumbnail */}
      <div className="aspect-video bg-slate-800 relative">
        {frame.thumbnailData ? (
          <img
            src={frame.thumbnailData}
            alt={peopleAtTime(frame.personCount, frame.timestamp)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-600">
            <IconAlertTriangle size={32} />
          </div>
        )}

        {/* The key that opens the picture from the keyboard. A pointer's press goes through it to the
            card, as before; Tab reaches it, and Enter or Space opens the picture. */}
        <button
          ref={openerRef}
          type="button"
          className="absolute inset-0 w-full h-full pointer-events-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400"
          aria-label={openPictureName(timeWords(frame.timestamp))}
          onClick={(e) => { e.stopPropagation(); onView(e.currentTarget); }}
        />

        {/* Selection: a tick box named for its picture, 24 px in a 44 px target */}
        <label
          className="absolute bottom-0 left-0 w-11 h-11 flex items-center justify-center cursor-pointer"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            className="look-tick"
            checked={isSelected}
            onChange={onSelect}
            aria-label={tickPictureName(timeWords(frame.timestamp))}
          />
        </label>

        {/* Acknowledged indicator */}
        {frame.acknowledged && (
          <div className="absolute bottom-2 right-2 p-1 bg-slate-800/80 rounded">
            <IconCheck size={14} className="text-emerald-400" />
          </div>
        )}
      </div>

      {/* Info bar */}
      <div className="p-2 bg-slate-800">
        <p className="type-label text-white">{peopleInView(frame.personCount)}</p>
        {overLimit && <p className="type-word text-slate-300">{moreThanWatchAllows}</p>}
        <div className="flex items-center justify-between type-word">
          <span className="text-slate-400 flex items-center gap-1">
            <IconClock size={12} />
            {timeAgo}
          </span>
        </div>
      </div>
    </div>
  );
}

interface FrameViewerProps {
  frame: IntrusionFrameDB;
  onAcknowledge: () => void;
  onDelete: () => void;
  deleting: boolean;
  failed: boolean;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
  hasPrevious: boolean;
  hasNext: boolean;
}

function FrameViewer({
  frame,
  onAcknowledge,
  onDelete,
  deleting,
  failed,
  closeRef,
  onClose,
  onPrevious,
  onNext,
  hasPrevious,
  hasNext,
}: FrameViewerProps) {
  const title = useId();
  useEffect(() => { closeRef.current?.focus(); }, [closeRef, frame.id]);
  // Acknowledge leaves once it is done: focus that stood on it goes to Close, and focus put elsewhere stays.
  useEffect(() => { if (frame.acknowledged && focusIsLost()) closeRef.current?.focus(); }, [closeRef, frame.acknowledged]);
  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className="relative max-w-4xl w-full max-h-full overflow-y-auto bg-slate-900 rounded-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-700 flex items-center justify-between">
          <div>
            <h3 id={title} className="type-entry text-white">{peopleInView(frame.personCount)}</h3>
            <p className="type-word text-slate-400">
              {new Date(frame.timestamp).toLocaleString()}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="alert-pictures-key"
          >
            Close
          </button>
        </div>

        {/* Image */}
        <div className="relative aspect-video bg-black">
          {frame.frameData ? (
            <img
              src={frame.frameData}
              alt={`${peopleAtTime(frame.personCount, frame.timestamp)}.`}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-600">
              <IconAlertTriangle size={64} />
            </div>
          )}

          {/* Navigation buttons */}
          {hasPrevious && (
            <button
              type="button"
              onClick={onPrevious}
              aria-label="Previous picture"
              className="absolute left-4 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center bg-black/50 rounded-full text-white hover:bg-black/70"
            >
              <IconChevronLeft size={24} aria-hidden="true" />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              onClick={onNext}
              aria-label="Next picture"
              className="absolute right-4 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center bg-black/50 rounded-full text-white hover:bg-black/70"
            >
              <IconChevronRight size={24} aria-hidden="true" />
            </button>
          )}

          {/* Detection boxes overlay */}
          {frame.detections.map((detection, index) => {
            const [x, y, width, height] = detection.bbox;
            return (
              <div
                key={index}
                className="absolute border-2 border-red-500"
                style={{
                  left: `${(x / 320) * 100}%`,
                  top: `${(y / 240) * 100}%`,
                  width: `${(width / 320) * 100}%`,
                  height: `${(height / 240) * 100}%`,
                }}
              />
            );
          })}
        </div>

        {/* Details */}
        <div className="p-4 grid grid-cols-3 gap-4 border-t border-slate-700">
          <div className="text-center">
            <div className="type-numeral text-red-400">
              {frame.personCount}
            </div>
            <div className="type-word text-slate-500">People in view</div>
          </div>
          <div className="text-center">
            <div className="type-numeral text-slate-300">
              {frame.allowedCount}
            </div>
            <div className="type-word text-slate-500">Allowed</div>
          </div>
          <div className="text-center">
            <div className="type-numeral text-red-400">
              +{Math.max(0, frame.personCount - frame.allowedCount)}
            </div>
            <div className="type-word text-slate-500">Excess</div>
          </div>
        </div>

        {/* Its keys: Acknowledge while unacknowledged, and Delete picture, which asks first */}
        <div className="p-4 border-t border-slate-700 flex flex-col sm:flex-row gap-2">
          {failed && (
            <p className="flex items-start gap-2 text-white sm:basis-full" role="alert">
              <ProblemGlyph />
              <span>{PICTURE_REFUSED}</span>
            </p>
          )}
          {!frame.acknowledged && (
            <button type="button" className="alert-pictures-key" onClick={onAcknowledge}>Acknowledge</button>
          )}
          <button
            type="button"
            className="alert-pictures-key"
            aria-disabled={deleting ? 'true' : undefined}
            onClick={() => { if (!deleting) onDelete(); }}
          >
            {deleting ? 'Deleting…' : DELETE_THIS_PICTURE}
          </button>
        </div>

        {/* Notes */}
        {frame.notes && (
          <div className="px-4 pb-4">
            <div className="p-3 bg-slate-800 rounded type-word text-slate-300">
              {frame.notes}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface StatsBarProps {
  stats: IntrusionStats;
}

function StatsBar({ stats }: StatsBarProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="type-entry text-red-400">{stats.totalIntrusions}</div>
        <div className="type-word text-slate-500">Total Events</div>
      </div>
      <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="type-entry text-yellow-400">{stats.unacknowledged}</div>
        <div className="type-word text-slate-500">Unreviewed</div>
      </div>
      <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="type-entry text-slate-300">{stats.last24Hours}</div>
        <div className="type-word text-slate-500">Last 24h</div>
      </div>
      <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="type-entry text-slate-300">{stats.averagePersonCount}</div>
        <div className="type-word text-slate-500">Avg Persons</div>
      </div>
    </div>
  );
}

// =============================================================================
// Helper Functions
// =============================================================================

function getTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);

  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;

  return new Date(timestamp).toLocaleDateString();
}

// =============================================================================
// Main Component
// =============================================================================

interface IntrusionGalleryProps {
  className?: string;
  limit?: number;
}

export function IntrusionGallery({ className = '', limit }: IntrusionGalleryProps) {
  const [frames, setFrames] = useState<IntrusionFrameDB[]>([]);
  const [stats, setStats] = useState<IntrusionStats | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewingFrame, setViewingFrame] = useState<IntrusionFrameDB | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  // Deleting: the question asked, the count being deleted, what was refused.
  const [asking, setAsking] = useState<{ kind: 'one'; id: string } | { kind: 'selected'; ids: string[] } | { kind: 'all'; count: number } | null>(null);
  const [deletingCount, setDeletingCount] = useState<number | null>(null);
  const [refusedIds, setRefusedIds] = useState<Set<string>>(() => new Set());
  const [problem, setProblem] = useState<string | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [said, setSaid] = useState('');
  const lastRead = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const viewerOpenedFrom = useRef<HTMLButtonElement | null>(null);
  const askedFrom = useRef<HTMLElement | null>(null);

  // Load frames
  // A read the browser refuses is not an empty gallery: the pictures on screen stay, and a line says so.
  const loadFrames = useCallback(async (showLoading = true) => {
    const read = ++lastRead.current;
    if (showLoading) setIsLoading(true);
    try {
      const [loadedFrames, loadedStats] = await Promise.all([
        readAllIntrusionFrames(),
        getIntrusionStats(),
      ]);
      if (read !== lastRead.current) return;
      setFrames(limit ? loadedFrames.slice(0, limit) : loadedFrames);
      setStats(loadedStats);
      setReadFailed(false);
    } catch (error) {
      if (read !== lastRead.current) return;
      console.error('[IntrusionGallery] Failed to load frames:', error);
      setReadFailed(true);
    } finally {
      if (read === lastRead.current) setIsLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    loadFrames();
  }, [loadFrames]);

  // Handle selection
  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(frames.map((f) => f.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  // Handle actions
  const handleAcknowledge = async (id: string) => {
    await acknowledgeIntrusionFrame(id);
    await loadFrames(false);
    setViewingFrame((open) => (open && open.id === id ? { ...open, acknowledged: true } : open));
  };

  const ask = (question: NonNullable<typeof asking>) => {
    askedFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setAsking(question);
  };
  const keep = () => {
    setAsking(null);
    const from = askedFrom.current;
    requestAnimationFrame(() => from?.focus());
  };
  // After a bulk delete and its read, focus that left (with the question, or with a heading the read
  // replaced) goes to an open picture's Close key or the gallery heading; focus a person has moved,
  // as into a picture opened while the read waited, stays.
  const focusHeading = () => requestAnimationFrame(() => { if (focusIsLost()) (closeRef.current ?? headingRef.current)?.focus(); });
  const closeViewer = () => {
    setViewingFrame(null);
    const opener = viewerOpenedFrom.current;
    requestAnimationFrame(() => (opener?.isConnected ? opener : headingRef.current)?.focus());
  };

  // One picture, from its viewer: the next picture shows, or the viewer closes after the last.
  const deleteOne = async (id: string) => {
    setAsking(null);
    setDeletingCount(1);
    const index = frames.findIndex((f) => f.id === id);
    const answer = await deleteIntrusionFrame(id);
    setDeletingCount(null);
    if (answer === 'failed') {
      setRefusedIds((previous) => new Set(previous).add(id));
      // The question's Delete picture left with it: focus goes to the picture's Close key.
      requestAnimationFrame(() => { if (focusIsLost()) closeRef.current?.focus(); });
      return;
    }
    setRefusedIds((previous) => new Set([...previous].filter((refused) => refused !== id)));
    const rest = frames.filter((f) => f.id !== id);
    setFrames(rest);
    setSelectedIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
    setSaid(deletedPicturesWords(1));
    const next = rest[Math.min(index, rest.length - 1)] ?? null;
    setViewingFrame((open) => open?.id === id ? next : open);
    // Focus that left with the deleted picture goes to the open picture's Close key, or, with the
    // viewer closed (after the last picture, or closed while the delete was on its way), to the
    // gallery heading.
    const recover = () => requestAnimationFrame(() => { if (focusIsLost()) (closeRef.current ?? headingRef.current)?.focus(); });
    recover();
    setStats(null);
    // The read can swap the empty gallery's heading for the gallery's own, taking focus with it.
    void loadFrames(false).then(recover);
  };

  const deleteSelected = async (ids: string[]) => {
    setAsking(null);
    setDeletingCount(ids.length);
    const refused: string[] = [];
    const deleted = new Set<string>();
    for (const id of ids) {
      if ((await deleteIntrusionFrame(id)) === 'failed') refused.push(id);
      else deleted.add(id);
    }
    setDeletingCount(null);
    setSelectedIds(new Set(refused));
    setProblem(refused.length > 0 ? selectionRefused(refused.length) : null);
    if (deleted.size > 0) {
      setRefusedIds((previous) => new Set([...previous].filter((id) => !deleted.has(id))));
      setFrames((previous) => previous.filter((frame) => !deleted.has(frame.id)));
      setViewingFrame((open) => open && deleted.has(open.id) ? null : open);
      setStats(null);
      setSaid(deletedPicturesWords(deleted.size));
    }
    await loadFrames(false);
    focusHeading();
  };

  const deleteAll = async (count: number) => {
    setAsking(null);
    setDeletingCount(count);
    const answer = await clearAllIntrusionFrames();
    setDeletingCount(null);
    setProblem(answer === 'failed' ? allRefused(count) : null);
    if (answer === 'deleted') {
      setRefusedIds(new Set());
      setFrames([]);
      setViewingFrame(null);
      setSelectedIds(new Set());
      setStats(null);
      setSaid(deletedPicturesWords(count));
    }
    await loadFrames(false);
    focusHeading();
  };

  const handleExport = async (format: 'json' | 'csv') => {
    setIsExporting(true);
    try {
      const ids = selectedIds.size > 0 ? Array.from(selectedIds) : undefined;
      const result = await exportIntrusionFrames(format, ids);
      const blob = new Blob([result.data], {
        type: format === 'json' ? 'application/json' : 'text/csv',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('[IntrusionGallery] Export failed:', error);
    } finally {
      setIsExporting(false);
    }
  };

  // Handle viewer navigation
  const viewingIndex = viewingFrame
    ? frames.findIndex((f) => f.id === viewingFrame.id)
    : -1;

  const handlePreviousFrame = () => {
    if (viewingIndex > 0) {
      setViewingFrame(frames[viewingIndex - 1]);
    }
  };

  const handleNextFrame = () => {
    if (viewingIndex < frames.length - 1) {
      setViewingFrame(frames[viewingIndex + 1]);
    }
  };

  // Empty state
  if (!isLoading && frames.length === 0 && !readFailed) {
    return (
      <div className={`bg-slate-900 border border-slate-700 rounded-xl p-8 text-center ${className}`}>
        <IconAlertTriangle size={48} className="mx-auto text-slate-600 mb-4" />
        <h3 ref={headingRef} tabIndex={-1} className="type-entry text-slate-400 mb-2">
          No saved pictures
        </h3>
        <p className="sr-only" role="status">{said}</p>
        <p className="type-body text-slate-500">
          Pictures show here when more people are in view than the watch allows.
        </p>
      </div>
    );
  }

  return (
    <div className={`bg-slate-900 border border-slate-700 rounded-xl overflow-hidden ${className}`}>
      {/* Header */}
      <div className="p-4 border-b border-slate-700">
        {/* The heading, Delete all and the two downloads on one line where
            they fit. On a narrow screen each stands under the one before,
            whole: the heading, then Delete all, then the downloads' row. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4" data-people-head="">
          <h2 ref={headingRef} tabIndex={-1} className="mr-auto type-entry text-white flex items-center gap-2">
            <IconAlertTriangle size={20} className="text-red-400" />
            People history
          </h2>
          {frames.length > 0 && (
            <button
              type="button"
              className="alert-pictures-key"
              aria-disabled={deletingCount !== null ? 'true' : undefined}
              onClick={() => { if (deletingCount === null) ask({ kind: 'all', count: frames.length }); }}
            >
              {deletingCount !== null && !viewingFrame ? `Deleting…` : deleteAllPicturesKey(frames.length)}
            </button>
          )}
          <div className="flex flex-nowrap gap-2">
            <button
              onClick={() => handleExport('json')}
              disabled={isExporting || frames.length === 0}
              className="px-3 py-1.5 type-key-rest bg-slate-700 text-slate-300 rounded hover:bg-slate-600 disabled:opacity-50 flex items-center gap-1"
            >
              <IconDownload size={14} />
              JSON
            </button>
            <button
              onClick={() => handleExport('csv')}
              disabled={isExporting || frames.length === 0}
              className="px-3 py-1.5 type-key-rest bg-slate-700 text-slate-300 rounded hover:bg-slate-600 disabled:opacity-50 flex items-center gap-1"
            >
              <IconDownload size={14} />
              CSV
            </button>
          </div>
        </div>

        {/* Stats */}
        {stats && <StatsBar stats={stats} />}
      </div>

      <p className="sr-only" role="status">{said}</p>
      {problem && (
        <p className="px-4 py-2 flex items-start gap-2 text-white" role="alert">
          <ProblemGlyph />
          <span>{problem}</span>
        </p>
      )}
      {readFailed && (
        <div className="px-4 py-2 flex flex-wrap items-center gap-3 text-white">
          <p className="flex items-start gap-2" role="alert">
            <ProblemGlyph />
            <span>{READ_FAILED}</span>
          </p>
          <button type="button" className="alert-pictures-key" onClick={() => void loadFrames()}>{TRY_AGAIN}</button>
        </div>
      )}

      {/* The ticked pictures: how many, Select all or none, Cancel, and their delete */}
      {selectedIds.size > 0 && (
        <div className="px-4 py-2 bg-slate-800 border-b border-slate-700 flex flex-col gap-2" data-people-select-bar="">
          <span className="type-word text-slate-200" role="status">
            {selectedIds.size} selected
          </span>
          {/* One row: where the keys do not fit it scrolls inside itself, with a previous and a next key */}
          <KeyRow className="alert-pictures-keys--start">
            <button type="button" onClick={selectedIds.size === frames.length ? clearSelection : selectAll} className="alert-pictures-key">
              {selectedIds.size === frames.length ? 'Select none' : `Select all ${frames.length}`}
            </button>
            <button type="button" onClick={clearSelection} className="alert-pictures-key">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => ask({ kind: 'selected', ids: Array.from(selectedIds) })}
              className="alert-pictures-key"
            >
              {deleteSomePicturesKey(selectedIds.size)}
            </button>
          </KeyRow>
        </div>
      )}

      {/* Loading state */}
      {isLoading ? (
        <div className="p-8 text-center">
          <div className="animate-spin w-8 h-8 border-2 border-slate-600 border-t-emerald-500 rounded-full mx-auto" />
        </div>
      ) : (
        /* Grid */
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[600px] overflow-y-auto">
          {frames.map((frame) => (
            <FrameCard
              key={frame.id}
              frame={frame}
              isSelected={selectedIds.has(frame.id)}
              onSelect={() => toggleSelection(frame.id)}
              onView={(opener) => {
                viewerOpenedFrom.current = opener;
                setRefusedIds(new Set());
                setViewingFrame(frame);
              }}
            />
          ))}
        </div>
      )}

      {/* Frame Viewer Modal */}
      {viewingFrame && (
        <FrameViewer
          frame={viewingFrame}
          onAcknowledge={() => void handleAcknowledge(viewingFrame.id)}
          onDelete={() => ask({ kind: 'one', id: viewingFrame.id })}
          deleting={deletingCount !== null}
          failed={refusedIds.has(viewingFrame.id)}
          closeRef={closeRef}
          onClose={closeViewer}
          onPrevious={handlePreviousFrame}
          onNext={handleNextFrame}
          hasPrevious={viewingIndex > 0}
          hasNext={viewingIndex < frames.length - 1}
        />
      )}

      {asking?.kind === 'one' && (
        <DeleteQuestion question={PICTURE_ALONE_QUESTION} deleteWords={DELETE_THIS_PICTURE} keepWords="Keep it" onDelete={() => void deleteOne(asking.id)} onKeep={keep} />
      )}
      {asking?.kind === 'selected' && (
        <DeleteQuestion
          question={deleteSelectedPicturesQuestion(asking.ids.length)}
          deleteWords={deleteSomePicturesKey(asking.ids.length)}
          keepWords={asking.ids.length === 1 ? 'Keep it' : 'Keep them'}
          onDelete={() => void deleteSelected(asking.ids)}
          onKeep={keep}
        />
      )}
      {asking?.kind === 'all' && (
        <DeleteQuestion
          question={peopleDeleteAllQuestion(asking.count)}
          deleteWords={deleteSomePicturesKey(asking.count)}
          keepWords={asking.count === 1 ? 'Keep it' : 'Keep them'}
          onDelete={() => void deleteAll(asking.count)}
          onKeep={keep}
        />
      )}
    </div>
  );
}

export default IntrusionGallery;
