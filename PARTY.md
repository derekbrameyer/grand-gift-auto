# Party night: GGA6 White Elephant

## Before guests arrive

Using the release zip? Double-click the Start file and follow the setup page that opens. The steps below are for running from source.

1. Laptop on the same Wi-Fi as your phone, plugged into the TV, power cable in, sleep/screensaver **off**.
2. `npm install` (once), then `npm start`. The server prints:
   - `TV (this laptop): http://localhost:3000/tv?host=1`: open this on the laptop and go full screen (F11 / Ctrl+Cmd+F).
   - `Remote (phone): http://<lan-ip>:3000/remote?t=…`: this link (or opening it from the terminal) pairs instantly, no PIN needed.
   - `Host PIN: ####`: what anyone scanning the TV's QR types in to take the remote. The TV never shows it.
   - Or just scan the QR the TV shows while no remote is connected, then enter the Host PIN.
3. On the phone, add it to the home screen. The token is remembered, so reopening the remote "just works".
4. Optional map tweaks: lobby only. Press **E** on the laptop (or phone → More → Map). Esc closes. Changes save as you go.
5. Optional clips: drop MP4s in `assets/clips/<folder>/` and list them in `assets/clips/clips.json` (the two entries in there are examples whose files don't exist; they're skipped).

Env vars if needed: `PORT` (3000), `TOKEN` (fixed remote token), `HOST_PIN` (fixed 4-digit pairing PIN), `DATA_DIR` (`data/`), `HOST_NAME`, `PUBLIC_URL` (tunnel link, see below).

## Optional: a tunnel link instead of the LAN

Home Wi-Fi is the most reliable choice — only bother with this if guests need to join over cellular, or you want HTTPS so Copy/Share work properly on the phone.

1. In a second terminal: `cloudflared tunnel --url http://localhost:3000` (or `ngrok http 3000`). It prints an `https://…` URL.
2. Start (or restart) the server with that URL: `PUBLIC_URL=https://xyz.trycloudflare.com npm start`, or pass `--public-url https://xyz.trycloudflare.com`.
   The banner then prints both a `Remote (phone)` LAN link and a `Remote (public)` tunnel link; the QR and `/api/host-token` switch to the tunnel link.
3. **Quick tunnels get a new URL every time you start them.** If you restarted only `cloudflared` (not the node server), update it without restarting the game:
   `curl -X POST http://localhost:3000/api/public-url -H 'content-type: application/json' -d '{"url":"https://new-url.trycloudflare.com"}'` — run this on the laptop itself, it only works from `localhost`. The TV's QR updates right away.
4. With the tunnel up, `/tv`, `/api/state`, `/recap` and `/gallery` are reachable by anyone with the link — that's fine, they're view-only and never carry the turn order. The remote itself still needs the Host PIN.

## Running the game

- **Lobby:** add people on the phone (Claus Crew tab) or just type names on the laptop and press Enter. Start game when everyone's in.
  A lowercase u/q/r/e/s typed into an *empty* name box is still a shortcut; type a capital first letter for names like "Uncle Ray".
- **Raids:** phone Play tab → tap a stash house (or Random) → type what it is → Reveal. Or Steal from the list.
  On the laptop: click a stash pin, type, Enter. Click a gift pin for Steal / Show card / Edit description.
- **Turn order** is secret: only the phone's Turn Order tab shows it (drag to reorder).
- **Final swap:** Keep my gift, or pick one to swap. Then the recap. **New game** from the recap.

## After the game: recap, saved copy, replay

- When the game reaches the recap, a copy is saved to `data/games/<date>_<start time>/`:
  `game.json` (the full action log, replayable), `recap.txt` (with play-by-play) and `recap.html` (a self-contained visual recap you can open anywhere, screenshot or send).
  It's re-saved if you edit or undo from the recap.
- **Text recap:** on the phone's recap screen, tap **Text recap**. Copy or Share it into the group text, and tick "Add the play-by-play" for the long version.
  **Visual recap** opens the same page on the phone.
  On the laptop the live version is `http://localhost:3000/recap`, and `http://localhost:3000/api/recap` is the plain text.
- **Replay a saved game on the TV:** stop the server, then `npm run replay -- data/games/<folder>` (or `npm run replay -- latest`), and open `http://localhost:3000/tv`.
  It plays the whole game back with all the moments, in a scratch folder, so your saved game is never touched.
  `REPLAY_SPEED=2 npm run replay -- latest` plays it twice as fast. Space still skips.
- Gift text: type it the way it reads in a sentence ("a new iPod", "fuzzy socks"). The jokes use it as typed ("Jen stole a new iPod"), and titles and cards capitalise the first letter for you.

## Laptop keyboard (phone died?)

| Key | Does |
|---|---|
| Space | Skip the current moment |
| U | Undo the last action (asks first) |
| R | Random raid |
| Q | Show / hide the remote QR |
| E | Map editor (lobby only) |
| S | Setup page: QR, Host PIN and display font (shows the PIN, so not mid-party) |
| Esc | Close the editor / popups |

## If something goes wrong

- **Wrong action:** Undo (phone Undo tab, or U). Undo works all the way back, even from the recap.
- **TV or phone froze / Wi-Fi blip:** reload the page. Both reconnect on their own every second and redraw from saved state.
- **Server crashed / laptop rebooted:** `npm start` again. The game is saved after every action in `data/game.json` (backups in `data/backups/`), so it picks up exactly where it was.
- **Lost the phone link:** press Q on the laptop and scan again, or read the URL from the terminal.
- **Someone leaves:** phone Claus Crew → tap them → Remove. Before they've played, they and one stash house go; after, their gift is locked and leaves with them.
- **Start over:** phone More → New game (clears players and gifts; options and the map stay). The old game is kept in `data/backups/`.
- **A phone you don't want still has the remote:** phone More → "Kick other remotes / change PIN". Every other paired phone is sent back to the PIN screen; yours keeps working and shows the new PIN to give out again.
- **Reset the PIN and token completely:** stop the server, delete `data/token.txt` and `data/pin.txt`, and `npm start` again. Both are regenerated and printed in the banner.

## Checks

- `npm test`: rules, stats, map, store and a live server run (25 players, kill -9 restart, undo).
- `/gallery`: every TV screen and phone screen in one page.
- `/tv?demo=<fixture>&fast=1` and `/remote?demo=<fixture>&app=<app>` show any single screen.
