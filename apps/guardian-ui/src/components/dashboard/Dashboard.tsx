/**
 * The dashboard
 *
 * Whether this device is watching and the one key that starts it, the four
 * ways to watch, the alerts since the person last looked, and the team's
 * address with the contact page, as on the guides, the FAQ and Help. A device whose
 * setup is not done sees the same page; its one key reads Start watching and
 * does setup's camera step first. The watching state reads a start call's
 * way (?way=).
 *
 * @module components/dashboard/Dashboard
 */

'use client';

import { useEffect, useState } from 'react';
import { ContactLine } from '@/components/visitor/ContactLine';
import { useBackendStatus } from '@/contexts/BackendStatusContext';
import { getAllSubjectProfiles, type SubjectProfileDB } from '@/lib/client-db';
import { useDeviceAlerts } from '@/lib/device-alerts';
import { sendsToServer } from '@/lib/picture-line';
import { useSetupState } from '@/lib/use-setup-done';
import { useWebSocket } from '@/lib/websocket';
import { useMonitoringStore } from '@/stores/monitoring-store';
import { useSettingsStore } from '@/stores/settings-store';
import { SinceYouLastLooked } from './SinceYouLastLooked';
import { WatchState } from './WatchState';
import { WaysToWatch } from './WaysToWatch';

/**
 * Every saved Lost and Found subject, read when the page opens and again each
 * time the person comes back to the tab, so a pet deleted in another tab is
 * not offered; null until first read, [] when the read fails.
 */
export function useSavedSubjects(): SubjectProfileDB[] | null {
  const [subjects, setSubjects] = useState<SubjectProfileDB[] | null>(null);
  useEffect(() => {
    let live = true;
    let reads = 0;
    const read = () => {
      const mine = ++reads;
      getAllSubjectProfiles()
        .then((saved) => {
          if (live && mine === reads) setSubjects(saved);
        })
        // A list that cannot be read counts as no pet saved.
        .catch(() => {
          if (live && mine === reads) setSubjects([]);
        });
    };
    const back = () => {
      if (document.visibilityState !== 'hidden') read();
    };
    read();
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);
  return subjects;
}

/**
 * On a device with its own server connected, the dashboard keeps that
 * server's socket open, which starts the device's session there, and adds the
 * alerts the server sends. safeos.sh as served connects to no server.
 */
function useServerAlerts(): void {
  const { status, config } = useBackendStatus();
  const addAlert = useMonitoringStore((state) => state.addAlert);
  const connected = status.api === 'connected' && !!config.apiUrl;
  useWebSocket(connected ? config.wsUrl : '', {
    onMessage: (message) => {
      if (message.type === 'alert') addAlert(message.payload);
    },
  });
}

export function Dashboard() {
  useServerAlerts();
  const setUp = useSetupState();
  const subjects = useSavedSubjects();
  const { status, newAlerts } = useDeviceAlerts();
  const { config } = useBackendStatus();
  const processingMode = useSettingsStore((state) => state.globalSettings.processingMode);
  return (
    <main className="dash">
      <WatchState
        setUp={setUp}
        subjects={subjects}
        newAlerts={status === 'ready' ? newAlerts.length : 0}
        serverSaved={sendsToServer(config.apiUrl, processingMode)}
      />
      <WaysToWatch setUp={setUp} subjects={subjects} />
      <SinceYouLastLooked />
      <ContactLine className="dash-contact" />
    </main>
  );
}

export default Dashboard;
