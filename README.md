# Selah for Windows and Mac

A small desktop app around https://luminaworship.base44.app. It holds no copy of Selah's
code, so changes published in Base44 reach it without a new installer. Selah itself does
the offline work. This app adds what a browser cannot:

- the audience and stage screens open full screen on the projector by themselves
- videos start with sound, and MIDI works, without permission prompts
- the computer stays awake while a screen is showing
- a test that presses keys on a Stream Deck (menu Stream Deck, version 7.4 or newer), not yet used by slides
- a warning before closing Selah while the audience screen is up

## Make a release

1. Raise `version` in `package.json` and commit.
2. On GitHub, choose Releases, then Draft a new release. Enter a new tag such as `v1.0.1` and publish it.
3. GitHub builds both installers, installs and opens each on a real Windows and Mac
   machine, and only then attaches them to a release.

These addresses always give the newest version:

- `https://github.com/jayeshnaran/selah-desktop/releases/latest/download/Selah-Windows.exe`
- `https://github.com/jayeshnaran/selah-desktop/releases/latest/download/Selah-Mac.dmg`

## Signing

Without signing, Windows and macOS warn people before opening the app. For the Mac, add
these repository secrets: `CSC_LINK` (Developer ID certificate as base64 .p12),
`CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID`.
Windows needs its own certificate or Microsoft's cloud signing service, set up separately.

## Work on it

`npm install`, then `npm start`. `npm test` checks the rules for screens and sign-in.
