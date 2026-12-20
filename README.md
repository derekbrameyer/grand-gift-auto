# Grand Gift Auto 6: White Elephant host app

Your gift swap, but it's an open-world crime game. The TV becomes a city map where five gangs are sitting on everyone's gifts, and your phone is the remote. The app keeps the secret turn order, counts steals, locks gifts, roasts people in a group chat and ends with a recap.

**Website and downloads:** https://grandgiftauto.io

## Play it

1. Download the zip for your computer from [Releases](../../releases/latest). Node is included.
2. Unzip it and double-click `Start GGA6 (Windows).bat` or `Start GGA6 (Mac).command` (the first time on a Mac, allow it under System Settings, Privacy & Security, Open Anyway). On Linux run `./start.sh`.
3. The setup page opens in your browser. Put it on the TV, scan the QR with your phone and type the PIN.

`PARTY.md` is the night-of guide: shortcuts, undo, what to do when something breaks.

### The font

The big banners are designed for **Pricedown**, which we're not allowed to include. It's [free for desktop use](https://www.dafont.com/pricedown.font): install it on the laptop, or add the file on the setup page (press `S`). It's saved in `data/fonts/`. Without it the app uses Anton.

## Develop

Node 20+.

```
npm install
npm start        # prints the TV, remote and PIN
npm test
```

- `/tv?host=1` on the laptop (mouse control), `/remote` on the phone, `/gallery` for every component.
- `/tv?demo=<fixture>&fast=1` and `/remote?demo=<fixture>&app=<app>` show any screen in a fixed state.
- `RULES.md` is the source of truth for the game logic; `src/rules/` and its tests follow it exactly.
- `tools/package.sh` builds the release zips; pushing a `v*` tag runs it in GitHub Actions and publishes a release.
- The website lives in `docs/` (GitHub Pages, from the `/docs` folder).

## Make it yours

- Group-chat lines: `content/jokes.json`.
- Video clips for steals and wipe-outs: `assets/clips/` + `clips.json`.
- Gang portraits: `assets/gangs/<gang-slug>.jpeg`.
- The map: press `E` in the lobby.

---

An unofficial fan parody made for a family gift swap. Not affiliated with, endorsed by or connected to any game publisher or its games. Code is MIT licensed (see LICENSE). Fonts: Anton, Barlow, Inter and Kaushan Script under the SIL Open Font License.
