# Rimbook — Phase 16.7: Actual source review and worker-link card removal

## Actual finding
The worker-link card was still present in `workforce.js` despite the previous phase notes claiming it had been removed. The personal home rendered an optional card describing linking a worker profile.

## Fix performed
- Removed the optional worker-link card from the personal home UI.
- Preserved worker records and management functions.
- Added a source-level test to prevent this card from returning.

## Verification performed in this environment
- `node --check workforce.js`: passed.
- `npm test`: 59 passed, 0 failed.
- ZIP integrity check: performed after packaging.

## Important limitations
- Android build was not run locally because Gradle and Android SDK/ADB are not installed in this environment.
- APK installation and airplane-mode tests still need a real Android build and physical-device test.
- The service worker lists the local app shell for precaching, but offline behavior has not been physically tested.
- Voice functionality remains in the source. The native offline speech engine requires a first-time model download (about 99 MB), which is a significant usability limitation on unstable networks. The user has requested that voice recording/voice features be removed if they are not practical; this remains a pending cleanup decision/implementation.
