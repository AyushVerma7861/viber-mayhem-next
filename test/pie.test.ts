import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planFrame } from '../src/pie/frame-clock.ts';
import {
  COVER_HEIGHT, COVERS, CRATE_HEIGHT, FLOOR_Y, HIT_GRACE_TICKS, HIT_STUN_TICKS, OVEN_SPOTS, PIE_REFILL_TICKS,
  PLAYER_RADIUS, PieMatch, RAIL_HALF_WIDTH, READY_TICKS, ROUND_TICKS, ZERO, guideHeight, shotHeight,
} from '../src/pie/simulation.ts';
import type { PieEvent, PieInput, Vec } from '../src/pie/simulation.ts';

const idle: PieInput = { move: ZERO, toss: false };
const toss: PieInput = { move: ZERO, toss: true };

function advance(match: PieMatch, count: number, input = idle): PieEvent[] {
  const events: PieEvent[] = [];
  for (let i = 0; i < count; i++) {
    match.step(input);
    events.push(...match.events);
  }
  return events;
}

function play(seed = 17): PieMatch {
  const match = new PieMatch(seed);
  match.start();
  advance(match, READY_TICKS);
  return match;
}

function park(match: PieMatch, id: number, x: number, z: number): void {
  const player = match.players[id];
  player.pos = { x, z };
  player.prev = player.pos;
  player.velocity = ZERO;
  if (id !== 0) player.stunnedUntil = match.tick + 500;
}

test('a slow visible frame keeps scheduled ticks, with bounded catch-up after a stall', () => {
  assert.deepEqual(planFrame(0, .4), { steps: 24, remainder: 0, interrupted: false });
  assert.deepEqual(planFrame(0, 2), { steps: 54, remainder: 0, interrupted: false });
  assert.deepEqual(planFrame(0, NaN), { steps: 0, remainder: 0, interrupted: true });
});

test('countdown and deadline run on exact ticks, and rematch clears the round', () => {
  const match = new PieMatch(0);
  const spawn = match.players[0].pos;
  match.start();
  const moving = { move: { x: 1, z: 0 }, toss: true };
  assert.equal(advance(match, READY_TICKS - 1, moving).length, 0);
  assert.deepEqual(match.players[0].pos, spawn);
  assert.equal(match.readyIn, 1);
  assert.equal(advance(match, 1, moving)[0].type, 'go');
  assert.equal(match.phase, 'play');
  assert.equal(match.remaining, ROUND_TICKS);
  match.tick = READY_TICKS + ROUND_TICKS - 1;
  match.scores = [5, 5];
  match.players[0].loaded = true;
  assert.deepEqual(advance(match, 1, toss), [{ type: 'finish' }]);
  assert.equal(match.phase, 'results');
  assert.equal(match.remaining, 0);
  assert.equal(match.winner, null);
  match.start(2);
  assert.deepEqual(match.scores, [0, 0]);
  assert.equal(match.tick, 0);
  assert.equal(match.seed, 2);
  assert.equal(match.players[0].loaded, false);
  assert.deepEqual(match.shots, []);
});

test('an oven gives one pie and refills at the specified tick', () => {
  const match = play();
  const oven = match.ovens[2];
  const { x, z } = oven.pos;
  park(match, 0, x, z);
  park(match, 1, -8, -4.5);
  park(match, 2, 8, -4.5);
  park(match, 3, 8, 4.5);
  oven.refillAt = match.tick + 1;
  assert.deepEqual(advance(match, 1), [{ type: 'pickup', player: 0 }]);
  const refill = match.tick + PIE_REFILL_TICKS;
  assert.equal(oven.refillAt, refill);
  assert.equal(match.players[0].loaded, true);
  match.players[0].loaded = false;
  assert.equal(advance(match, PIE_REFILL_TICKS - 1).length, 0);
  assert.equal(match.players[0].loaded, false);
  assert.deepEqual(advance(match, 1), [{ type: 'pickup', player: 0 }]);
});

test('8 wall-mounted pie racks (4 per team) are positioned along outer counters', () => {
  const match = play();
  assert.equal(OVEN_SPOTS.length, 8);
  assert.equal(match.ovens.length, 8);
  assert.equal(match.ovens.filter(o => o.team === 0).length, 4);
  assert.equal(match.ovens.filter(o => o.team === 1).length, 4);
  assert.equal(match.crates.length, 4);
});

test('a toss ignores allies, scores once on a rival and clears their held pie', () => {
  const match = play();
  park(match, 0, -4.6, 0);
  park(match, 1, -2.9, 0);
  park(match, 2, 2.1, 0);
  park(match, 3, 5.9, -4.8);
  match.players[0].loaded = true;
  match.players[1].loaded = true;
  match.players[2].loaded = true;
  const events = advance(match, 29, toss);
  assert.equal(events.filter(event => event.type === 'toss' && event.player === 0).length, 1);
  const hit = events.find(event => event.type === 'splat');
  assert.ok(hit?.type === 'splat' && hit.player === 2 && hit.by === 0);
  assert.deepEqual(match.scores, [1, 0]);
  assert.equal(match.players[1].loaded, true);
  assert.equal(match.players[2].loaded, false);
  assert.equal(match.players[2].safeUntil - match.players[2].hitAt, HIT_GRACE_TICKS);
  assert.equal(match.players[2].stunnedUntil - match.players[2].hitAt, HIT_STUN_TICKS);
  assert.equal(match.players[0].hits, 1);
});

test('players stay on their own side while pies cross the rail', () => {
  const match = play();
  match.crates = [];
  park(match, 0, -1.3, 0);
  park(match, 1, -6, -4.4);
  park(match, 2, 2.3, 0);
  park(match, 3, 7.3, 3.9);
  advance(match, 40, { move: { x: 1, z: 0 }, toss: false });
  assert.equal(match.players[0].pos.x, -RAIL_HALF_WIDTH - PLAYER_RADIUS);
  match.players[0].loaded = true;
  advance(match, 24, toss);
  assert.deepEqual(match.scores, [1, 0]);
});

test('two simultaneous pies cannot farm the same opponent during hit recovery', () => {
  const match = play();
  park(match, 0, -5.2, 4.6);
  park(match, 1, -1.5, 0);
  park(match, 2, 6.1, 3.6);
  park(match, 3, 8.2, -4.6);
  const target = match.players[2].pos;
  for (let id = 0; id < 2; id++) {
    match.shots.push({ id, by: id, team: 0, age: 4, pos: { x: target.x - .93, z: target.z }, direction: { x: 1, z: 0 } });
  }
  const events = advance(match, 1);
  assert.equal(events.filter(event => event.type === 'splat').length, 1);
  assert.equal(match.scores[0], 1);
  assert.equal(match.shots.length, 1);
});

test('cover stops a shot before the opponent and clips the preview guide', () => {
  const match = play();
  const crate = match.crates[0];
  park(match, 0, crate.x - 2.25, crate.z);
  park(match, 2, 2.5, crate.z);
  park(match, 1, -7.7, 3.9);
  park(match, 3, 7.5, -4.8);
  match.players[0].loaded = true;
  match.players[0].facing = { x: 1, z: 0 };
  assert.ok(match.guideDistance(match.players[0].pos, match.players[0].facing) < 2.0);
  assert.ok(advance(match, 30, toss).some(event => event.type === 'crate-hit' || event.type === 'miss'));
  assert.deepEqual(match.scores, [0, 0]);
});

test('the same cover stops a low release and lets a higher arc through', () => {
  const match = play();
  const crate = match.crates[0];
  park(match, 0, -8.4, crate.z);
  park(match, 1, -8, -4.6);
  park(match, 2, 2.1, crate.z);
  park(match, 3, 8.3, -4.7);
  const player = match.players[0];
  player.loaded = true;
  player.facing = { x: 1, z: 0 };
  assert.ok(guideHeight(crate.x - player.pos.x) > CRATE_HEIGHT + .12);
  assert.ok(match.guideDistance(player.pos, player.facing) > 10.5);
  assert.ok(advance(match, 48, toss).some(event => event.type === 'splat' && event.player === 2));
});

test('an unobstructed pie rises parabolically and lands at floor contact', () => {
  const match = play();
  park(match, 0, -8.55, 4.74);
  park(match, 1, -8, -4.6);
  park(match, 2, 2.1, -4.4);
  park(match, 3, 8.3, -4.7);
  match.players[0].loaded = true;
  const samples = [0, 10, 20, 30].map(shotHeight);
  assert.ok(samples[2] > samples[1] && samples[3] < samples[2]);
  assert.ok(Math.abs((samples[2] - 2 * samples[1] + samples[0]) -
    (samples[3] - 2 * samples[2] + samples[1])) < 1e-12);
  const impact = advance(match, 60, toss).find(event => event.type === 'miss');
  assert.ok(impact && Math.abs(impact.y - FLOOR_Y - .12) < 1e-10);
  assert.ok(impact.pos.x > 0 && impact.pos.x < 8.5);
});

test('a shot can hit a player whose sweep crosses its path between ticks', () => {
  const match = play();
  park(match, 0, -5.2, 4.6);
  park(match, 1, -1.5, 0);
  park(match, 2, 6.1, -1.10);
  park(match, 3, 8.2, -4.6);
  match.players[2].velocity = { x: 0, z: 150 };
  match.shots.push({ id: 0, by: 0, team: 0, pos: { x: 6, z: 0 }, direction: { x: 1, z: 0 }, age: 6 });
  assert.ok(advance(match, 1).some(event => event.type === 'splat' && event.player === 2));
});

test('a loaded bot throws when the rail prevents a closer approach', () => {
  const match = play();
  park(match, 0, -8.25, 4.64);
  park(match, 1, -5.9, -4.7);
  park(match, 2, 8.0, -4.8);
  park(match, 3, RAIL_HALF_WIDTH + PLAYER_RADIUS, 4.12);
  match.players[1].safeUntil = match.tick + 140;
  match.players[3].loaded = true;
  match.players[3].stunnedUntil = 0;
  assert.ok(advance(match, 85).some(event => event.type === 'toss' && event.player === 3));
});

test('a loaded bot chooses the farther rival when cover blocks the closer one', () => {
  const match = new PieMatch(17);
  match.start();
  advance(match, READY_TICKS - 1);
  park(match, 0, -7, 3.2);
  park(match, 1, -5.1, -1.7);
  park(match, 2, 2.1, -.6);
  park(match, 3, 2.1, -4.5);
  match.players[1].loaded = true;
  match.players[1].stunnedUntil = 0;

  const hit = advance(match, 75).find(event => event.type === 'splat');
  assert.ok(hit?.type === 'splat' && hit.by === 1 && hit.player === 3);
});

test('a bot dodges a reachable shot and keeps seeking pies when cover intercepts it', () => {
  const matchInit = new PieMatch(17);
  matchInit.start();
  advance(matchInit, READY_TICKS - 1);
  const crate = matchInit.crates[3];

  const scenarios = [
    { z: crate.z, mode: 'seek-pie' },
    { z: -1.2, mode: 'dodge' },
  ];
  for (const { z, mode } of scenarios) {
    const match = new PieMatch(17);
    match.start();
    advance(match, READY_TICKS - 1);
    park(match, 0, -8.46, z);
    park(match, 1, -1.8, -4.3);
    park(match, 2, 2.5, z);
    park(match, 3, 8.2, -4.3);
    match.players[2].stunnedUntil = 0;
    match.shots.push({ id: 0, by: 0, team: 0, pos: { x: -1.5, z }, direction: { x: 1, z: 0 }, age: 6 });

    advance(match, 1);
    assert.equal(match.botMode(2), mode);
    assert.ok(advance(match, 18).every(event => event.type !== 'splat'));
  }
});

function scriptedInput(match: PieMatch): PieInput {
  const me = match.players[0];
  const distance = (point: Vec) => Math.hypot(point.x - me.pos.x, point.z - me.pos.z);
  const aim = (point: Vec) => {
    const gap = distance(point) || 1;
    return { x: (point.x - me.pos.x) / gap, z: (point.z - me.pos.z) / gap };
  };
  if (me.loaded) {
    const rival = match.players.slice(2).sort((a, b) =>
      (distance(a.pos) + (a.safeUntil > match.tick ? 8 : 0)) -
      (distance(b.pos) + (b.safeUntil > match.tick ? 8 : 0)))[0];
    const move = aim(rival.pos);
    const tossAim = match.aimFor(me);
    const canHit = distance(rival.pos) < 9.5 && match.guideDistance(me.pos, tossAim) >= distance(rival.pos) - 0.5;
    return { move, toss: canHit && match.tick % 12 === 1 };
  }
  const oven = match.ovens.filter(oven => oven.pos.x < 0).sort((a, b) =>
    (distance(a.pos) + Math.max(0, a.refillAt - match.tick) / 16) -
    (distance(b.pos) + Math.max(0, b.refillAt - match.tick) / 16))[0];
  return { move: aim(oven.pos), toss: false };
}

test('seeded rounds finish and repeat the score, bots and projectile events', () => {
  const observed = new Set<number | null>();
  for (let seed = 0; seed < 24; seed++) {
    const a = new PieMatch(seed);
    const b = new PieMatch(seed);
    a.start();
    b.start();
    let splats = 0;
    const pickups = [0, 0, 0, 0];
    const throws = [0, 0, 0, 0];
    while (a.phase !== 'results') {
      const input = scriptedInput(a);
      a.step(input);
      b.step(input);
      assert.deepEqual(a.events, b.events);
      for (const event of a.events) {
        if (event.type === 'splat') splats++;
        if (event.type === 'pickup') pickups[event.player]++;
        if (event.type === 'toss') throws[event.player]++;
      }
    }
    observed.add(a.winner);
    assert.equal(a.tick, READY_TICKS + ROUND_TICKS);
    assert.deepEqual(a.players, b.players);
    assert.deepEqual(a.scores, b.scores);
    assert.equal(a.scores[0] + a.scores[1], splats);
    assert.ok(splats >= 2, 'there should be active scoring in seed ' + seed);
    for (let bot = 1; bot <= 3; bot++) {
      assert.ok(pickups[bot] >= 3 && throws[bot] >= 3, 'bot ' + bot + ' should engage in seed ' + seed);
    }
  }
  assert.ok(observed.has(0) && observed.has(1), 'both teams should win under the same input policy');
});

