# Tallyfall

An original number-drop puzzle game for Android phones. Drop numbered tiles into a 7 by 7 well and set off chains.

## How to play

- Drag across the board to aim and lift your finger to drop a tile.
- A tile pops when its number equals the count of tiles in its row group, or the height of its column.
- Clay tiles hide a number. Each pop next to one chips it, and two chips reveal the number.
- Every so often a wave of clay rises from below. If a wave pushes a tile over the top, the game ends.
- Pops that set off more pops are chains, worth 10, 50, 120, 220 points a tile and up.

Two modes: **Steady** (waves start 28 drops apart and close in to 5) and **Surge** (a wave every 5 drops).

## Getting the APK

Every push to `main` runs the **Build APK** workflow, which builds the app and attaches `Tallyfall.apk` to a new release.

1. On your phone, open this repository's **Releases** page and download `Tallyfall.apk` from the newest release.
2. Open the file. Android will ask you to allow installs from your browser or file manager the first time.

The app works offline and asks for no internet access. Your game in progress and best scores stay on the phone.

## Signing and updates

Android only installs an update over an existing app when both are signed with the same key.

The app's signing key is `signing/tallyfall.p12`. The file is locked with a password that is not in the repository: it is the Actions secret `TALLYFALL_KEYSTORE_PASSWORD` (Settings, Secrets and variables, Actions). With that secret in place, every build is signed with the same key and installs over the last one, keeping saved scores.

Without the secret, for example in a fork, the build still works but is signed with a temporary key made during that build, so it cannot update an existing install.

## Layout

| Path | What it is |
| --- | --- |
| `app/src/main/assets/` | the game itself: `index.html`, `core.js` (rules), `game.js` (drawing, input, sound), `fonts.css` |
| `app/src/main/java/` | a small Android activity that shows the game full screen |
| `tests/core.test.js` | checks of the rules, run with `node tests/core.test.js` |
| `.github/workflows/build.yml` | the build |

To try a change without building, open `app/src/main/assets/index.html` in a browser.

## Credits

Fonts: Bagel Fat One and Golos Text, both under the SIL Open Font License.
