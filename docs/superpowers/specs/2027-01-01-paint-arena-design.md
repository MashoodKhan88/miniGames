# Paint Arena: design

Status: approved 2027-01-01, built

Items marked **(call)** were decided by Claude, not requested. Change any of them.

## Intent

A personal project for trying something new: real-time multiplayer with WebSockets. It should be fun to play with a friend and interesting to read and build. From the brief: React, Node.js, Socket.IO and Canvas; lobby and rooms; live movement and actions; scoring and a leaderboard; room chat; code that helps others learn how real-time games work.

## Goals

- Opening the page to moving around a room takes about 10 seconds: type a name, click once. **(call)**
- Every player sees the same floor and the same scores.
- Your own character responds instantly, even with 100-150 ms of lag.
- A second mini-game can be added without changing rooms, chat or the lobby.

## Non-goals (first version) **(call)**

- Accounts, a database, or scores that survive a server restart
- Sound, bots, matchmaking, or more than one server process

## Anti-goals

- Several thin games instead of one good one
- A framework that hides the real-time part
- Movement that feels laggy or rubber-bands on a normal connection

## Approaches considered

| Approach | Trade-off |
|---|---|
| **Server runs the game, browsers predict their own movement (picked)** | More work, but one true floor and score, and no easy cheating |
| Browsers report positions, server relays | Least code, but players can disagree about who owns a tile |
| Multiplayer framework (Colyseus) | Rooms and syncing for free, but replaces Socket.IO and hides what this project is for |

The user left game and approach to Claude ("your pick").

## How it plays **(call)**

- The floor is 48 x 27 tiles, with no walls inside. Players are round, about 1.6 tiles wide, and move at 9 tiles per second.
- Moving paints the tiles under you, in a trail 2 or 3 tiles wide. (Adjusted while building: counting only tiles well inside the body gave trails 1 tile wide, which left the floor mostly bare.) Painting over someone else's tile takes it.
- **Move:** WASD or arrow keys, or a thumb pad on touchscreens (added after the first version). **Dash:** Space or the Dash button, 2.5x speed for 0.2 s, 3 s cooldown.
- **Paint bombs:** one appears on a random tile every 5 s, at most 3 at once. Touching one paints a circle of radius 3 tiles in your colour.
- Players pass through each other. This keeps movement prediction exact.
- Score is your share of all floor tiles. The highest share after 60 s wins; a tie is a shared win.

## Second mini-game: Hot potato (added after the first version)

A separate game with its own page and rooms. All of these rules are **(call)**.

- One player has a bomb. Touching someone passes it, then nobody can pass it for 0.7 s, which gives time to get away.
- The fuse is random: 10 to 15 s, or 7 to 11 s with 4 or more players left. Players see it pulse faster below 5 s and turn red below 2 s. The exact time is never sent to browsers.
- Whoever has it when it goes off is out. The next bomb comes 1.5 s later. The last player left wins, so there is no clock.
- The holder is 20% faster, or a runner could keep away for ever.
- Players who are out can still run about as ghosts. Anyone joining mid-round watches until the next one.
- Warm-up is practice: the bomb goes off, but nobody is out.

## Third mini-game: Falling Floor

All of these rules are **(call)**.

- The floor is 16 by 9 slabs, each 3 tiles wide, over a pit.
- The first step on a slab cracks it, and a cracked slab holds while you cross it. Stepping on it again, or staying on it for 0.7 s, makes it shake for 0.6 s and then fall.
- You fall when your middle is over a gap for more than 0.1 s, which forgives clipping a corner. Fall and you are out, and can run about as a ghost. The last one standing wins. If the last few fall at the same moment, they tie.
- A dash is a jump: it clears one missing slab, and cracks nothing until you land.
- Warm-up is practice: missing slabs grow back after 3 s, and anyone who falls is put back on a whole slab.
- A simpler rule, where every slab fell after one step, was tried first. In simulated rounds it lasted only 8 to 13 s. With this one, rounds last about 20 to 25 s with 2 or 3 players and 11 s with 8.

## Fourth mini-game: Sumo Bump

All of these rules are **(call)**.

- The ring is a circle with a radius of 9.5 tiles plus 0.35 for each player. It stays whole for 5 s, then shrinks to nothing over 50 s, so a round always ends.
- Dashing into someone ends the dash and sends them off at 24 tiles a second, fading by 12% a tick, which carries them 5 or 6 tiles. Two people dashing into each other both fly. Walking into someone nudges you both apart.
- While you are being pushed hard your controls do nothing, and they come back as the push fades.
- Dashes reach 0.4 tiles further than a touch, because lag means you aim at where people just were.
- Over the edge for more than 0.1 s and you are out. The last one on the ring wins, and the last few falling together tie.
- Warm-up is practice: the ring stays whole, and anyone who falls is put back.
- The push is part of `Mover`, so browsers predict it like any other movement. The bump itself is decided by the server.

## Fifth mini-game: Snake Arena

All of these rules are **(call)**.

- Snakes never stop, move at 80% of the usual speed, and turn in a curve: about 3 or 4 tiles across at the tightest. Letting go of the controls goes straight on. Dash works as in the other games.
- Everyone starts 5 tiles long. Each berry adds 0.6, up to 45. There are 24 berries plus 4 for each player, none within 3 tiles of the hedge.
- Your head on someone else's body puts you out, and so does sliding along the hedge for more than 0.2 s. Crossing your own body is fine, which makes it easier for new players.
- When two heads meet, whoever ran into the other is out. If both did, the shorter one is, or both if they are equal.
- A snake that goes out leaves berries along its body, worth about half its length.
- The round ends when one is left, or after 60 s, when the longest wins. Without a limit, two careful players could go on for ever. In simulated rounds the average was 26 to 38 s.
- Warm-up is practice: crash and you start again with a new snake.
- The server sends where each head is and how long each snake is. Browsers already know the path each head took, so they work out the bodies themselves. Whole bodies are only sent to people who have just arrived, and when a snake starts again.

## Sixth mini-game: Mini Football

Requested as "very easy and much fun to play". The rest is **(call)**.

- Two teams, Blue on the left and Yellow on the right, evened out at the start of each match. Everyone wears their team's colour everywhere on screen. A team that is a player short is 6% faster.
- **Easy to control:** touching a loose ball takes it, and it stays at your feet and swings round as you turn. Dash kicks it the way you face, and a kick within 40 degrees of the goal bends to go in. Joysticks and keys only steer in 8 directions, so without this most shots would miss.
- **Easy to win back:** touching an opponent who has the ball takes it and pushes them away. Carrying it makes you 12% slower. Dashing into someone sends them flying and takes the ball. It can't be stolen for 0.6 s after it changes hands.
- Opponents can't catch a ball faster than 17 tiles a second; it bounces off them. Team-mates can, so passing works.
- The pitch has round corners, so the ball never gets stuck.
- After a goal there are 1.8 s to celebrate and 0.8 s to get ready. The ball starts 3 tiles nearer to the team that let it in.
- The first to 5 goals wins, or whoever is ahead after 90 s. If it is level, the next goal wins, and the goals widen from 10 tiles to 20 over 20 s. After 45 s without a goal it is a draw, so a match always ends.
- Own goals count for the other team and for no player. Everyone on the winning team gets the win.
- In 200 simulated matches there were 6 or 7 goals on average, and the ball changed hands about 40 times a minute.
- **The ball and lag:** you are drawn in the present and everyone else slightly in the past. The ball is predicted in the browser while it is yours or near you, and drawn in the past while someone else has it, sliding between the two (`ballView.ts`). Stealing is decided only by the server.

## Seventh mini-game: Kart Race

Requested as "develop this very very strongly and it should be very smooth". The rest is **(call)**.

- Three laps, seen in 3D from behind your kart. There are three tracks, Sunny Meadow, Dusty Canyon and Frosty Peak, taken in turn. Warm-up is free practice on the next one.
- **Easy to control:** the kart goes by itself. The joystick steers by how far it is pushed, and pulling it back brakes. Near the edge of the road the kart turns itself back a little, and barriers turn you along them, so nobody gets stuck.
- **Something to get good at:** holding a sharp turn slides the kart. Sliding for 0.6 s earns a boost, and 1.25 s a better one.
- **Items:** a turbo, a banana, a rocket that finds the next kart, and a shield. The further back you are, the better they get. After spinning out you are safe for a moment.
- **One person can play.** Computer drivers fill the grid up to 6. Anyone who joins during a race takes over one of them.
- **Close races:** computer drivers share themselves out between the people and wait for theirs, each around its own place, from just behind to some way ahead. In simulated races a beginner came in at 4.6 of 6 on average, an average player 4.2, a good one 2.3 and an expert 1.5. The gap to the winner averaged 1 to 4 s.
- Once the first person finishes, the others have 30 s. A race never lasts more than 4 minutes.
- **Lag:** the browser plays the whole race forward to the present, as the README explains. In simulated races nobody visibly jumped, even with 110 to 200 ms each way.
- three.js draws it. It is the one game that isn't drawn with the Canvas API, and only its players download it (about 150 kB). Everything is still made in code, without image or model files.
- Things that never move are joined together, so a frame takes about 50 drawing commands. If a device can't keep up, the picture gets less sharp rather than less smooth.

## How the games look

Each game has its own place: an artist's studio, a kitchen with a hot stove around it, stone slabs over lava, a sumo ring in a pond, a garden with a hedge around it, and a small football stadium.

- This changes only how things look. Decorations never block anyone, and the server knows nothing about them.
- Everything is drawn in code, so there are no image files. Backgrounds are drawn once into a texture and then copied to the screen each frame.
- Backgrounds stay paler or darker than the players, who have a white rim, so it is always clear who is where. The mini-map has no detail.
- Big screens show 2 tiles of the surroundings on either side of the floor.
- Canvases are drawn at no more than 2 pixels per page pixel, which matters on phones.
- Going out shows “You died!”, how it happened and where you finished, for about 3 seconds. Everyone else gets one line at the top. Falling players tumble and splash, and come back as ghosts. Someone who joins too late to play is out, but is not told they died.
- Other players are drawn 100 ms in the past. If a browser sees messages arriving unevenly, it stretches that to as much as 260 ms, speeding them up or slowing them down by no more than 12% so that nobody notices. The cost is that, on a poor connection, others are a little further ahead than they look.
- With reduced motion turned on, nothing in the background moves and there are no particles.

## Rooms

- 2 to 8 players, or 1 to 8 in Kart Race, with a 4-letter code. Rooms are listed live in the lobby. Join from the list, by code, or through a `?room=CODE` link. **(call)**
- The creator is host. If the host leaves, the longest-present player becomes host.

| Phase | What happens | Ends when |
|---|---|---|
| Warm-up | Everyone can move and paint freely; nothing counts | Host presses Start (needs 2 players) |
| Countdown | Floor cleared, players placed evenly apart, no movement | 3 s |
| Round | The game | 60 s |
| Results | Final ranking shown, room standings updated | 8 s, then back to warm-up with a clear floor |

- Joining mid-round puts you straight into the game.
- **Lost connection or refresh:** your place, colour and paint are held for 15 s, or 2 minutes during warm-up, because phones pause the page when you switch apps to send someone the link. While the host is away, the longest-present connected player is host. A private token in `sessionStorage` reclaims them. After that, you leave the room and your tiles become unpainted.
- A room is deleted when its last place is released.

**Leaderboard:** live shares during a round, a ranking at the end, and room standings by rounds won, then by total share. Standings last as long as the room. **(call)**

**Chat:** up to 200 characters, 5 messages per 5 s per player, last 50 messages shown to people who join, always rendered as plain text. Enter focuses chat and Esc returns to the game. Movement keys do nothing while typing. Joins and leaves appear as system lines.

**Names:** 1 to 16 characters, remembered in `localStorage`. A duplicate name in a room gets a number added.

## Screens

Home: one shared space for every game, laid out like a mock-up the user made. Each game is a card with its cover, how many can play and a Play button, and the last card says how to play with friends. Rooms that can be joined are listed underneath when there are any. The bar at the top has the logo, a box for a room code, a Create room button that asks which game first, and how many people really have the site open. The face beside it only shows whether you are connected, as there are no accounts. Covers, characters and the logo are drawn in code (`GameArt.tsx`, `Buddy.tsx`, `Logo.tsx`).

```
              [ Mini Games   [room code] [Join] ]
 ┌───────────────┐ ┌───────────────┐ ┌──────────────┐
 │               │ │               │ │ how to play  │
 │    (cover)    │ │    (cover)    │ └──────────────┘
 │               │ │               │ ┌─────┐ ┌──────┐
 │  Paint Arena  │ │  Hot Potato   │ │ Sam │ │ Lee  │
 └───────────────┘ └───────────────┘ └─────┘ └──────┘
```

Each game then has its own page (`?game=potato`) with its rules, "Create a room" and its open rooms. A room is for one game for as long as it lasts. An invitation (`?room=KTVB`) says which game and whose room it is before asking for a name. The browser's back button works throughout, and leaves the room if you are in one.

Room:

```
 KTVB  [Copy link]      0:42
 ┌────────────────────────┐   Mia   38%
 │▓▓▓▓▓▓░░░░░░░           │   Sam   27%
 │▓▓▓●▓▓░░░░░ *           │   ──────────
 │  ▓▓▓▓░░░●░░░           │   Sam: nooo
 │      ░░░░░             │   Mia: mine now
 └────────────────────────┘   [say something]
```

On touchscreens (added after the first version) the arena fills the screen and is always sideways. The camera follows the player at about 34 tiles across, a mini-map shows the whole floor, and the joystick, Dash button, scores and menu float on top.

The floor is pale and the paint is strong and saturated, so the players' colours are the loudest thing on screen. Names are drawn above characters so colour is never the only way to tell players apart. **(call)**

## How it's built

One package, written in TypeScript. Node 26 runs the server's TypeScript directly, and Vite builds the client. **(call)**

| Part | Responsibility |
|---|---|
| `shared/` | Message types, constants, and the movement step used by both sides |
| `server/` | Socket.IO wiring, lobby, rooms (people, host, phases, chat, standings) |
| `server/games/` | One module per mini-game behind a common interface |
| `client/` | React for lobby, chat and scores; canvas renderer for the arena |

**Mini-game interface:** add or remove a player, accept an input, advance one tick, give a full snapshot, give changes since the last tick, give scores. Rooms know nothing about paint. Game modules know nothing about sockets, so the rules can be tested without a network.

**Live loop**

1. The server advances each active room 30 times a second.
2. The client runs the same 30-per-second step, applies its own input at once, and sends it numbered.
3. The server applies inputs in order. Over time it never applies more inputs than ticks have passed, plus a small allowance for uneven delivery, so sending faster doesn't make you faster.
4. Every tick it broadcasts positions, each player's last applied input number, changed tiles, and bomb changes.
5. The client takes the server's position for itself and replays inputs not yet applied. Other players are drawn about 100 ms in the past, smoothly between known positions.
6. The full floor is sent on join, on reconnect and at the start of each phase. Socket.IO delivers in order, so tile changes can't drift.

Your own paint is drawn when the server confirms it, since your character covers the delay. The order in which players are processed rotates each tick, so nobody always wins contested tiles.

Live positions stay out of React state. The canvas reads them directly, and React re-renders only for things like scores (a few times a second), chat and phase changes.

**Running it:** in development, one command starts both the server and Vite. In production, one Node process serves the built client and the live connection on one port, so it can go on any host that keeps a Node process running.

## Errors and bad input

- The server validates every message and ignores malformed ones. One bad message must never stop a room or the process.
- Room full, unknown code and invalid name each give a plain message next to the control that caused it.
- While disconnected, the game shows "Reconnecting..." and rejoins by itself. If the place has expired, it returns to the lobby and says why.
- Limits: 100 rooms per server.

## Testing

- **Game rules:** movement, edges, dash cooldown, painting, stealing, bombs, scoring, ties.
- **Rooms:** phases, host handover, full rooms, holding and releasing a place, standings, chat limits.
- **End to end:** real Socket.IO clients join, play a shortened round, and agree on the floor and scores.
- **By hand:** two browser windows, including one with added lag.

## Left to the builder

File layout within each folder, exact colours and type, message names, easing and paint effects, and the size of the input allowance.

The README explains how to run it, how the live loop works, and how to add a mini-game. Publishing it as open source later needs a licence, which is the owner's choice.
