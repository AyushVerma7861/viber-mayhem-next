import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOSING_BELL_BELL_TEST, CLOSING_BELL_CAMERA_STUDY } from '../src/bank-heist/arena.ts';
import { READY_TICKS } from '../src/bank-heist/simulation.ts';
import { HeistRound } from '../server/heist-round.ts';

function start(seed: number, humans: readonly number[]): HeistRound {
  const round = new HeistRound(CLOSING_BELL_CAMERA_STUDY);
  round.start(seed, humans);
  for (let tick = 0; tick < READY_TICKS + 2; tick++) round.step();
  return round;
}

test('two connected humans steer their own runners in the same tick', () => {
  const round = start(7, [0, 1]);
  round.queue(0, { x: 1, z: 0 });
  round.queue(1, { x: -1, z: 0 });
  round.step();
  assert.ok(Math.abs(round.match.players[0].heading - Math.PI / 2) < 1e-6, 'seat 0 turns right');
  assert.ok(Math.abs(round.match.players[1].heading + Math.PI / 2) < 1e-6, 'seat 1 turns left');
});

test('unclaimed seats keep playing as bots', () => {
  const round = start(9, [0, 1]);
  const bot = round.match.players[2];
  const before = { ...bot.position };
  for (let tick = 0; tick < 30; tick++) round.step();
  const moved = Math.hypot(bot.position.x - before.x, bot.position.z - before.z);
  assert.ok(moved > 0.05, 'an empty seat still runs');
});

test('a disconnected seat stops while the rest of the round continues', () => {
  const round = start(11, [0, 1]);
  round.queue(0, { x: 1, z: 0 });
  for (let tick = 0; tick < 6; tick++) round.step();
  const before = { ...round.match.players[0].position };
  round.clear(0);
  for (let tick = 0; tick < 20; tick++) round.step();
  const drift = Math.hypot(round.match.players[0].position.x - before.x, round.match.players[0].position.z - before.z);
  assert.ok(drift < 0.05, 'a cleared seat holds position');
  assert.equal(round.match.phase, 'play');
});

test('a human runner stops when input goes stale', () => {
  const round = start(31, [0, 1]);
  round.match.nextCar.fill(Infinity);
  round.queue(0, { x: 1, z: 0 });
  for (let tick = 0; tick < 35; tick++) round.step();
  const before = { ...round.match.players[0].position };
  for (let tick = 0; tick < 25; tick++) round.step();
  const drift = Math.hypot(
    round.match.players[0].position.x - before.x,
    round.match.players[0].position.z - before.z);
  assert.ok(drift < 0.05, 'runner stops after input goes stale');
});

test('a queued Quick Step fires once on the server round', () => {
  const round = start(37, [0, 1]);
  round.queue(0, { x: 0, z: 0 }, false, { x: 1, z: 0 });
  round.step();
  const first = round.snapshot(1, [], true).view.events.filter(event => event.type === 'quick-step' && event.seat === 0);
  assert.equal(first.length, 1, 'the request produces one Quick Step');
  round.step();
  const second = round.snapshot(1, [], true).view.events.filter(event => event.type === 'quick-step' && event.seat === 0);
  assert.equal(second.length, 0, 'the request is consumed, not repeated');
});

test('a queued bell ring is applied to a bell-enabled arena', () => {
  const round = new HeistRound(CLOSING_BELL_BELL_TEST);
  round.start(41, [0]);
  for (let tick = 0; tick < READY_TICKS + 2; tick++) round.step();
  const bell = round.match.chaos!.bells[0];
  round.match.players[0].position = { ...bell.position };
  round.queue(0, { x: 0, z: 0 }, true);
  round.step();
  const events = round.snapshot(1, [], true).view.events;
  assert.equal(events.filter(event => event.type === 'bell' && event.seat === 0).length, 1);
});

test('a full four-human round reaches its deadline and reports every runner', () => {
  const round = new HeistRound(CLOSING_BELL_CAMERA_STUDY);
  round.start(3, [0, 1, 2, 3]);
  let guard = 0;
  while (round.match.phase !== 'result' && guard++ < round.match.endTick + 5) round.step();
  assert.equal(round.match.phase, 'result');
  const snapshot = round.snapshot(1, [], true);
  assert.equal(snapshot.round, 1);
  assert.equal(snapshot.view.players.length, 4);
  assert.equal(snapshot.view.arena, 'closing-bell');
  assert.equal(round.match.events.length, 0, 'events are drained by the snapshot');
});
