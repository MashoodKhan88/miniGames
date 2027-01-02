# Mini Games

Real-time multiplayer mini-games for up to 8 people, in the browser. Pick one on the home page, create a room and send your friends the link:

- **Paint Arena:** everyone leaves a trail of their colour, and painting over someone else's tiles takes them. Whoever owns the most floor after 60 seconds wins.
- **Hot Potato:** one player has a bomb and passes it on by touching someone. Whoever has it when it goes off is out. The last one in wins.
- **Sumo Bump:** dash into people to knock them off a ring that keeps shrinking. The last one on it wins.
- **Falling Floor:** the first step on a slab cracks it. Step on it again, or stay on it, and it falls. Fall with it and you are out. Dash to jump over gaps. The last one standing wins.
- **Snake Arena:** eat berries to grow. Run into another snake or the hedge and you are out. The last one in wins, or the longest after 60 seconds.
- **Mini Football:** two teams and one ball. Run into the ball to take it, dash to kick it, and touch whoever has it to steal it. First to 5 goals, or whoever is ahead after 90 seconds.
- **Kart Race:** three laps in 3D, on three tracks. Your kart drives itself forward and you steer. Boxes give you turbos, bananas, rockets and shields, and a long slide round a bend earns a boost. Computer drivers fill the empty places, so you can play alone.

Built with React, Node.js, Socket.IO, the Canvas API and three.js, and written to be read: if you want to see how a real-time game works underneath, start with [How it works](#how-it-works).

## Play

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
npm run build
npm start
```

Open http://localhost:3000, pick a game, type a name and create a room. Kart Race can be played alone. To try the others by yourself, open a second browser window and join your own room.

**With a friend on the same wifi:** press "Copy link" in the room and send it to them. If it doesn't open, your computer's firewall is probably blocking Node; allow it on private networks.

**Over the internet:** see [Hosting](#hosting).

| Control | Keyboard | Touchscreen |
|---|---|---|
| Move | W A S D or arrow keys | Joystick |
| Dash (3 second recharge, shown by your ring) | Space | Dash button |
| Kick, in Mini Football (1.5 second recharge) | Space | Kick button |
| Use your item, in Kart Race | Space | Item button |
| Brake, in Kart Race | S or down arrow | Pull the joystick back |
| Chat | Enter to type, Enter to send, Esc to go back | Chat button |

On a phone the arena fills the screen and always plays sideways, even if the phone's rotation is locked. Android goes full screen by itself. On an iPhone, Safari keeps its address bar unless you use Share > Add to Home Screen and open the game from there.

## Work on it

| Command | What it does |
|---|---|
| `npm run dev` | Runs everything on one port. The page updates as you edit; the server restarts when its code changes, which closes open rooms |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks types |

Set `PORT` to use a port other than 3000.

```
shared/            Used by both sides
  constants.ts       Every number that shapes the game
  protocol.ts        Every message that crosses the network
  movement.ts        Moves one player by one tick
  trail.ts           The path behind a snake's head, which is its body
  football.ts        How the ball is carried, kicked, blocked and bounced
  kart.ts            How karts drive, slide, bump and spin
  track.ts           The shape of each race track
server/
  app.ts             Connections, and the clock that drives every room
  room.ts            People, host, phases, chat, standings
  games/             The rules of each mini-game
client/src/
  net.ts             The connection, and what the screens know from it
  game/arenaState.ts Prediction and smoothing
  game/camera.ts     What part of the floor is on screen
  game/renderer.ts   Drawing
  game/raceWorld.ts  Prediction for Kart Race
  race/              The 3D view of Kart Race, downloaded only by people who play it
  *.tsx              Screens
tests/
```

## How it works

**The server runs the game.** Browsers never say "I am here" or "I painted this". They send which keys are down, and the server works out the rest 30 times a second. That is why everyone agrees on who owns each tile, and why editing the page doesn't let you cheat.

The cost is delay. A key press has to reach the server and come back before you would see anything, which feels awful even at a tenth of a second. Two techniques hide it, both in `arenaState.ts` (Kart Race [does it differently](#kart-race-predicts-everyone)):

**Your own player is predicted.** Each input is numbered, applied in your browser straight away, and kept in a list. The server reports "you are here, and I have applied your inputs up to number 812". Your browser takes that position and re-applies 813 onwards. Both sides run the same `stepMover`, so the answer is normally identical and you never notice. When it isn't, the difference is eased in.

**Everyone else is drawn 100 ms in the past.** Their future isn't known, but at that delay there is nearly always a known position on either side of the moment being drawn, so they can move smoothly between the two.

### Kart Race predicts everyone

Karts are fast and race side by side. Drawn 100 ms in the past, a kart that is level with you would look more than two lengths behind, and you would bump into things that aren't there. But karts are also heavy: they can't change direction much in a tenth of a second, so where they will be is easy to guess.

So `raceWorld.ts` plays the whole race forward to the present. It takes the server's latest state and runs the same `stepKart` for everyone: your kart with the controls you have used since, and the others as though they keep their wheel where it is. Karts also bump into each other and slip on bananas in that replay. When a guess was a little wrong, the difference is eased away.

Some smaller decisions worth a look:

- Only tiles that changed are sent each tick. The whole floor is sent when you join or a new phase starts. (`changes` and `snapshot` in `paintArena.ts`)
- Sending inputs faster doesn't make you faster, but a player whose messages arrive late and bunched can catch up. (`takeInputs` in `runners.ts`)
- Time is counted in ticks, never by the clock, so tests can play a whole round in milliseconds.
- Positions skip React and go straight to the canvas. React only hears about things that change a few times a second. (`net.ts`)
- Nothing a browser sends is trusted until it has been checked. (`validate.ts`)

## Add a mini-game

Each room is for one game. Rooms, chat and the list of open rooms know nothing about the rules of any game. A mini-game is a class that implements `MiniGame` in `server/games/types.ts`: add and remove players, take inputs, advance one tick, and report the state and scores.

1. Write the rules in `server/games/`, with tests beside the others. `hotPotato.ts` is a good guide. `Runners` handles players and movement for you, `Floor` handles the tiles, and `Knockout` handles who is out in games where the last one in wins.
2. Add its name to `GAME_IDS` in `constants.ts`. The type checker then points to the lists that need it: `server/games/index.ts` for the rules and `client/src/games.ts` for the name and instructions. The home page and the game's own page follow from those.
3. Draw its cover in `client/src/GameArt.tsx`. If its name uses a letter that isn't in `LETTERS` in `TitleFloor.tsx`, add that too.
4. If it needs to send something new, extend `GameSnapshot` and `GameTick` in `protocol.ts`, then draw it in `renderer.ts`. If it isn't played on the painted floor, add a `Ground` in `client/src/game/ground.ts`. Backgrounds are drawn in code, once, when the game opens (see `texture.ts`), so they can be detailed without slowing the game down.

## Hosting

The server holds live connections and keeps games in memory, so it needs a host that runs a Node process continuously. Static hosting and serverless functions won't work. Build with `npm install && npm run build`, start with `npm start`, and set `PORT` if the host asks for it.

Rooms and standings live in memory: restarting the server ends every game. Run a single copy, since two copies wouldn't see each other's rooms.
