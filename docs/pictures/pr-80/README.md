# Every page takes the home page's type

Paired captures from CI. [Pictures run 46404793140](https://github.com/framerslab/safeos/actions/runs/46404793140)
The before build uses `5888e27d`, the base on master. The after build is for the pull request at `6fcf44b17e54894640dc97ee856e2733dfd73ea3`. The commits after it change the home page's recordings, these pictures, tests, the CI step that runs the type walk and the docs, and, after review, keys on pages these pictures do not show (Detection, Schedule, Escalation, the watch's calibration and settings, Wildlife, Export, Nap, Zones and Sounds), Lost and Found's full-screen pictures, the Resend guide's badge rows at narrow widths and the camera's error panel; the review fixes' own pictures are under "Review fixes" below.
Each picture is the whole page at that width, on a first visit.

| View | Before | After |
| --- | --- | --- |
| Dashboard, 390 px, light look | [Before](before/dashboard-390-light.png) | [After](after/dashboard-390-light.png) |
| Dashboard, 390 px, dark look | [Before](before/dashboard-390-dark.png) | [After](after/dashboard-390-dark.png) |
| Dashboard, 1280 px, light look | [Before](before/dashboard-1280-light.png) | [After](after/dashboard-1280-light.png) |
| Dashboard, 1280 px, dark look | [Before](before/dashboard-1280-dark.png) | [After](after/dashboard-1280-dark.png) |
| Settings, 390 px, light look | [Before](before/settings-390-light.png) | [After](after/settings-390-light.png) |
| Settings, 390 px, dark look | [Before](before/settings-390-dark.png) | [After](after/settings-390-dark.png) |
| Settings, 1280 px, light look | [Before](before/settings-1280-light.png) | [After](after/settings-1280-light.png) |
| Settings, 1280 px, dark look | [Before](before/settings-1280-dark.png) | [After](after/settings-1280-dark.png) |
| History, 390 px, light look | [Before](before/history-390-light.png) | [After](after/history-390-light.png) |
| History, 390 px, dark look | [Before](before/history-390-dark.png) | [After](after/history-390-dark.png) |
| History, 1280 px, light look | [Before](before/history-1280-light.png) | [After](after/history-1280-light.png) |
| History, 1280 px, dark look | [Before](before/history-1280-dark.png) | [After](after/history-1280-dark.png) |
| Lost and Found, 390 px, light look | [Before](before/lost-found-390-light.png) | [After](after/lost-found-390-light.png) |
| Lost and Found, 390 px, dark look | [Before](before/lost-found-390-dark.png) | [After](after/lost-found-390-dark.png) |
| Lost and Found, 1280 px, light look | [Before](before/lost-found-1280-light.png) | [After](after/lost-found-1280-light.png) |
| Lost and Found, 1280 px, dark look | [Before](before/lost-found-1280-dark.png) | [After](after/lost-found-1280-dark.png) |
| Help, 390 px, light look | [Before](before/help-390-light.png) | [After](after/help-390-light.png) |
| Help, 390 px, dark look | [Before](before/help-390-dark.png) | [After](after/help-390-dark.png) |
| Help, 1280 px, light look | [Before](before/help-1280-light.png) | [After](after/help-1280-light.png) |
| Help, 1280 px, dark look | [Before](before/help-1280-dark.png) | [After](after/help-1280-dark.png) |
| Post "Playwright fake camera", 390 px, light look | [Before](before/blog-playwright-fake-camera-ci-390-light.png) | [After](after/blog-playwright-fake-camera-ci-390-light.png) |
| Post "Playwright fake camera", 390 px, dark look | [Before](before/blog-playwright-fake-camera-ci-390-dark.png) | [After](after/blog-playwright-fake-camera-ci-390-dark.png) |
| Post "Playwright fake camera", 1280 px, light look | [Before](before/blog-playwright-fake-camera-ci-1280-light.png) | [After](after/blog-playwright-fake-camera-ci-1280-light.png) |
| Post "Playwright fake camera", 1280 px, dark look | [Before](before/blog-playwright-fake-camera-ci-1280-dark.png) | [After](after/blog-playwright-fake-camera-ci-1280-dark.png) |

## Review fixes

Before is the pull request at `4b1efb1f06a8dec6dc14f4e8d46103bf539d84bc`, after at `2eb00ed2456543ad163cc6de9b94df7858cae835`.

- Lost and Found's full-screen pictures at 1280 px: the question is an entry (20 px on 26, was 22 on 26) and the words under it body (18 on 28, were 18 on a 1.4 line). Screenshots the Lost & Found browser test takes with the pictures open and paused (`e2e/lost-found-words.spec.ts`), from the `settings-pictures` artifact of [CI run 46424243021](https://github.com/framerslab/safeos/actions/runs/46424243021) (before) and [CI run 46438999045](https://github.com/framerslab/safeos/actions/runs/46438999045) (after).
- Nap at 390 px: "Continue to Pre-Nap Test" is inactive until the safety notice is ticked as read, so it reads 400 (was 700). Cut from the whole-page captures of [Pictures run 46439288291](https://github.com/framerslab/safeos/actions/runs/46439288291) (before) and [Pictures run 46439304770](https://github.com/framerslab/safeos/actions/runs/46439304770) (after), 260 px from 3050 px down; nothing else on the page differs.

| View | Before | After |
| --- | --- | --- |
| Lost and Found's full-screen pictures, 1280 px, light look | [Before](review/before/lost-found-overlay-1280-light.png) | [After](review/after/lost-found-overlay-1280-light.png) |
| Lost and Found's full-screen pictures, 1280 px, dark look | [Before](review/before/lost-found-overlay-1280-dark.png) | [After](review/after/lost-found-overlay-1280-dark.png) |
| Nap's Continue key, 390 px, light look | [Before](review/before/nap-390-light-continue.png) | [After](review/after/nap-390-light-continue.png) |
| Nap's Continue key, 390 px, dark look | [Before](review/before/nap-390-dark-continue.png) | [After](review/after/nap-390-dark-continue.png) |
