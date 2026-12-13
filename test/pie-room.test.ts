import assert from 'node:assert/strict';
import test from 'node:test';
import { PIE_IDLE, PIE_STALE_TICKS } from '../pie-game/src/pie/network-state.ts';
import { HZ, READY_TICKS, ROUND_TICKS } from '../pie-game/src/pie/simulation.ts';
import { PieRound } from '../server/pie-round.ts';

function pastReady(round: PieRound): void {
  while (round.match.tick < READY_TICKS + 1) round.step();
}

test('pie round drives only connected seats and snapshots the full arena', () => {
  const round = new PieRound();
  round.start(4242, [0, 2]);
  pastReady(round);
  const before = round.match.players.map(player => ({ ...player.pos }));
  for (let i = 0; i < 40; i++) {
    round.queue(0, { move: { x: 1, z: 0 }, toss: false });
    round.queue(2, { move: { x: 0, z: -1 }, toss: false });
    round.step();
  }
  assert.ok(round.match.players[0].pos.x > before[0].x + .5);
  assert.ok(round.match.players[2].pos.z < before[2].z - .5);
  assert.equal(round.match.botMode(0), undefined);
  assert.equal(round.match.botMode(2), undefined);
  assert.ok(round.match.botMode(1));
  assert.ok(round.match.botMode(3));

  const snapshot = round.snapshot(1, false, [5, -1, 2, -1]);
  assert.deepEqual(snapshot.acknowledgments, [5, -1, 2, -1]);
  assert.deepEqual(snapshot.seats, [0, 2]);
  assert.equal(snapshot.view.players.length, 4);
  assert.equal(snapshot.view.crates.length, 4);
  assert.equal(snapshot.view.ovens.length, 8);
  assert.equal(snapshot.view.phase, 'play');
});

test('a silent pie seat coasts to idle without becoming a bot', () => {
  const round = new PieRound();
  round.start(7, [1]);
  pastReady(round);
  for (let i = 0; i < 8; i++) round.queue(1, { move: { x: 1, z: 0 }, toss: false });
  for (let i = 0; i < 4; i++) round.step();
  for (let i = 0; i < PIE_STALE_TICKS + 20; i++) round.step();
  const settled = { ...round.match.players[1].pos };
  for (let i = 0; i < 20; i++) round.step();
  const after = round.match.players[1].pos;
  assert.ok(Math.hypot(after.x - settled.x, after.z - settled.z) < .3, 'idle seat should coast to a stop');
  assert.equal(round.match.botMode(1), undefined);
  assert.deepEqual(round.snapshot(1, false).directions[1], PIE_IDLE.move);
});

test('a dropped pie seat hands control back to a bot', () => {
  const round = new PieRound();
  round.start(9, [0, 1]);
  pastReady(round);
  assert.equal(round.match.botMode(0), undefined);
  round.clear(0);
  round.step();
  assert.ok(round.match.botMode(0));
  assert.deepEqual(round.snapshot(1, false).seats, [1]);
});

test('pie events are stamped and delivered once', () => {
  const round = new PieRound();
  round.start(11, [0]);
  round.match.tick = READY_TICKS + ROUND_TICKS - 1;
  round.step();
  assert.equal(round.match.phase, 'results');
  const withEvents = round.snapshot(2, true);
  assert.ok(withEvents.events.some(event => event.type === 'finish'));
  assert.ok(withEvents.events.every(event => event.tick === withEvents.view.tick));
  assert.equal(round.snapshot(2, true).events.length, 0);
});

test('a reconnecting pie seat takes control back from its bot', () => {
  const round = new PieRound();
  round.start(21, [0, 1]);
  pastReady(round);
  round.clear(0);
  round.step();
  assert.ok(round.match.botMode(0));
  round.activate(0);
  round.queue(0, { move: { x: 1, z: 0 }, toss: false });
  round.step();
  assert.equal(round.match.botMode(0), undefined);
  assert.deepEqual(round.snapshot(1, false).seats, [0, 1]);
});
