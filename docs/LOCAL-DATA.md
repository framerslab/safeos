# Local data and settings

SafeOS keeps saved frames, alert pictures, reference photos, account records and custom
sounds in IndexedDB. Preferences use localStorage. Neither storage is an account vault:
other scripts running on the same site can read browser storage.

## Clearing and signing out

### Where each delete is

Every delete asks once first, says what goes and how many, and says it cannot be
undone. Nothing here has an undo: a deleted alert or picture leaves this device's
store and every open tab at once.

| What goes | Where | What stays |
| --- | --- | --- |
| One alert with its picture | History, **Delete alert** on its row | Every other alert |
| Several alerts with their pictures | History, **Select**, tick the rows or **Select all**, then **Delete {n} alerts** | The rows not ticked |
| Alerts older than a day or a week, the rows Show or the search lists, or everything | History, **Clear history** | Settings, pets, sounds and setup |
| Every alert picture, People's and Wildlife's among them | History's line above the list, Settings → Detection and the watch's settings, **Delete all {n} alert pictures** | The alerts' words |
| One picture | The opened picture's **Delete picture** (an alert's, People's or Lost and Found's) | An alert's words |
| People's or Lost and Found's saved pictures | The gallery's **Delete all {n} pictures**, or its ticked pictures | A Lost and Found sighting's words in History |
| A pet with its saved pictures | Lost and Found, the pet's delete | The sightings' words |
| Everything on this device | Settings → Data on this device, **Clear all data on this device** | Nothing; setup starts again |

**Keep alert pictures** and **Delete pictures after** hold for every way to watch.
A People alert keeps its picture in its record in `intrusion_frame`, and a Wildlife
sighting in its entry in `safeos-animal-alerts`; with the switch off, each is saved
with its time and words and no picture. **Delete pictures after**, **Delete all
{n} alert pictures** and the count of kept pictures reach them as they reach
`alert_picture`, and a deleted picture leaves the record's frame and thumbnail
empty. People's copy of its alerts in local storage, `safeos-security`, keeps no
picture: version 1 of that key drops the pictures an earlier version wrote there
the first time the app reads it. The count reads People's pictures apart from the
others, so one that cannot be read leaves the rest counted, and it is read again
whenever an alert is saved, trimmed or deleted in any tab. Wildlife's pictures are
chosen from the list as the browser holds it for every tab, and a delete the
browser refuses to write keeps them and says the delete failed. Turning the
switch off deletes no picture already kept.

History's deletes take the watch's alerts (each with its picture), the Lost and Found
and People frames in `match_frame` and `intrusion_frame` in one transaction of the
`safeos-guardian` database, and Wildlife's sightings from `safeos-animal-alerts`.
Each alert's picture leaves the row in `alert_picture` that says the person deleted it,
as Delete picture does, so a save of that picture that waits (for room, or behind
another write) writes nothing afterwards; an alert whose own save failed, listed from
memory, goes with the picture it shows. A sighting whose delete the browser refuses to
write stays in view. History reports the refusal and leaves the saved list from
other tabs intact.

People's gallery removes the thumbnails for each confirmed deletion as it happens.
If the gallery cannot read the saved pictures again, it reports the read failure.
A picture whose delete was refused keeps its retry message as you browse the open
viewer. Close and Escape return keyboard focus to the picture's button, or to the
gallery heading if that picture is gone, including when its delete finishes after
the viewer closed.
A delete names the entries at the press, so an alert a running watch adds meanwhile
stays. Clear history counts from a full read of the stores each time it opens, and its
age choices count at the time of that read: Delete deletes what the panel counted. A
read the browser refuses counts nothing and offers no choice. While a reload notice
stands (another tab updated SafeOS), every deleting key says "Reload this page before
deleting." and acts on nothing, and a row's or the select bar's delete question open
when the notice comes closes.

Changing the saved server address clears the old server's History rows and
cancels pending actions there. A server session belongs to the server that
issued it. History, Webhooks, Export, Notifications, Test alerts, Admin, the
live connection (on that server's host and port) and the session's own requests send its
token only to that server; the address is compared by scheme, host (in any letter case, with or
without its default port) and path. The live connection comes back without a reload once the
saved address names that server again. A session saved before SafeOS kept its
server is bound, on the next load, to the server that takes its token; while no
server answers for it, it stays with the address saved at that load, also on
later loads, while the browser cannot read its saved sessions, and when another
address is saved while set-up reads or checks it. Restored while no address is saved, it
goes to no server, and a server saved later gives this browser a new session. Kept by
the browser, it is bound to the address saved as a page loads, so pages that start no set-up
(History, Webhooks, Export, Admin) send it to no address saved later; when storage refuses
to keep that binding, a sync sends it nowhere. When the
newly saved server cannot be reached, the session of the server used before
stays on this device, its token goes nowhere, and saving that server's address
again uses it once more. Sign out ends a session at the server that issued it.
A History delete that answers after you move to the other server tab leaves
focus and its words with the tab you are on; one that answers just before
another tab saves another server address moves no focus.

**Settings → Data on this device → Clear all data on this device** clears the records in both SafeOS
databases, including microphone recordings and uploaded sounds. It resets local
monitoring state, schedules and appearance preferences and removes the SafeOS
service-worker caches. It deletes alert pictures with the alerts, and a picture being
saved when the clear comes is not written, so it cannot restore an earlier picture after
clearing. Every open tab closes the picture it has open and shows none of the deleted pictures.
The page reloads only after clearing succeeds. A failed operation displays an
error and can be retried.

The key asks in place first: "Clear all data on this device? Alerts, pictures,
pets, sounds and settings leave this device, and setup starts again. This cannot
be undone." with **Clear all data** and **Cancel**; Cancel clears nothing. The worker stores the site again on the next
load with a connection. When the browser reports the device offline, the question
adds "SafeOS will not open again until you are back online." and nothing is
cleared until Clear all data is pressed. The question follows the connection
while it is open; a connection lost before the page heard of it makes the first
press show that sentence, and a second press clears.

Data on this device also counts what this device keeps (alerts, Wildlife
sightings among them, saved pictures, the alert pictures kept among them, pets
and sounds of your own) and exports
the settings as a file, `safeos-settings-<yyyy-mm-dd>.json`, with the look and
text (`look`) and the notification choices (`notifications`), never a key a
server needs. When the device's databases cannot be read, the page says "Could
not count what this device keeps." and its keys still work.

**Log Out** and **Clear Session** clear personal data before completing
sign-out. They retain the device's server connection so the next account can
sign in to the same server. Clear all data on this device also removes that connection. Saved frames, history, subjects, sounds and settings do not carry over
to the next person using that browser. Both actions also remove this device's
setup record, so the next person goes through setup again. Export
anything you want to keep first.
This removes local copies; it does not delete records held by a connected server.
Log Out asks the server to end the session and waits at most 15 seconds for its
answer; with no answer by then it clears this browser all the same.

Either clear in one tab signs the other open tabs out. The browser tells each
open tab of the clear; the tab then drops its session and profile, its session
requests and profile saves in flight change nothing, and a page that waited on
session set-up is let go at once. A profile change made in an open tab once the
clear has finished writes nothing and fails as not saved, also before the
browser has told that tab; once told, the tab has no session to save under
until it makes one or is reloaded. A session that a tab made after the clear
had finished is kept when the tab is told of that clear late. A clear that
fails partway, which takes a failure of the browser's storage, can have signed
the other open tabs out already: a tab whose saved session was not deleted
finds it again at its next load.

A session answer that arrives after either clear, in this tab or another, is
dropped and leaves the tab signed out, unless the tab has made a new session
since: that session is kept as it is. A session answer is also dropped, with no
clear, once the tab holds a session made after the request was sent: an answer
to the saved session check of a page load, or to an earlier session request,
does not replace it. A profile change answered after such a clear is not
written to this browser, and a change made before the clear whose turn to be
saved comes after it is not sent. A change the clear cancelled is not put back
on screen in the tab that made it, so nothing of the cleared session is written
to local storage again. Clear all on Monitor clears only the alert history and
stops neither.

## Saved preferences

Settings has no Save Changes key. The alert volume, at the top of Settings →
Alert sounds, saves to this device the moment it moves and the row says
**Saved**; it sets the volume monitoring and sound playback use. A browser that
refuses this site's storage keeps the change for the visit, the row says "Not
saved. This browser is not keeping settings.", and Settings, and each page under
it, says at its top that the browser is not keeping settings. A device too full
to take the settings keeps the change for the visit too, and the row and the top
of each settings page say the same. The line goes once a later write of the
settings is kept. Motion sensitivity, audio sensitivity and
alert volume use the same values as the monitor controls. A volume of zero stays
zero.
The **Spoken alert voice** choice is kept on this browser. Choose an online
voice separately on each browser where you want it to speak.

Emergency alarms retain their explicit full-volume behavior. Quiet hours are
saved to the shared schedule settings from both Settings → Quiet hours and
Notification Settings. Earlier saved preferences are imported once per account, or once for
the browser without an account. Values explicitly saved on this browser take
precedence, including zero values, and are read by the first import only: a
later account import keeps the values in effect where this browser saved one, so
a change made since is not undone. Account sensitivity and volume are imported
only when they differ from a new session's defaults; account quiet hours are
imported only when both times are set. Creating a session therefore preserves
the sensitivity, volume and quiet hours already in effect. While a set time's
setting is on, an import leaves the sensitivity and volume at the set time's
values and takes the quiet hours. Later edits use the shared store. Account preferences remain compatible with the server profile.

Where the profile lives decides a profile save. For a session on a server,
the change is sent to the server and its answer decides: when the server takes
it, this browser's copy is written too, and a failed copy does not fail the
save. With no server address set, such a save fails as when the server did not
take it. For a session that lives only in this browser, this browser's write
decides. A profile request that has no answer within 15 seconds counts as not
taken. Saves under one session run one after another, and a change that was not
taken is put back to the profile the save before it left. A change whose turn
comes once the tab holds another session, or once all local data was cleared,
is neither sent nor written and fails as not saved. A change of a browser-only
session whose write such a clear cancelled fails as not saved too. A change the
server takes stays taken, also when its answer comes after such a clear: the
save succeeds, and no copy of it is written to this browser. After such a clear
no change is put back. A change whose turn comes under a reload notice is
refused before anything is changed or sent, as one made under the notice is.
When a change was not saved, Settings shows
"Failed to save settings." Notification Settings shows "The server did not take
the change. Save again when you are connected." when the server did not take
it, and "Notification settings were not saved. Try again." when this browser
did not write it; its switches keep what was set, so Save again sends that.
Nothing sends a failed change later. The display
name in the account menu and the settings panel's controls say so where the
change was made. A page that reloads without an answer from the server takes
its profile from this browser's copy.

Email and SMS provider secrets entered in Notification Settings stay in page
memory. They are omitted from browser storage, and older saved secrets are
removed when that page opens. Leaving or reloading the page discards the typed
secrets. **Clear provider secrets** clears them immediately. Test messages send
the entered credentials to the configured SafeOS server. For unattended server
notifications, configure providers on that server.

## What the dashboard keeps

Three keys in local storage hold what the dashboard says:

- `safeos-last-way`: the way the last watch ran with and, for Lost and Found, the id of the pet it looked for. Start watching starts that way.
- `safeos-watch-session`: when the last watch started, the last time it was known to run (written once a minute and when the page is hidden) and when it ended. A page closed without running its code writes no end, and the dashboard then says "The last watch ran until at least {time}."
- `safeos-history-seen`: the ids of the alerts and frames this browser held, not marked as seen, the first time one of the app's pages opened in this version. They never count as new. The key is written once.

The People library keeps up to 100 pictures in IndexedDB. The oldest seen
pictures make room first, followed by the oldest unseen pictures. Opening an
older library over the limit applies the same rule.

An alert is new while none of its records is marked as seen; no clock time decides it. When the frame limit (500 Lost and Found frames, 100 of People's) removes the only frames of an alert marked as seen, the first frame it keeps of that alert is marked, so the alert stays seen. When a removed frame leaves a gap of more than 30 seconds that cuts the alert in two, the first frame of each part is marked. The limit cuts alerts from the same frames History counts, so a frame under the alert threshold joins no alert there either. Each Lost and Found frame saved from this version carries `alerted`, true when the check that saved it raised the alert; a frame saved earlier is judged against the alert threshold as it is set. Open tabs tell each other of saved, marked and deleted alerts and of a running watch on the browser's BroadcastChannel, which reaches no server. A browser with no BroadcastChannel passes the same words through local storage under `safeos-tab-message`, written and removed at once, and the tab that watches or starts a watch keeps `safeos-tab-watch` there (the tab, its way and when it wrote the note) until its watch ends; Clear all data on this device removes both. Whether this window's storage ends when the window closes is checked once a visit and kept in session storage as `safeos-window-storage`. Clear all data on this device removes all four.

Opening History marks as seen the alerts that were new when it opened, once for each opening and once its list has been read. An alert that arrives while History is open, or while its list is still being read, stays new, and a list that could not be read marks nothing. When History opens before the device's alerts have first been read, and another tab changes them before History marks, the opening marks nothing, since no clock tells which alert came later. Opened from another page of the app, whose alerts were read before, it marks as above.

Wildlife's sightings are one list in local storage, `safeos-animal-alerts`, that every open tab writes; each write starts from the list as stored, so no tab takes back another's mark or delete. Clearing History saves the time of the clear with the cleared list, in the same write, and every tab's later write keeps the newest such time, so a sighting a tab could not save before the clear (a device out of room) is not written back by that tab's next save.

Two limits stand. Local storage has no lock across tabs, so a mark another tab writes in the moment this tab reads, merges and writes Wildlife's list can be lost; no case has been seen that does this, and moving the list to IndexedDB is a change of its own. Wildlife shows its watch as running while its animal check starts: a check that cannot start ends the watch, and a start that never settles has no time limit.

## Optional server and model status

A server address saved in Backend Settings takes effect on static hosts as well
as self-hosted builds. With no saved address, static builds remain local-only.
Clearing the address returns to the build's default. A saved WebSocket address
is used when a server is configured.

Backend Settings and AI Models ask the SafeOS server for its model status. The
browser does not connect directly to Ollama. Configure Ollama on the SafeOS
server; private container addresses need not be reachable from a phone. A failed
server status check is reported as unavailable. A connected server with no
installed models is shown as an empty list, not an offline server.

## Controls and notifications

Navigation displays a GitHub link without fetching a star count. Opening that
link contacts GitHub; on the app's pages it opens in a new tab, as the
footer's links to other sites do there, so a running watch goes on. Model
downloads remain separate network requests.

Browser notifications show only while **Send browser notifications** is on in
Settings → Notifications (on until it is turned off), and the browser allows
them. They use an existing service-worker registration when available,
including on phones that reject the page Notification constructor. Desktop
installations without a worker use a guarded constructor fallback. Delivery
failure does not interrupt in-app alerts. Opening a local notification focuses an
existing tab without navigating away from a camera page. This does not enable background push
subscriptions or guarantee delivery when the app is closed.

The nap camera test stays active through ordinary renders and is stopped when
the page unmounts. Global keyboard shortcuts defer to focused buttons and other
interactive controls for activation and widget navigation keys, preserving native
Space activation. Unrelated shortcuts, including Help, remain available.

Admin review controls map the server's flag fields, send its accepted review
statuses and display an error when the server rejects an action. Admin measurements
that the server does not supply are shown as unavailable.

## Regression coverage

The UI Jest suite renders the affected pages and components with Testing Library.
Browser storage, media, notifications and network edges are faked. CI runs those
regressions alongside the existing suites, type checks, lint and builds.
