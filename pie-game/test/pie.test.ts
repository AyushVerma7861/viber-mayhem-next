import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planFrame } from '../src/pie/frame-clock.ts';
import { coverLayoutForSeed, mixNextCoverSeed } from '../src/pie/round-seed.ts';
import { courtDirection, selectCamera } from '../src/pie/team-camera.ts';
import {
  LAUNCH_Y, HALF_WIDTH, SHOT_REACH, SHOT_SPEED, HIT_GRACE_TICKS, HIT_STUN_TICKS, OVEN_SPOTS, PIE_REFILL_TICKS, SPAWNS,
  PLAYER_RADIUS, PieMatch, RAIL_HALF_WIDTH, READY_TICKS, ROUND_TICKS, ZERO,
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

test('seeds mix the classic and shifted openings while replaying the same conveyor phase', () => {
  const classic = new PieMatch(17);
  const shifted = new PieMatch(18);
  const another = new PieMatch(20);
  assert.equal(classic.coverLayout, 'classic');
  assert.deepEqual(classic.crates.map(crate => crate.z), [-4.1, 2.3, -2.3, 4.1]);
  assert.equal(shifted.coverLayout, 'shifted');
  assert.notDeepEqual(shifted.crates, another.crates);
  assert.ok(Math.abs(shifted.crates[0].z + shifted.crates[3].z) < 1e-10);
  assert.ok(Math.abs(shifted.crates[1].z + shifted.crates[2].z) < 1e-10);
  const opening = { crates: structuredClone(shifted.crates), offset: shifted.conveyorOffset };
  shifted.start();
  advance(shifted, READY_TICKS + 47);
  shifted.restart();
  assert.deepEqual({ crates: shifted.crates, offset: shifted.conveyorOffset }, opening);

  assert.equal(mixNextCoverSeed(21, 17, 1), 21);
  assert.equal(coverLayoutForSeed(mixNextCoverSeed(21, 17, 2)), 'shifted');
  assert.equal(coverLayoutForSeed(mixNextCoverSeed(20, 18, 2)), 'classic');
});

test('team halves are 180-degree rotations, not reflections', () => {
  for (let i = 0; i < 4; i++) {
    assert.equal(OVEN_SPOTS[i + 4].x, -OVEN_SPOTS[i].x);
    assert.equal(OVEN_SPOTS[i + 4].z, -OVEN_SPOTS[i].z);
  }
  for (let i = 0; i < 2; i++) {
    assert.equal(SPAWNS[i + 2].x, -SPAWNS[i].x);
    assert.equal(SPAWNS[i + 2].z, -SPAWNS[i].z);
  }
});

test('team-side controls follow the screen and preserve analog strength', () => {
  for (const id of ['west', 'east']) {
    const camera = selectCamera(id as 'west' | 'east');
    const yaw = camera.yaw * Math.PI / 180;
    const pitch = camera.pitch * Math.PI / 180;
    const facing = -camera.side;
    for (const input of [{ x: 1, z: 0 }, { x: 0, z: -1 }, { x: 1, z: -1 }, { x: -.24, z: .35 }]) {
      const move = courtDirection(input, camera);
      const screenX = (move.x * Math.sin(yaw) + move.z * Math.cos(yaw)) * facing;
      const screenZ = -(move.x * Math.cos(yaw) - move.z * Math.sin(yaw)) * Math.sin(pitch) * facing;
      assert.ok(Math.abs(screenX * input.z - screenZ * input.x) < 1e-12);
      assert.ok(screenX * input.x + screenZ * input.z > 0);
      assert.ok(Math.abs(Math.hypot(move.x, move.z) - Math.min(1, Math.hypot(input.x, input.z))) < 1e-12);
    }
  }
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
    match.shots.push({ id, by: id, team: 0, age: 4, speed: SHOT_SPEED, pos: { x: target.x - .93, z: target.z }, direction: { x: 1, z: 0 } });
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
  const impact = advance(match, 30, toss).find(event => event.type === 'crate-hit');
  assert.ok(impact && impact.crateId === crate.id);
  assert.equal(impact.y, LAUNCH_Y);
  assert.deepEqual(match.scores, [0, 0]);
});

test('a flat shot loses speed and splats at its range limit without lofting', () => {
  const match = play();
  match.crates = [];
  const startX = -HALF_WIDTH + PLAYER_RADIUS;
  park(match, 0, startX, 0);
  park(match, 1, -4.5, 4.7);
  park(match, 2, 2.3, -4.7);
  park(match, 3, 7.0, 4.7);
  match.players[0].loaded = true;
  advance(match, 1, toss);
  const shot = match.shots[0];
  assert.ok(shot && shot.speed < SHOT_SPEED);
  const earlierSpeed = shot.speed;
  advance(match, 4);
  assert.ok(shot.speed < earlierSpeed);
  const impact = advance(match, 48).find(event => event.type === 'miss');
  assert.ok(impact);
  assert.equal(impact.y, LAUNCH_Y);
  assert.ok(Math.abs(impact.pos.x - (startX + SHOT_REACH)) < 1e-7);
  assert.equal(match.shots.length, 0);
});

test('movement and aim can stop without throwing a loaded pie', () => {
  const match = play();
  const human = match.players[0];
  human.loaded = true;
  for (const x of [-1, 1]) {
    const events = advance(match, 6, { move: { x, z: 0 }, toss: false }).concat(advance(match, 3));
    assert.ok(!events.some(event => event.type === 'toss' && event.player === 0));
    assert.ok(human.loaded);
  }
});

test('explicit throws allow all 360 degrees while moving', () => {
  for (let deg = 0; deg < 360; deg += 5) {
    const match = play();
    const human = match.players[0];
    human.loaded = true;
    const start = human.pos;
    const radians = deg * Math.PI / 180;
    const direction = { x: Math.cos(radians), z: Math.sin(radians) };
    const events = advance(match, 1, { move: { x: 0, z: 1 }, aim: { direction }, toss: true });
    assert.equal(events.filter(event => event.type === 'toss' && event.player === 0).length, 1);
    assert.ok(human.pos.z > start.z);
    assert.equal(human.loaded, false);
    const ownShot = match.shots.find(shot => shot.by === 0)!;
    assert.ok(Math.hypot(ownShot.direction.x - direction.x, ownShot.direction.z - direction.z) < 1e-12);
  }
});

test('cursor aim uses the actual launch position and is stable over the player', () => {
  const match = play();
  const human = match.players[0];
  const initial = human.facing;
  // A point inside the aim dead zone keeps the last direction even during a sidestep.
  advance(match, 1, { move: { x: 0, z: 1 }, aim: { point: human.pos }, toss: false });
  assert.deepEqual(human.facing, initial);
  const point = { x: -1.4, z: -2.6 };
  human.loaded = true;
  advance(match, 1, { move: { x: 0, z: 1 }, aim: { point }, toss: true });
  const shot = match.shots.find(proj => proj.by === human.id)!;
  const dx = point.x - human.pos.x;
  const dz = point.z - human.pos.z;
  assert.ok(Math.abs(dx * shot.direction.z - dz * shot.direction.x) < 1e-12);
  assert.ok(dx * shot.direction.x + dz * shot.direction.z > 0);
});

test('a shot can hit a player whose sweep crosses its path between ticks', () => {
  const match = play();
  park(match, 0, -5.2, 4.6);
  park(match, 1, -1.5, 0);
  park(match, 2, 6.1, -1.10);
  park(match, 3, 8.2, -4.6);
  match.players[2].velocity = { x: 0, z: 150 };
  match.shots.push({ id: 0, by: 0, team: 0, pos: { x: 6, z: 0 }, direction: { x: 1, z: 0 }, age: 6, speed: SHOT_SPEED });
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

test('a bot charges a picked-up pie and pauses briefly after throwing', () => {
  const match = play(17);
  match.crates = [];
  const oven = match.ovens[0];
  park(match, 0, -7, 4.9);
  park(match, 1, oven.pos.x, oven.pos.z);
  park(match, 2, 3.5, -3.6);
  park(match, 3, 4.5, 4.6);
  match.players[1].stunnedUntil = 0;
  const loadAt = match.tick + 1;
  advance(match, 1);
  assert.ok(match.players[1].loaded);
  let tossAt = 0;
  for (let i = 0; i < 195; i++) {
    match.step(idle);
    if (match.events.some(event => event.type === 'toss' && event.player === 1)) {
      tossAt = match.tick;
      break;
    }
  }
  assert.ok(tossAt - loadAt >= 57 && tossAt - loadAt <= 195);
  assert.equal(match.botMode(1), 'recover');
  const thrownFrom = match.players[1].pos;
  advance(match, 12);
  // Runners now decelerate instead of stopping dead, so the bot settles a short distance past the throw.
  const settled = Math.hypot(match.players[1].pos.x - thrownFrom.x, match.players[1].pos.z - thrownFrom.z);
  assert.ok(settled < 0.3, 'bot should settle after throwing, moved ' + settled.toFixed(3));
});

test('cover decisions do not make a bot target a farther opponent through the level', () => {
  const match = new PieMatch(21);
  match.start();
  advance(match, READY_TICKS - 1);
  park(match, 0, -7, 4.9);
  park(match, 1, -4.4, 0);
  park(match, 2, 2.4, 0);
  park(match, 3, 2.8, 4.4);
  match.crates[0].z = 0;
  match.players[1].loaded = true;
  match.players[1].stunnedUntil = 0;
  advance(match, 1);
  const shot = match.shots.find(shot => shot.by === 1);
  assert.ok(shot);
  assert.deepEqual(shot.direction, { x: 1, z: 0 });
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
    return canHit && match.tick % 12 === 1 ? toss : { move, toss: false };
  }
  const oven = match.ovens.filter(oven => oven.pos.x < 0).sort((a, b) =>
    (distance(a.pos) + Math.max(0, a.refillAt - match.tick) / 16) -
    (distance(b.pos) + Math.max(0, b.refillAt - match.tick) / 16))[0];
  return { move: aim(oven.pos), toss: false };
}

test('seeded rounds finish and repeat the score, bots and projectile events', () => {
  for (let seed = 0; seed < 24; seed++) {
    const a = new PieMatch(seed);
    const b = new PieMatch(seed);
    a.start();
    b.start();
    let splats = 0;
    while (a.phase !== 'results') {
      const input = scriptedInput(a);
      a.step(input);
      b.step(input);
      assert.deepEqual(a.events, b.events);
      for (const event of a.events) {
        if (event.type === 'splat') splats++;
      }
    }
    assert.equal(a.tick, READY_TICKS + ROUND_TICKS);
    assert.deepEqual(a.players, b.players);
    assert.deepEqual(a.scores, b.scores);
    assert.equal(a.scores[0] + a.scores[1], splats);
    assert.ok(splats >= 2, 'there should be active scoring in seed ' + seed);
  }
});

test('each bot picks up and throws repeatedly in both openings during practice', () => {
  for (let seed = 0; seed < 24; seed++) {
    const match = new PieMatch(seed);
    match.start();
    const pickups = [0, 0, 0, 0];
    const throws = [0, 0, 0, 0];
    while (match.phase !== 'results') {
      match.step(idle);
      for (const event of match.events) {
        if (event.type === 'pickup') pickups[event.player]++;
        if (event.type === 'toss') throws[event.player]++;
      }
    }
    for (let bot = 1; bot <= 3; bot++) {
      assert.ok(pickups[bot] >= 3 && throws[bot] >= 3, 'bot ' + bot + ' should engage in seed ' + seed);
    }
  }
});


test('mirrored clean hits use the same scoring and recovery rules for both teams', () => {
  for (const team of [0, 1] as const) {
    const match = play();
    match.crates = [];
    const sign = team === 0 ? 1 : -1;
    const shooter = team === 0 ? 0 : 2;
    const target = team === 0 ? 2 : 0;
    park(match, shooter, -3 * sign, 0);
    park(match, target, 3 * sign, 0);
    park(match, 1, -5, 4);
    park(match, 3, 5, -4);
    match.shots.push({ id: 9, by: shooter, team, age: 1, speed: SHOT_SPEED,
      pos: { x: -3 * sign, z: 0 }, direction: { x: sign, z: 0 } });
    const events = advance(match, 19);
    assert.equal(events.filter(event => event.type === 'splat').length, 1);
    assert.equal(match.scores[team], 1);
    assert.equal(match.scores[1 - team], 0);
    assert.equal(match.players[target].stunnedUntil - match.players[target].hitAt, HIT_STUN_TICKS);
  }
});
