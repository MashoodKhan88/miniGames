import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRID_H, GRID_W, PLAYER_RADIUS } from '../shared/constants.ts';
import { BALL_RADIUS, goalFor, looseBall, MOUTH, stepBall, touchBall } from '../shared/football.ts';
import { createMover } from '../shared/movement.ts';
import type { Ball, Team } from '../shared/protocol.ts';

const MID = GRID_H / 2;
const player = (x: number, y: number, team: Team = 0, facing: [number, number] = [team === 0 ? 1 : -1, 0]) => {
  const length = Math.hypot(...facing);
  return { id: `p${team}`, team, mover: { ...createMover(x, y), fx: facing[0] / length, fy: facing[1] / length } };
};
const dashing = (p: ReturnType<typeof player>) => { p.mover.dashTicks = 5; return p; };
const roll = (ball: Ball, ticks: number) => { for (let i = 0; i < ticks && goalFor(ball) === null; i++) stepBall(ball, MOUTH); return ball; };
const moving = (x: number, y: number, vx: number, vy: number): Ball => ({ ...looseBall(x, y), vx, vy });

test('touching a loose ball takes it, and it stays at your feet', () => {
  const ball = looseBall(21.5, MID);
  const p = player(20, MID);
  assert.equal(touchBall(ball, p, MOUTH), 'took');
  assert.equal(ball.holder, 'p0');
  for (let i = 0; i < 15; i++) { p.mover.x += 0.3; touchBall(ball, p, MOUTH); }
  assert.ok(ball.x > p.mover.x, 'in front of them');
  assert.ok(Math.hypot(ball.x - p.mover.x, ball.y - p.mover.y) < PLAYER_RADIUS + BALL_RADIUS + 0.1);
});

test('a ball out of reach stays where it is', () => {
  const ball = looseBall(25, MID);
  assert.equal(touchBall(ball, player(20, MID), MOUTH), null);
  assert.equal(ball.holder, null);
});

test('the ball swings round in front of you when you turn, rather than jumping', () => {
  const ball = looseBall(21.5, MID);
  const p = player(20, MID);
  touchBall(ball, p, MOUTH);
  p.mover.fx = -1;
  let before = { ...ball };
  for (let i = 0; i < 12; i++) {
    touchBall(ball, p, MOUTH);
    assert.ok(Math.hypot(ball.x - before.x, ball.y - before.y) < 1, 'no jump');
    before = { ...ball };
  }
  assert.ok(ball.x < p.mover.x - 1, 'now on the other side');
});

test('dashing with the ball kicks it the way you face', () => {
  const ball = looseBall(21.5, 5);
  const p = player(20, 5, 0, [0, 1]);
  touchBall(ball, p, MOUTH);
  assert.equal(touchBall(ball, dashing(p), MOUTH), 'kicked');
  assert.equal(ball.holder, null);
  assert.ok(ball.vy > 20 && Math.abs(ball.vx) < 1);
  // and it gets away from the kicker
  assert.equal(touchBall(ball, p, MOUTH), null);
});

test('a kick roughly at the goal bends to go in, for either team', () => {
  for (const team of [0, 1] as const) {
    for (const y of [6, 9, MID, 20]) {
      const p = player(GRID_W / 2, y, team);
      const ball = looseBall(p.mover.x + p.mover.fx * 1.5, y);
      touchBall(ball, dashing(p), MOUTH);
      assert.equal(goalFor(roll(ball, 60)), team, `team ${team} from ${y}`);
    }
  }
});

test('a kick away from the goal is left alone', () => {
  const p = player(GRID_W / 2, MID, 0, [-1, 0]);
  const ball = looseBall(p.mover.x - 1.5, MID);
  touchBall(ball, dashing(p), MOUTH);
  assert.ok(ball.vx < -20 && ball.vy === 0);
});

test('a fast ball bounces off opponents, but team-mates can catch it', () => {
  const shot = (): Ball => ({ ...moving(21.5, MID, -30, 0), team: 1, last: 'p1' });
  const blocked = shot();
  assert.equal(touchBall(blocked, player(20, MID, 0), MOUTH), 'blocked');
  assert.ok(blocked.vx > 0 && blocked.holder === null);
  const passed = shot();
  assert.equal(touchBall(passed, { ...player(20, MID, 1), id: 'friend' }, MOUTH), 'took');
});

test('the ball slows down, and bounces off every wall and corner', () => {
  const ball = roll(moving(10, MID, 8, 0), 300);
  assert.equal(ball.vx, 0);
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const shot = moving(GRID_W / 2, 4, Math.cos(a) * 34, Math.sin(a) * 34);
    for (let t = 0; t < 120 && goalFor(shot) === null; t++) {
      stepBall(shot, MOUTH);
      assert.ok(shot.y >= BALL_RADIUS - 1e-9 && shot.y <= GRID_H - BALL_RADIUS + 1e-9);
      if (Math.abs(shot.y - MID) > MOUTH) assert.ok(shot.x >= BALL_RADIUS - 1e-9 && shot.x <= GRID_W - BALL_RADIUS + 1e-9);
    }
  }
});

test('the ball can’t get stuck in a corner', () => {
  const ball = roll(moving(8, 8, -20, -20), 200);
  assert.ok(Math.hypot(ball.x, ball.y) > 3);
});

test('a ball over the line is a goal for the other side, and nobody can take it', () => {
  const ball = roll(moving(5, MID, -25, 0), 60);
  assert.equal(goalFor(ball), 1);
  assert.equal(touchBall(ball, player(1, MID), MOUTH), null);
  assert.equal(goalFor(looseBall(GRID_W / 2, MID)), null);
  for (let i = 0; i < 60; i++) stepBall(ball, MOUTH);
  assert.ok(ball.x > -2.5 && ball.x < 0, 'the net stops it');
});
