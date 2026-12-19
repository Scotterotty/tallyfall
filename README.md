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

Without a signing key of your own, each build is signed with a temporary key made during that build. Android only installs an update over an existing app when both are signed with the same key, so to move to a newer build you would uninstall the old one first, which clears saved scores.

To keep one key across builds, create a keystore and add these repository secrets (Settings, Secrets and variables, Actions):

| Secret | Value |
| --- | --- |
| `TALLYFALL_KEYSTORE_B64` | the keystore file, base64 encoded |
| `TALLYFALL_KEYSTORE_PASSWORD` | its password (used for both the store and the key) |
| `TALLYFALL_KEY_ALIAS` | the key's alias (optional, defaults to `tallyfall`) |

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
