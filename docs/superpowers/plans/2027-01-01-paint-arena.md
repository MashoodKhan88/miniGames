# Paint Arena Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser game where 2 to 8 people join a room and compete to paint the most floor in 60 seconds.

**Architecture:** One Node process runs every room at 30 ticks a second and is the only authority on positions, paint and scores. Browsers send numbered inputs, predict their own movement with the same shared step function, and draw everyone else slightly in the past. React handles the lobby, chat and scores; a canvas reads live state directly.

**Tech Stack:** TypeScript, Node 26 (runs `.ts` directly), Socket.IO 4, Express 5, React 19, Vite 8, `node:test`.

**Spec:** `docs/superpowers/specs/2027-01-01-paint-arena-design.md`

## Global Constraints

- One `package.json`. Only type syntax that Node can strip (no enums, no parameter properties); relative imports end in `.ts`.
- Floor 48 x 27. Player radius 0.8 tiles, 9 tiles/s. Dash 2.5x for 6 ticks, cooldown 90 ticks from dash start.
- Bomb every 150 ticks, at most 3, radius 3 tiles.
- Phases in ticks: countdown 90, round 1800, results 240. Held place 450. All countable in tests without real time.
- Rooms: 2-8 players, 4-letter code, 100 per server. Names 1-16 characters. Chat 200 characters, 5 per 150 ticks, last 50 kept.
- No git repo exists and the user hasn't asked for one, so there are no commit steps. The test run ending each task is the gate.

## Review Focus

1. Window loses focus with a key held: the character must stop, not run on (Task 5, `input`).
2. Typing "wasd" or a space in chat: must not move or dash the character, or scroll the page (Task 5, `input`).
3. Refresh mid-round: input numbers restart at 1, and the character must still respond (Task 2, `resetInput`; Task 4, end to end).
4. Sharing a link while playing on `localhost`, or over plain http where the clipboard API is missing: the friend must get an address that works (Task 4, `lanOrigin`; Task 6, copy fallback).
5. Malformed or hostile messages: the room keeps running for everyone else (Task 3, `validate`; Task 4, end to end).

---

### Task 1: Project setup and shared movement

**Files:** Create `package.json`, `tsconfig.json`, `.gitignore`, `shared/constants.ts`, `shared/protocol.ts`, `shared/movement.ts`. Test `tests/movement.test.ts`.

**Interfaces, produces:**
- `Input = { seq: number; dx: -1|0|1; dy: -1|0|1; dash: boolean }`
- `Mover = { x, y, fx, fy, dashTicks, cooldown }` (all numbers; `fx, fy` is facing)
- `createMover(x: number, y: number): Mover`
- `stepMover(m: Mover, input: Input): void`, one tick, in place
- All message types in `protocol.ts`, used by server and client

- [x] Tests: 30 right steps move exactly 9 tiles; diagonal covers the same distance as straight; movement stops with the whole body inside each edge; dash moves 2.5x for 6 ticks then returns to normal; a second dash within 90 ticks does nothing; dash while standing goes the way you face.
- [x] Run `npm test`: fails, module missing. Implement. Run again: passes.

### Task 2: Paint Arena rules

**Files:** Create `server/games/types.ts`, `server/games/paintArena.ts`. Test `tests/paintArena.test.ts`.

**Interfaces, produces:** `MiniGame` with `addPlayer(id, color)`, `removePlayer(id)`, `reset()`, `setFrozen(boolean)`, `input(id, Input[])`, `resetInput(id)`, `tick()`, `snapshot(): GameSnapshot`, `changes(): GameTick`, `scores(): Record<string, number>` (tiles owned), `totalTiles`. `new PaintArena(random: () => number = Math.random)`.

- [x] Tests: paints under a player; painting over moves the tile from one score to the other; scores always equal the floor; a bomb paints a radius-3 circle and disappears; at most 3 bombs; frozen players don't move but inputs are acknowledged; removing a player clears their tiles and reports the change; applying `changes()` to an old snapshot gives the new floor; sending 3x the inputs moves no further than the allowance (10 ticks); after `resetInput`, seq 1 is accepted.
- [x] Fail, implement, pass.

### Task 3: Rooms and validation

**Files:** Create `server/room.ts`, `server/roomManager.ts`, `server/validate.ts`. Test `tests/room.test.ts`, `tests/validate.test.ts`.

**Interfaces, produces:**
- `new Room(code, { game, send, timings? })` where `send: { all(event, payload), one(playerId, event, payload) }`
- `join(name) / resume(token): { ok: true, playerId, token } | { ok: false, error }`, `disconnect(id)`, `leave(id)`, `start(id): string | null`, `chat(id, text): string | null`, `input(id, Input[])`, `tick()`, `state(): RoomState`, `summary(): RoomSummary`, `size`
- `RoomManager`: `create()`, `get(code)`, `tick()`, `summaries()`; a room that throws in `tick` doesn't stop the others
- `parseName`, `parseCode`, `parseInputs`, `parseChat`: `(value: unknown) => T | null`

- [x] Tests: full phase cycle on exact ticks; only the host starts, and only with 2 connected players; host passes to longest-present; ninth player refused; duplicate name becomes "Mia 2"; held place resumes with the same colour and paint at 449 ticks and is gone at 450; standings rank by wins then total share, and a tie gives both a win; sixth chat message in 150 ticks refused; history capped at 50; each parser rejects wrong types, over-long arrays, NaN and blank names.
- [x] Fail, implement, pass.

### Task 4: Live server

**Files:** Create `server/app.ts`, `server/index.ts`, `server/lan.ts`, `vite.config.ts`. Test `tests/server.test.ts`.

**Interfaces, produces:** `createApp({ port, host?, timings?, mode: 'dev'|'production'|'test' }): Promise<{ port, close() }>`; `lanOrigin(port): string | null`. Dev runs Vite inside the same server, so there is one port.

- [x] Tests with real Socket.IO clients: two players create, join and play a shortened round, then hold identical floors and scores; room appears in and disappears from the lobby; resume after a dropped connection keeps the player and accepts seq 1; garbage sent to every event leaves the room working.
- [x] Fail, implement, pass.

### Task 5: Client game logic

**Files:** Create `client/src/game/arenaState.ts`, `client/src/game/input.ts`. Test `tests/arenaState.test.ts`, `tests/input.test.ts`.

**Interfaces, produces:**
- `new ArenaState(selfId)`: `applySnapshot(s)`, `applyTick(t, now)`, `step(dx, dy, dash): Input`, `view(now, alpha): PlayerView[]`, `floor`, `bombs`, `takeDirtyTiles()`
- `new KeyState()`: `press(code)`, `release(code)`, `clear()`, `read(): { dx, dy, dash }`; `isTyping(target)`

- [x] Tests: against a real `PaintArena` with 5 ticks of delay each way, prediction matches the server exactly once inputs are applied; a forced server position wins; other players interpolate between ticks; opposite keys cancel; a dash tap shorter than one tick still counts once; `clear()` stops movement.
- [x] Fail, implement, pass.

### Task 6: Screens

**Files:** Create `client/index.html`, `client/src/main.tsx`, `App.tsx`, `net.ts`, `Lobby.tsx`, `RoomView.tsx`, `Chat.tsx`, `Scoreboard.tsx`, `Arena.tsx`, `copy.ts`, `game/renderer.ts`, `styles.css`.

**Look:** the title is painted onto a real floor that visitors can paint over with the pointer. That is the one bold element; everything else is quiet. Cool primer background, deep blue ink, eight saturated paints, one typeface (Rubik, whose rounded corners match the paint edges). Colours start with cobalt and marigold, which stay distinct for colour-blind players.

- [x] Build the screens from the spec sketches. `npm run typecheck` and `npm run build` pass.
- [x] Play a full round in two real browser windows, plus: refresh mid-round, type in chat, lose focus with a key held, narrow window. Fix what shows up.

### Task 7: README and final check

- [x] README: run it, play with a friend, how the live loop works, how to add a mini-game, how to host it.
- [x] Fresh `npm test`, `npm run typecheck`, `npm run build`, then `npm start` and load the built page.
- [x] Review the whole codebase against the spec and the Review Focus list.

---

## Changes made while building

- **`resetInput` was removed.** Restarting a player's input numbers on reconnect let late messages from before the drop block every new one, leaving the player stuck. The browser now carries on from the last number the server reports (`ArenaState`), which covers refreshes too.
- **Trails are 2 or 3 tiles wide** (`PAINT_RADIUS`), not 1 or 2. The narrower trail left most of the floor bare.
- **`totalTiles` is called `maxScore`** in `MiniGame`, so it makes sense for games without tiles.
- **Lobby buttons work while still connecting.** Requests wait and are sent once connected.
- The final review was done by the author, not a separate reviewer.
