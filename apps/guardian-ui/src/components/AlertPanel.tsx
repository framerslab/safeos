/**
 * Alert Panel Component
 *
 * Displays active alerts with escalation management.
 *
 * @module components/AlertPanel
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useMonitoringStore, type Alert } from '../stores/monitoring-store';
import { isStaticMode, getApiUrl } from '../lib/env';
import { useSettingsStore } from '../stores/settings-store';
import { getSoundManager, type SoundType } from '../lib/sound-manager';
import { raisedByThisWatch } from '../lib/watch-sound';
import { cardTime } from '../lib/alert-event';
import { kindOfAlert } from '../lib/alert-pictures/rules';
import { announceAlert, announceSighting, levelWords } from '../lib/alert-pictures/words';
import { petNameOf } from '../lib/alert-pictures/pet-photo';
import { OpenPictureKey, PictureBlock, alertMoment } from './alert-pictures/PictureBlock';
import { PictureDialogHost } from './alert-pictures/PictureDialog';
import { ListLine } from './alert-pictures/ListLine';
import { KeyRow } from './alert-pictures/KeyRow';
import { ProblemMark } from './dashboard/Drawn';
import { Num } from './visitor/Num';
import { BellGlyph } from './watch/Glyphs';
import { AnimalVisitCard } from './watch/AnimalVisitCard';
import { animalVisitsReadFailed, useAnimalAlertStore, type DetectionHistoryEntry } from '../stores/animal-alert-store';
import { MAX_WILDLIFE_SIGHTINGS } from '../lib/storage-limits';
import Link from 'next/link';
import {
  IconInfo,
  IconBell,
  IconAlertTriangle,
  IconSiren,
  IconShieldAlert,
  IconVolume,
  IconVolumeOff,
  IconChevronUp,
  IconChevronDown,
} from './icons';

// =============================================================================
// Types
// =============================================================================

// Re-export for backwards compatibility
export type { Alert };

interface AlertPanelProps {
  alerts?: Alert[];
  onAcknowledge?: (alertId: string) => void;
  /** The panel's own mute key; the watch mutes from its bar instead. */
  showMute?: boolean;
  growAlerts?: boolean;
  visits?: readonly DetectionHistoryEntry[];
  inView?: ReadonlySet<string>;
  animals?: boolean;
}

// =============================================================================
// Constants
// =============================================================================

const SEVERITY_ICONS: Record<Alert['severity'], React.ComponentType<{ size?: number; className?: string }>> = {
  info: IconInfo,
  low: IconBell,
  medium: IconAlertTriangle,
  high: IconSiren,
  critical: IconShieldAlert,
};

// =============================================================================
// AlertPanel Component
// =============================================================================

export function AlertPanel({ alerts: propAlerts, onAcknowledge, showMute = true, growAlerts = true, visits, inView, animals }: AlertPanelProps) {
  const storeAlerts = useMonitoringStore((state) => state.alerts);
  // Alerts handed in are read already; the store's are once it has read them.
  const storeRead = useMonitoringStore((state) => state.alertsRead);
  const acknowledgeAlert = useMonitoringStore((state) => state.acknowledgeAlert);
  const effectiveVolume = useSettingsStore((state) => state.getEffectiveVolume());
  const globalMute = useSettingsStore((state) => state.globalMute);
  const emergencyModeActive = useSettingsStore((state) => state.emergencyModeActive);
  const escalationConfig = useSettingsStore((state) => state.alertEscalationLevels);
  
  const alerts = propAlerts || storeAlerts || [];
  const alertsRead = propAlerts !== undefined || storeRead;
  // A failed read of the saved alerts is not an empty history.
  const storeReadFailed = useMonitoringStore((state) => state.alertsReadFailed);
  const readFailed = propAlerts === undefined && storeReadFailed;
  const [escalationLevels, setEscalationLevels] = useState<Map<string, number>>(new Map());
  const escalationLevelsRef = useRef<Map<string, number>>(new Map());
  const [muted, setMuted] = useState(false);
  const [kindFilter, setKindFilter] = useState<string | null>(null);
  const quietAlerts = useRef(new Set<string>());
  const markVisits = useAnimalAlertStore((state) => state.acknowledgeDetections);
  // The loop that sounds for the top escalation level, and the sound it plays.
  const emergencyLoopRef = useRef<{ id: string; type: SoundType } | null>(null);
  const effectiveMuted = (muted || globalMute) && !emergencyModeActive;

  // Escalation engine (tick-based) so sounds reliably fire at level boundaries.
  useEffect(() => {
    const sortedLevels = [...(escalationConfig || [])].sort((a, b) => a.level - b.level);
    const maxLevel = sortedLevels.reduce((max, l) => Math.max(max, l.level), 1);

    const getLevelForAgeMs = (ageMs: number): number => {
      if (sortedLevels.length === 0) return 1;

      let cumulativeMs = 0;
      let level = sortedLevels[0]?.level ?? 1;

      for (const cfg of sortedLevels) {
        if (cfg.level === sortedLevels[0]?.level) {
          level = cfg.level;
          continue;
        }

        cumulativeMs += Math.max(0, cfg.delaySeconds) * 1000;
        if (ageMs >= cumulativeMs) {
          level = cfg.level;
        }
      }

      return level;
    };

    const cfgByLevel = new Map(sortedLevels.map((l) => [l.level, l]));

    const playLevel = (level: number, alert: Alert) => {
      const cfg = cfgByLevel.get(level);
      if (!cfg) return;

      // The top level sounds as the panel's one emergency loop, which the tick
      // below starts and stops for every alert at that level together.
      if (level >= maxLevel) return;

      // The alert's own level sets its volume: quiet hours in Emergency Only
      // sound a critical alert and silence the others.
      const critical = alert.severity === 'critical';
      const alertVolume = useSettingsStore.getState().getEffectiveVolume(alert.severity);
      const soundType = cfg.soundType as SoundType;
      if (muted || alertVolume <= 0) return;

      const volume = Math.max(0, Math.min(100, alertVolume * cfg.volumeMultiplier));
      getSoundManager().play(soundType, { loop: false, volume, critical });
    };

    const tick = () => {
      const now = Date.now();
      // Only the alerts of the running watch sound or grow louder. One left
      // unseen from an earlier watch stays in the list, silent. A Lost and
      // Found sighting sounds the pet's own alert at each of its alerts and
      // takes no part in the list's escalation.
      const unacknowledged = alerts.filter(
        (a) => !a.acknowledged && kindOfAlert(a) !== 'sighting' && raisedByThisWatch(a.id),
      );

      const nextLevels = new Map<string, number>();
      const held = new Set(unacknowledged.map(({ id }) => id));
      for (const id of quietAlerts.current) {
        if (!held.has(id)) quietAlerts.current.delete(id);
      }
      if (!growAlerts) unacknowledged.forEach(({ id }) => quietAlerts.current.add(id));

      for (const alert of unacknowledged) {
        if (quietAlerts.current.has(alert.id)) continue;
        const alertTime = alert.createdAt || alert.timestamp || new Date().toISOString();
        const ageMs = Math.max(0, now - new Date(alertTime).getTime());
        const targetLevel = getLevelForAgeMs(ageMs);
        const prevLevel = escalationLevelsRef.current.get(alert.id) ?? 0;
        const nextLevel = Math.max(prevLevel, targetLevel);

        nextLevels.set(alert.id, nextLevel);

        if (nextLevel > prevLevel) {
          playLevel(nextLevel, alert);
        }
      }

      const prevLevels = escalationLevelsRef.current;
      let changed = prevLevels.size !== nextLevels.size;

      if (!changed) {
        for (const [id, level] of nextLevels) {
          if ((prevLevels.get(id) ?? 0) !== level) {
            changed = true;
            break;
          }
        }
      }

      if (changed) {
        escalationLevelsRef.current = nextLevels;
        setEscalationLevels(nextLevels);
      }

      // One loop sounds while any unacknowledged alert is at the top level, and
      // it plays on through every run of this effect. A loop the sound module
      // does not hold is one that is not running, and is started again.
      const hasEmergency = Array.from(nextLevels.values()).some((level) => level >= maxLevel);
      const manager = getSoundManager();
      const loop = emergencyLoopRef.current;
      if (hasEmergency) {
        const cfg = cfgByLevel.get(maxLevel);
        const soundType = (cfg?.soundType as SoundType) || 'emergency';
        const playing = loop && manager.isActive(loop.id) ? loop : null;
        if (playing && playing.type !== soundType) {
          // The sound set for the top level changed: the old loop ends at once,
          // so the two never sound together.
          manager.stop(playing.id, 0);
        }
        if (!playing || playing.type !== soundType) {
          const volume = 100;
          const id = manager.play(soundType, {
            loop: true,
            forceMaxVolume: soundType === 'emergency',
            volume,
          });
          emergencyLoopRef.current = { id, type: soundType };
        }
      } else if (loop) {
        manager.stop(loop.id);
        emergencyLoopRef.current = null;
      }
    };

    tick();
    const interval = window.setInterval(tick, 500);
    // The loop is not stopped here: a new alert, an acknowledgement, a volume
    // change or a mute change runs this effect again, and the loop plays on.
    return () => window.clearInterval(interval);
  }, [alerts, escalationConfig, effectiveVolume, muted, growAlerts]);

  // The loop stops when the panel unmounts, at once: a fade would leave it
  // sounding beside the loop of a panel mounted next.
  useEffect(() => () => {
    const loop = emergencyLoopRef.current;
    if (loop) {
      getSoundManager().stop(loop.id, 0);
      emergencyLoopRef.current = null;
    }
  }, []);

  // Handle acknowledge
  const handleAcknowledge = useCallback(
    (alertId: string) => {
      // Remove from escalation tracking; the escalation tick will stop any looping
      // emergency audio once no emergency-level alerts remain.
      escalationLevelsRef.current.delete(alertId);
      setEscalationLevels((prev) => {
        const next = new Map(prev);
        next.delete(alertId);
        return next;
      });

      // The acknowledgement counts on this device whether or not a server answers,
      // and the alert stays in history marked acknowledged.
      if (onAcknowledge) {
        onAcknowledge(alertId);
      } else {
        acknowledgeAlert(alertId);
      }

      // Tell the server as well (skip in static mode)
      const apiUrl = getApiUrl();
      if (!isStaticMode() && apiUrl) {
        void fetch(`${apiUrl}/api/alerts/${alertId}/acknowledge`, { method: 'POST' }).catch((error) => {
          console.warn('[AlertPanel] The server did not record the acknowledgement:', error);
        });
      }
    },
    [onAcknowledge, acknowledgeAlert]
  );

  // Toggle mute
  const toggleMute = () => {
    if (globalMute) return;
    setMuted(!muted);
    // Non-emergency sounds are one-shot; emergency is stopped via acknowledge.
  };

  const unacknowledgedAlerts = alerts.filter((a) => !a.acknowledged);
  const acknowledgedAlerts = alerts.filter((a) => a.acknowledged);
  const newVisits = visits?.filter(({ acknowledged }) => !acknowledged) ?? [];
  const newCount = unacknowledgedAlerts.length + newVisits.length;
  const counts = new Map<string, number>();
  for (const visit of visits ?? []) counts.set(visit.displayName, 1 + (counts.get(visit.displayName) ?? 0));
  const filter = visits && visits.length >= 10 && kindFilter && counts.has(kindFilter) ? kindFilter : null;
  const inFilter = (visit: DetectionHistoryEntry) => !filter || visit.displayName === filter;
  const entries = watchEntries(filter ? [] : unacknowledgedAlerts, newVisits.filter(inFilter));
  const seenVisits = (visits ?? []).filter((visit) => visit.acknowledged && inFilter(visit));
  const seenAlerts = filter ? [] : acknowledgedAlerts;
  const seenCount = seenVisits.length + seenAlerts.length;
  const notificationsDenied = animals && typeof Notification !== 'undefined' && Notification.permission === 'denied';

  // Get the most recent unacknowledged alert for screen reader announcement
  const latestAlert = unacknowledgedAlerts[0];
  // A Motion, Sound or Picture change alert is read by its kind, level and time, not by its numbers.
  const latestKind = latestAlert ? kindOfAlert(latestAlert) : null;
  const newestVisit = newVisits[0];
  const announceVisit = newestVisit && (!latestAlert || newestVisit.timestamp > (Date.parse(cardTime(latestAlert) ?? '') || 0));

  return (
    <section className="watch-list" aria-labelledby="watch-list-name">
      {/* Screen reader live region for alert announcements */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announceVisit ? `${newestVisit.displayName} came into view` : latestAlert && (
          <span>
            {latestKind === 'sighting'
              ? announceSighting(petNameOf(latestAlert), alertMoment(latestAlert))
              : latestKind
                ? announceAlert(latestKind, latestAlert.severity, alertMoment(latestAlert))
                : `New ${latestAlert.severity} alert: ${latestAlert.message}.`}
            {/* A repeat often keeps the reading and severity; its count changes the words, so it is read. */}
            {(latestAlert.repeats ?? 0) > 0 &&
              ` Repeated ${latestAlert.repeats} ${latestAlert.repeats === 1 ? 'time' : 'times'}.`}
            {unacknowledgedAlerts.length > 1 &&
              ` ${unacknowledgedAlerts.length} total unacknowledged alerts.`}
          </span>
        )}
      </div>

      {/* The header row: the heading, and how many alerts are new */}
      <div className="watch-list__head">
        <h2 id="watch-list-name" className="watch-heading">Alerts</h2>
        {newCount > 0 && (
          <p className="watch-list__new">
            <ProblemMark />
            <span><Num>{newCount}</Num> new</span>
          </p>
        )}
        {visits && newCount > 0 && (
          <button type="button" className="key key--outline" onClick={() => {
            markVisits(newVisits.map(({ id }) => id));
            unacknowledgedAlerts.forEach(({ id }) => handleAcknowledge(id));
          }}>Mark all as seen</button>
        )}
        {showMute && <button
          onClick={toggleMute}
          disabled={globalMute}
          aria-label={effectiveMuted ? 'Unmute alerts' : 'Mute alerts'}
          aria-pressed={effectiveMuted}
          className={`p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-colors ${
            effectiveMuted
              ? 'bg-red-500/20 text-red-400'
              : 'bg-slate-700/50 text-slate-400 hover:text-white'
          } ${globalMute ? 'opacity-60 cursor-not-allowed' : ''}`}
        >
          {effectiveMuted ? (
            <IconVolumeOff size={20} aria-hidden="true" />
          ) : (
            <IconVolume size={20} aria-hidden="true" />
          )}
        </button>}
      </div>

      {/* An alert's picture, opened large over the watch */}
      <PictureDialogHost />

      {/* Said once: a device that ran out of room for pictures, or a window that keeps none */}
      <ListLine />

      {/* Storage this device refused: the list goes on in memory under the line. */}
      {readFailed && (
        <p className="watch-list__problem" role="status">
          <ProblemMark />
          <span>{ALERTS_NOT_SAVED}</span>
        </p>
      )}

      {animals && animalVisitsReadFailed() && (
        <p className="watch-list__problem" role="status">
          <ProblemMark />
          <span>The list could not be read on this device. Reload the page to try again.</span>
        </p>
      )}
      {notificationsDenied && (
        <div className="watch-list__notice">
          <p className="watch-list__problem">
            {globalMute ? 'Notifications are off in this browser.' : 'Notifications are off in this browser. The alert sounds on this device.'}
          </p>
          <Link href="/settings/notifications/" className="link-row">Notification settings</Link>
        </div>
      )}

      {/* Content */}
      <div className="watch-list__body">
        {(visits?.length ?? 0) >= MAX_WILDLIFE_SIGHTINGS && (
          <p>The last 100 visits are kept on this device. The oldest goes first. <Link href="/history/?view=local">Open History</Link></p>
        )}
        {(visits?.length ?? 0) >= 10 && (
          <div role="group" aria-label="Filter visits">
            <KeyRow className="watch-visit-filters">
              <button type="button" className="key key--outline" aria-pressed={filter === null} onClick={() => setKindFilter(null)}>All</button>
              {[...counts].map(([kind, count]) => (
                <button key={kind} type="button" className="key key--outline" aria-pressed={filter === kind}
                  onClick={() => setKindFilter(kind)}>{kind} {count}</button>
              ))}
            </KeyRow>
          </div>
        )}
        {entries.length === 0 && seenCount === 0 ? (
          alertsRead ? <EmptyState animals={animals} /> : <ListWaits />
        ) : (
          <div className="alert-card-list" role="list" aria-label="Watch entries">
            {entries.map((entry, index) => (
              <div role="listitem" key={'visit' in entry ? entry.visit.id : entry.alert.id}>
                {'visit' in entry ? <AnimalVisitCard visit={entry.visit} active={inView?.has(entry.visit.id) ?? false} /> : (
                  <AlertCard alert={entry.alert} form={index === 0 ? 'large' : 'small'}
                    escalationLevel={escalationLevels.get(entry.alert.id) || 1} onAcknowledge={handleAcknowledge} />
                )}
              </div>
            ))}

            {/* Acknowledged alerts (collapsed) */}
            {seenCount > 0 && (
              <AcknowledgedSection alerts={seenAlerts} visits={visits ? seenVisits : undefined} inView={inView} />
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// =============================================================================
// Sub-components
// =============================================================================

interface AlertCardProps {
  alert: Alert;
  /** The picture block's form: large for the newest card, small for the others. */
  form: 'large' | 'small';
  escalationLevel: number;
  onAcknowledge: (id: string) => void;
}

/** The level's icon and word, and how long ago the card's newest alert came. */
function CardHead({ alert }: { alert: Alert }) {
  const IconComponent = SEVERITY_ICONS[alert.severity];
  // A card that counts repeats shows the time of its newest alert.
  const timeAgo = getTimeAgo(cardTime(alert) || new Date().toISOString());
  return (
    <div className="alert-card__head">
      {kindOfAlert(alert) !== 'sighting' && (
        <span className="alert-card__level">
          {/* The level's word carries the meaning; its icon is not read. */}
          <span className="alert-card__icon" aria-hidden="true"><IconComponent size={18} /></span>
          <span>{levelWords(alert.severity)}</span>
        </span>
      )}
      <span className="alert-card__ago">{timeAgo}</span>
    </div>
  );
}

function AlertCard({ alert, form, escalationLevel, onAcknowledge }: AlertCardProps) {
  const repeats = alert.repeats ?? 0;
  // A Motion, Sound or Picture change alert shows its picture block in place of its message line.
  const kind = kindOfAlert(alert);

  // A Lost and Found sighting asks about the pet and has no level and no escalation.
  const sighting = kind === 'sighting';

  return (
    <div className="alert-card" data-alert-card="" data-form={kind ? form : undefined} data-kind={kind ?? undefined} data-alert-at={alertMoment(alert)} data-severity={alert.severity}>
      {/* Escalation indicator: the fourth level pulses until the card is acknowledged */}
      {!sighting && (
        <div
          className="alert-card__bar"
          data-escalation-bar=""
          data-level={Math.min(4, Math.max(1, escalationLevel))}
        />
      )}

      <CardHead alert={alert} />

      {kind ? (
        <PictureBlock alert={alert} form={form} />
      ) : (
        <div className="alert-card__picture">
          {alert.thumbnailUrl && (
            <img src={alert.thumbnailUrl} alt="Alert thumbnail" className="alert-card__thumbnail" />
          )}
          <p className="alert-card__message line-clamp-2">{alert.message}</p>
        </div>
      )}

      <div className="alert-card__foot">
        <span className="alert-card__counts">
          {!sighting && <span>Level {escalationLevel}</span>}
          {repeats > 0 && <span>Repeated {repeats} {repeats === 1 ? 'time' : 'times'}</span>}
        </span>
        {/* The card's keys keep one row; where they do not fit, the row scrolls inside itself. */}
        <KeyRow className="alert-card__keys">
          {kind && <OpenPictureKey alert={alert} />}
          <button type="button" onClick={() => onAcknowledge(alert.id)} className="alert-card__acknowledge">
            Acknowledge
          </button>
        </KeyRow>
      </div>
    </div>
  );
}

function watchEntries(alerts: readonly Alert[], visits: readonly DetectionHistoryEntry[]) {
  return [
    ...alerts.map((alert) => ({ at: Date.parse(cardTime(alert) ?? '') || 0, alert })),
    ...visits.map((visit) => ({ at: visit.timestamp, visit })),
  ].sort((a, b) => b.at - a.at);
}

interface AcknowledgedSectionProps {
  alerts: Alert[];
  visits?: readonly DetectionHistoryEntry[];
  inView?: ReadonlySet<string>;
}

function AcknowledgedSection({ alerts, visits, inView }: AcknowledgedSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const entries = watchEntries(alerts, visits ?? []);
  const count = entries.length;
  const shown = visits ? entries : entries.slice(0, 5);
  const words = visits ? `Seen (${count})` : `${count} acknowledged alert${count !== 1 ? 's' : ''}`;

  return (
    <div className="bg-slate-700/20">
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-label={visits ? undefined : `${expanded ? 'Collapse' : 'Expand'} ${words}`}
        className="w-full p-4 min-h-[52px] flex items-center justify-between text-slate-400 hover:text-white transition-colors"
      >
        <span className="type-word">
          {words}
        </span>
        {expanded ? (
          <IconChevronUp size={16} aria-hidden="true" />
        ) : (
          <IconChevronDown size={16} aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="divide-y divide-slate-700/30">
          {/* An acknowledged card of a kind that keeps a picture shows it, at full strength */}
          {shown.map((entry) => {
            if ('visit' in entry) {
              return <AnimalVisitCard key={entry.visit.id} visit={entry.visit} active={inView?.has(entry.visit.id) ?? false} />;
            }
            const { alert } = entry;
            return kindOfAlert(alert) ? (
              <div key={alert.id} className="alert-card" data-alert-card="" data-acknowledged="" data-form="small">
                <CardHead alert={alert} />
                <PictureBlock alert={alert} form="small" />
                <div className="alert-card__foot">
                  <KeyRow className="alert-card__keys">
                    <OpenPictureKey alert={alert} />
                  </KeyRow>
                </div>
              </div>
            ) : (
              <div key={alert.id} className="p-3 opacity-60" data-alert-card="" data-acknowledged="">
                <div className="flex items-center gap-2 type-word">
                  {(() => {
                    const Icon = SEVERITY_ICONS[alert.severity];
                    return <Icon size={14} className="text-slate-400 flex-shrink-0" aria-hidden="true" />;
                  })()}
                  <span className="text-slate-300 truncate">{alert.message}</span>
                  <span className="type-word text-slate-500 ml-auto">
                    {getTimeAgo(cardTime(alert) || new Date().toISOString())}
                  </span>
                </div>
              </div>
            );
          })}
          {count > shown.length && (
            <div className="p-3 text-center type-word text-slate-500">
              + {count - shown.length} more
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** No alert in the list, new or seen: where alerts show, or that none came while watching. */
function EmptyState({ animals }: { animals?: boolean }) {
  const isStreaming = useMonitoringStore(state => state.isStreaming);
  return (
    <div className="watch-list__empty">
      <BellGlyph />
      <p>{animals ? 'Nothing has come into view yet. Visits are listed here with their time and picture.'
        : isStreaming ? 'No alert so far.' : 'Alerts show here while this device watches.'}</p>
    </div>
  );
}

/** The saved alerts could not be read: this device's storage refuses them, so new ones are held in memory. */
export const ALERTS_NOT_SAVED = 'Alerts could not be saved on this device. They show here until you reload.';

/** Three bars where the entries go, while the saved alerts are read. */
function ListWaits() {
  return (
    <div className="watch-list__waits" aria-hidden="true">
      <span className="watch-list__wait" />
      <span className="watch-list__wait" />
      <span className="watch-list__wait" />
    </div>
  );
}

// =============================================================================
// Helpers
// =============================================================================

function getTimeAgo(timestamp: string): string {
  const seconds = Math.floor(
    (Date.now() - new Date(timestamp).getTime()) / 1000
  );

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export default AlertPanel;
