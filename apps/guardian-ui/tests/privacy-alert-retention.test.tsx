/** @jest-environment jsdom */
import React from 'react';
import { render, screen } from '@testing-library/react';
import PrivacyPage from '@/app/privacy/page';
it('states who sees saved alerts, the limits, what a clear and a sign-out reach and the tab update guidance', () => {
  const { container } = render(<PrivacyPage />);
  expect(container.textContent).not.toContain('per person');
  expect(container.textContent).not.toContain('moves to the new profile');
  expect(screen.getByText(/Alerts saved in this browser are shown to anyone who uses SafeOS in this browser, until someone signs out or clears local data\./)).toBeTruthy();
  expect(screen.getByText(/A session that expires and is replaced does not change what is shown\./)).toBeTruthy();
  expect(screen.getByText(/Alerts saved before this update stay until you dismiss them or use the existing clear controls, and do not count toward the limits\./)).toBeTruthy();
  expect(screen.getByText(/A SafeOS tab opened before this update keeps the earlier limit until it is closed or reloaded: each monitoring alert it saves leaves only the newest 100 monitoring alerts\./)).toBeTruthy();
  expect(screen.getByText(/New alerts are limited to 100 monitoring alerts and 500 alerts overall in this browser\./)).toBeTruthy();
  expect(screen.getByText(/Acknowledged alerts are removed first, oldest first; if all remaining alerts are unacknowledged, the oldest leave first\./)).toBeTruthy();
  expect(screen.getByText(/Alerts are never removed because of their age; their pictures are, after the time you choose\./)).toBeTruthy();
  expect(screen.getByText(/Clear all data on this device, on Settings, Data on this device, also removes recorded sounds, alert pictures and the offline cache\./)).toBeTruthy();
  expect(screen.getByText(/Signing out, in any tab, clears the alerts and their pictures, frames, recordings and personal settings saved in this browser, for every tab; the server connection is kept\./)).toBeTruthy();
  expect(screen.getByText(/Another tab that is still open may go on showing its alerts until it is reloaded, and it stops receiving alerts from a configured server until then\./)).toBeTruthy();
  expect(screen.getByText(/When SafeOS is updated in another tab, this tab stops saving and asks you to reload\. If an older tab holds the update back, close other SafeOS tabs, then reload this page\./)).toBeTruthy();
  expect(screen.getByText(/While either notice is shown, new alerts in this tab are shown but not saved, and acknowledging, dismissing or clearing alerts is not saved\./)).toBeTruthy();
  expect(screen.getByText(/The notice does not stop alerts from a configured server: the tab keeps the session this browser holds for it and makes no new one, or makes one if it holds none or the server has ended the one it holds\./)).toBeTruthy();
  expect(screen.getByText(/One case differs: a session that ran out on this device just as the notice came is kept, and alerts from a configured server pause in that tab until it is reloaded\./)).toBeTruthy();
  expect(screen.getByText(/Everything already saved comes back as it was after you reload\. If an update of your saved history cannot finish, the page says so; nothing is deleted, and a reload tries again\./)).toBeTruthy();
  expect(container.textContent).not.toContain('Clear All Local Data');
  expect(screen.getByText(/November 26, 2026/)).toBeTruthy();
});

it('says what an alert keeps, where, for how long and how to delete it', () => {
  const { container } = render(<PrivacyPage />);
  const page = (container.textContent ?? '').replace(/\s+/g, ' ');
  for (const sentence of [
    'On this device, SafeOS keeps what it saves in this browser’s own storage: your settings and the Animals page’s visits, with their pictures, in its localStorage; alerts, alert pictures, Lost & Found’s sightings and People’s pictures in its IndexedDB; People’s alerts and your pets’ photos in both.',
    'Alert pictures are not sent to that server.',
    'Alert pictures: For each Motion and Picture change alert on the monitor page, SafeOS keeps the camera\'s picture of the moment and, where it can mark what changed, a box round it and a close-up of that box.',
    'A box over more than half of the picture has no close-up, and a Picture change over more than half of the picture has no box.',
    'A Sound alert keeps the picture with no box, and a Lost & Found alert keeps the camera\'s picture with a box round the part like your pet\'s photos.',
    'A People alert and an Animals visit keep the camera\'s picture of the moment with no box.',
    'They are kept in this browser on this device, in its IndexedDB and the Animals page\'s in its localStorage; Frame, which runs safeos.sh, never receives them.',
    'With Keep alert pictures off, no alert keeps a picture, and pictures already kept stay until they are deleted.',
    'They are deleted after the time you choose under Keep alert pictures (3 days unless you choose 1, 7 or 30 days, or until you delete them); the alert\'s words stay in History.',
    'A picture is also deleted with its alert when the alert leaves under the limits above.',
    'You can delete one picture from where it opens, and all of them with Delete all alert pictures in History, Settings, Detection and the watch\'s settings.',
    'History deletes an alert with its picture: Delete alert on its row, Select for several, and Clear history for those older than a day or a week, or everything.',
    'Each delete asks first and cannot be undone. Clear all data on this device and signing out delete them too.',
    'SafeOS sends alert pictures to no server, a server you connect yourself included.',
    'Anyone who can open SafeOS in this browser can see the alerts and their pictures.',
    'If the camera sees a street, a shared path or a neighbour\'s home, the law where you live may treat its pictures as more than a private matter, and Keep alert pictures says what to do.',
    'If you turn on Show the picture in alert notifications, the picture shows in the notification, and on some phones on the lock screen, to anyone who can see this device.',
  ]) {
    expect(page).toContain(sentence);
  }
});

it('distinguishes browser clearing from records kept on a configured server', () => {
  render(<PrivacyPage />);
  expect(screen.queryByText('All data lives in your browser')).toBeNull();
  expect(screen.queryByText('Delete your browser data = delete everything')).toBeNull();
  expect(screen.getByText(/clearing browser data removes only this device/i)).toBeTruthy();
  expect(screen.getByText(/records on a configured server are not deleted/i)).toBeTruthy();
});
