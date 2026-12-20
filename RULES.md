# RULES.md: White Elephant rules (the source of truth)

The house rules the app ships with. The engine in `src/rules/` must follow this file exactly. Anything marked **(setting)** is a field in `settings` with the default shown, editable from the remote's Options before Start.

## The rules, as players hear them

1. Everyone brings one wrapped gift. Each one shows up as a **stash house** on the map, held by a gang.
2. The app picks a secret turn order. You find out it's your turn when your name comes up.
3. On your turn, either **raid a stash house** (open a new gift: pick one on the map, or let the app pick at random) or **steal** a recovered gift from someone else.
4. Opening is permanent.
5. If your gift is stolen, you go right away: raid a new stash house or steal from someone else.
6. **No instant steal-back.** A gift that was just stolen can't be stolen again until the next turn, which begins when someone raids a stash house. **(setting `freezeJustStolen` = true)**
7. A gift **locks** on its **3rd** steal. Nobody can steal it after that. **(setting `lockAfterSteals` = 3)**
8. When every stash house is raided, the player who picked first may do **one last swap** with anyone, or keep their gift. **(setting `finalSwap` = true)** They can't take a locked gift. **(setting `finalSwapCanTakeLocked` = false)**
9. If someone has to leave after opening a gift, they lock it and take it with them.
10. There's no spending cap shown anywhere.

## Model

```
Player  { id, name, joinedAt, leftAt|null }
Gift    { id, gang, x, y, spotId|null,          // stash house placement (world coords)
          opened:boolean, label:string,          // typed description, '' until revealed
          holderId|null, steals:number, locked:boolean,
          openedBy|null, openedTurn|null }
Game    { phase: 'lobby'|'raids'|'finalSwap'|'recap',
          order: [playerId],                     // SECRET. Never sent to the TV.
          turn: number,                          // 1-based turn counter shown on the TV
          turnPlayerId,                          // whose "real" turn it is (index into order)
          activePlayerId,                        // who must act now (differs during a steal chain)
          pending: null | { kind:'raid', giftId } // stash house targeted, waiting for the description
          frozenGiftIds: [],                     // gifts stolen during the current turn (rule 6)
          wipedOut: [gang],                      // in the order they fell
          settings: { lockAfterSteals: 3, freezeJustStolen: true, finalSwap: true, finalSwapCanTakeLocked: false,
                      finalSwapCanGiveLocked: true, useSpawnSpots: true, spawnInTurf: true,
                      wipedTurfGrey: true, jokes: true, momentSpeed: 'normal' } }
```

The order is shuffled with a seeded RNG. The seed is stored in the `startGame` action, so replay is deterministic. Undo of `startGame` discards the seed.

## Actions

`apply(state, action) -> { state, events }`. `events` are the TV moments and chat triggers to play. Invalid actions throw `RuleError` with a plain-English message, which the remote shows as a toast.

| Action | Allowed when | Effect |
|---|---|---|
| `addPlayer {name, spawn:{x,y,gang,spotId}}` | any phase except `recap` | Adds the player and one stash house at `spawn`. The server picks the spawn from the map + options before calling `apply`, so replay stays pure. In `raids`, the player is appended to the end of `order`. Event `stashSpawned`. |
| `removePlayer {id}` | any phase except `recap` | Before they've played and holding nothing: remove the player and one **unopened** stash house (theirs if it's still unopened, else a random unopened one, seeded). If they hold a gift, they **leave with it**: the gift is set `locked=true` and keeps `holderId`, the player gets `leftAt`, and the pin stays on the map with a lock icon and "{name} (left)". It can't be stolen or swapped, and it appears in the recap. Removing the active player mid-chain throws "Finish this steal first." Event `playerLeft`. |
| `renamePlayer {id,name}` | any time | |
| `respawnStash {giftId, spawn}` | `lobby` | Moves an unopened stash house. |
| `startGame {seed}` | `lobby`, ≥ 2 players, gifts ≥ players | `phase='raids'`, shuffle `order`, `turn=1`, active = order[0]. Event `turnStart{first:true}`. |
| `targetRaid {giftId, random:boolean}` | `raids`, active holds nothing, gift unopened, no pending | `pending = {kind:'raid', giftId}`. Event `raidStart`. Random picks are made by the server (seeded) before `apply`. |
| `cancelRaid` | pending raid | Clears pending (mis-tap). |
| `reveal {label}` | pending raid | The gift opens: `opened=true`, `label`, `holderId=active`, `openedBy`, `openedTurn`. The turn ends: clear `frozenGiftIds`, `turn += 1`, the next turn goes to the next player in `order` after `turnPlayerId` **who holds nothing**. Events `secured`, then `wipedOut{gang}` if that was the gang's last unopened stash house, then `turnStart` or the phase change. If no unopened gifts remain: `finalSwap` (if enabled and the first player in `order` is still in the game), else `recap`. |
| `steal {giftId}` | `raids`, active holds nothing, no pending, gift opened, not held by active, not locked, not frozen (when `freezeJustStolen`) | `steals += 1`; if `steals >= lockAfterSteals` then `locked = true`. The gift moves to active and goes into `frozenGiftIds`. The victim becomes active (event `stolen`, then `turnStart{robbed:true}` for the victim). |
| `setLabel {giftId,label}` | gift opened | Fixes a typo. No moment. |
| `finalSwap {giftId}` | `finalSwap` | The first picker trades gifts with the holder of `giftId`. Blocked if the target is locked and `!finalSwapCanTakeLocked`. Blocked if the picker's own gift is locked and `!finalSwapCanGiveLocked`. Doesn't count as a steal and doesn't change pips. Event `swapped`, then `recap`. |
| `keepGift` | `finalSwap` | Event `kept`, then `recap`. |
| `reorder {order}` | any phase, remote only | Fix-up tool. It must be a permutation of current players. |
| `setOption {key,value}` | `lobby` | |
| `undo` | any time | Reverts the last accepted game action (see below). Editor actions have their own undo. |

### Error messages (exact wording)

- Own gift: "That's already yours."
- Frozen: "That gift was just stolen. It's safe until the next turn."
- Locked: "That gift is locked. It's been stolen 3 times." (use the real number)
- Not your move: "{name} already has a gift. It's {active}'s pick."
- Raid while one is pending: "Finish revealing the last stash house first."
- Start with too few players: "Add at least 2 people first."

## Events (drive the TV)

`stashSpawned{giftId}`, `playerLeft{playerId, giftId?}`, `turnStart{playerId, turn, first?, robbed?, final?}`, `raidStart{giftId, random}`, `secured{giftId, playerId}`, `stolen{giftId, from, to, steals, locked}`, `wipedOut{gang}`, `phase{to}`, `swapped{a, b}`, `kept{playerId}`, `undone`. The TV queues them in order (CLAUDE.md rule 6). Each event also feeds the joke picker.

## Recap stats (`src/rules/stats.js`, computed from the action log)

- **Naughtiest Player:** the most successful `steal` actions made. Ties list both.
- **Most Robbed:** the most times a gift was taken from them.
- **Hottest Gift:** the highest `steals` (ties: the one stolen most recently), shown with "stolen N times".
- **Longest Steal Chain:** the most consecutive `steal` actions with no `reveal` between them. Show the count and the turn range ("6 in a row, turns 11-16").
- **Last Gang Standing:** the gang whose last stash house fell last (the final entry in `wipedOut`).

## Edge cases the tests must cover

- Steal your own gift → "That's already yours."
- Steal a gift stolen earlier this turn (including by the original owner in the chain) → the frozen error.
- Steal a locked gift → the locked error.
- Chain: A steals from B, B steals from C, C steals from D, D raids. The turn ends, the frozen list clears, `turn` goes up by 1, and the next turn goes to the next player in order **who holds nothing**. A, B, C and D are all skipped.
- 3rd steal (across turns) locks the gift. The `stolen` event has `locked:true`.
- After a raid, a previously frozen gift can be stolen again.
- Raiding the last stash house of a gang emits `secured` then `wipedOut`. The last stash house overall goes to `finalSwap`, or to `recap` when `finalSwap=false`.
- The first player was removed before the end → skip the final swap.
- Final swap can't take a locked gift (default). It can give away a locked gift (default).
- Late arrival in `raids`: they're added to the end of the order, their stash house is on the map, and they get a turn.
- Removing a player who holds a gift locks it and keeps it with them: it can't be stolen or swapped, they're never picked again, and they appear in the recap.
- With `freezeJustStolen=false`, a gift stolen this turn can be stolen again right away (still subject to the lock).
- Undo of a steal restores holder, steals, locked, frozen list, active player and turn exactly. Undo of a reveal restores the stash house (and un-wipes the gang). Undo of `startGame` returns to the lobby.
- The TV projection (`views.tvView`) never contains `order`, and never names anyone other than the active player as upcoming.
- Fuzz: 30 players, 30 gifts, random legal play to the end (seeded, 200 runs). Every player ends with exactly one gift, no gift is held twice, every locked gift has `steals >= lockAfterSteals`, and every gang with gifts appears once in `wipedOut`.

## Undo and persistence

Event sourcing: the server keeps `actions[]` (every accepted action with a timestamp) and rebuilds state by replaying from the empty lobby through `apply`. Undo pops the last action and replays. After every accepted action, write `data/game.json` atomically (write a temp file, then rename). On boot, load and replay it. Keep a rolling `data/backups/game-<time>.json` every 10 actions. A "New game" action (remote, Options, with a double confirm) archives the current file and starts an empty lobby.
