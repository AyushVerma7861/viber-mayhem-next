import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HZ, PLAYER_RADIUS } from '../src/simulation.ts';
import {
  CLOSING_BELL, CLOSING_BELL_3D, CLOSING_BELL_BELL_TEST, CLOSING_BELL_CHAOS, CLOSING_BELL_COMPACT, CLOSING_BELL_CROSSING,
  CLOSING_BELL_MIXED_TRAFFIC, CLOSING_BELL_OVERHEAD, CLOSING_BELL_QUICK_STEP, CLOSING_BELL_TROLLEY,
  FILE_RADIUS, FOLDER, HEIST_ARENAS, MARKET,
  moveOnFloor, PICKUP_RADIUS, ROLLING_CHAIR, VAULT, walkable,
} from '../src/bank-heist/arena.ts';
import type { HazardKind, HeistArena } from '../src/bank-heist/arena.ts';
import {
  BELL_NOTICE_TICKS, canQuickStep, DROP_SLIDE_TICKS, FOLDER_FLIGHT_TICKS, FOLDER_RIVAL_PRIORITY_TICKS, HeistMatch,
  quickStepPhase, READY_TICKS, RECOVERY_TICKS,
  STUMBLE_TICKS, SWAP_NOTICE_TICKS, trafficDragTicks, TROLLEY_DRAG_TICKS,
} from '../src/bank-heist/simulation.ts';

const STILL = { x: 0, z: 0 };

function fixture(arena: HeistArena = MARKET): HeistMatch {
  const match = new HeistMatch(arena, 17);
  for (const bot of match.players.slice(1)) bot.recoverAt = match.endTick + 1;
  while (match.tick < READY_TICKS) match.step(STILL);
  return match;
}

function quickStepFixture(): HeistMatch {
  const match = fixture(CLOSING_BELL_QUICK_STEP);
  match.nextCar.fill(Infinity);
  match.supplies.fill(Infinity);
  return Object.assign(match, { steerBot: () => STILL, botQuickStep: () => undefined });
}

test('each seat follows its own input instead of the shared bot brain', () => {
  const match = new HeistMatch(MARKET, 23);
  for (const idle of match.players.slice(2)) idle.recoverAt = match.endTick + 1;
  while (match.tick < READY_TICKS) match.stepSeats([]);
  match.stepSeats([{ direction: { x: 1, z: 0 } }, { direction: { x: -1, z: 0 } }]);
  assert.ok(Math.abs(match.players[0].heading - Math.PI / 2) < 1e-6, 'seat 0 turns right');
  assert.ok(Math.abs(match.players[1].heading + Math.PI / 2) < 1e-6, 'seat 1 turns left');
});

test('Bank Heist uses distinct 85 and 50 second round deadlines', () => {
  for (const [index, arena] of HEIST_ARENAS.entries()) {
    const match = new HeistMatch(arena, 17);
    const player = match.players[0];
    const time = index ? 50 : 85;
    assert.equal(match.phase, 'ready');
    assert.equal(match.secondsLeft, time);
    for (let i = 0; i < READY_TICKS; i++) match.step({ x: 1, z: 0 });
    assert.deepEqual(player.position, arena.homes[0]);
    assert.equal(match.phase, 'play');
    for (let i = 0; i < time * HZ - 1; i++) match.step(STILL);
    assert.equal(match.secondsLeft, 1);
    match.step(STILL);
    assert.equal(match.tick, READY_TICKS + time * HZ);
    assert.equal(match.phase, 'result');
    assert.equal(match.secondsLeft, 0);
    assert.equal(match.events.at(-1)?.type, 'finish');
    match.step({ x: 1, z: 0 });
    assert.equal(match.tick, match.endTick);
    assert.deepEqual(match.events, []);
  }
});

test('Market Run pickup reserves one bag and only the carrier’s safe accepts it', () => {
  const match = fixture();
  const you = match.players[0];
  Object.assign(you.position, MARKET.supplies[0]);
  match.step(STILL);
  assert.equal(you.carrying, true);
  const respawn = match.supplies[0] - match.tick;
  assert.ok(respawn >= 2 * HZ && respawn <= 4 * HZ);
  Object.assign(you.position, MARKET.supplies[1]);
  match.step(STILL);
  assert.equal(match.supplies[1], READY_TICKS);
  Object.assign(you.position, MARKET.homes[1]);
  match.step(STILL);
  assert.equal(you.carrying, true);
  assert.equal(you.score, 0);
  Object.assign(you.position, MARKET.homes[0]);
  match.step(STILL);
  assert.equal(you.carrying, false);
  assert.equal(you.score, 1);
});

test('Traffic takes the carried bag and returns the player home after 1.5 seconds', () => {
  const match = fixture();
  const you = match.players[0];
  you.carrying = true;
  you.score = 3;
  const lane = MARKET.lanes[0];
  Object.assign(you.position, { x: 0, z: lane.z });
  match.cars.push({ id: 0, lane: 0, x: -1.79, z: lane.z, previous: -1.79, direction: lane.direction });
  match.step(STILL);
  assert.ok(match.events.some(event => event.type === 'hit' && event.seat === 0));
  assert.equal(you.carrying, false);
  assert.equal(you.score, 3);
  assert.equal(you.recoverAt, match.tick + RECOVERY_TICKS);
  for (let i = 1; i < RECOVERY_TICKS; i++) match.step({ x: 0, z: 1 });
  assert.notEqual(you.recoverAt, 0);
  match.step(STILL);
  assert.equal(you.recoverAt, 0);
  assert.deepEqual(you.position, MARKET.homes[0]);
});

test('Vault Raid transfers a bag from a rival stash to the raider’s safe', () => {
  const match = fixture(VAULT);
  const [you, rival, other] = match.players;
  rival.score = 1;
  match.step(STILL);
  assert.equal(you.carrying, false);
  Object.assign(you.position, VAULT.homes[1]);
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'steal', seat: 0, from: 1 }]);
  assert.equal(rival.score, 0);
  Object.assign(you.position, VAULT.homes[2]);
  match.step(STILL);
  assert.equal(other.score, 0);
  Object.assign(you.position, VAULT.homes[0]);
  match.step(STILL);
  assert.equal(you.carrying, false);
  assert.equal(you.score, 1);
  assert.deepEqual(match.leaders.map(player => player.seat), [0]);
});

test('Vault Raid’s shared gold is finite and makes a stash vulnerable after deposit', () => {
  const match = fixture(VAULT);
  const you = match.players[0];
  Object.assign(you.position, VAULT.supplies[0]);
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'pickup', seat: 0 }]);
  assert.equal(match.supplies[0], Infinity);
  Object.assign(you.position, VAULT.homes[0]);
  match.step(STILL);
  assert.equal(you.score, 1);
  Object.assign(you.position, VAULT.supplies[0]);
  match.step(STILL);
  assert.equal(you.carrying, false);
});

test('The two arenas replay deterministically and every bot can keep banking', () => {
  for (const arena of HEIST_ARENAS) {
    const one = new HeistMatch(arena, 17);
    const two = new HeistMatch(arena, 17);
    const deposits = [0, 0, 0, 0];
    for (let i = 0; i < one.endTick; i++) {
      one.step(STILL);
      two.step(STILL);
      assert.deepEqual(one.events, two.events);
      for (const event of one.events) if (event.type === 'deposit') deposits[event.seat]++;
      for (const runner of one.players) assert.ok(walkable(arena, runner.position.x, runner.position.z));
      if (arena.id === 'vault') {
        const stock = one.players.reduce((total, player) => total + player.score + Number(player.carrying), 0);
        assert.equal(stock + one.supplies.filter(Number.isFinite).length, arena.supplies.length);
      }
    }
    assert.deepEqual(one.players, two.players);
    assert.ok(deposits.slice(1).every(score => score >= 5), arena.name + ' had a stalled bot');
  }
});

test('Closing Bell places every printer and desk on opposite sides of both chair lanes', () => {
  const { supplies, homes, lanes } = CLOSING_BELL;
  assert.deepEqual(lanes.map(lane => lane.direction), [1, -1]);
  assert.equal(supplies.length, 4);
  assert.equal(homes.length, 4);
  for (const [index, supply] of supplies.entries()) {
    const home = homes[index];
    assert.equal(supply.x, home.x);
    assert.ok(walkable(CLOSING_BELL, supply.x, supply.z));
    assert.ok(walkable(CLOSING_BELL, home.x, home.z));
    assert.ok(lanes.every(lane => supply.z + PICKUP_RADIUS < lane.z && home.z - FILE_RADIUS > lane.z));
    for (let z = supply.z; z <= home.z; z += 0.1) assert.ok(walkable(CLOSING_BELL, supply.x, z));
  }
});

for (const arena of [CLOSING_BELL_OVERHEAD, CLOSING_BELL_3D, CLOSING_BELL_CROSSING, CLOSING_BELL_CHAOS, CLOSING_BELL_COMPACT,
  CLOSING_BELL_TROLLEY]) {
  test(`${arena.name} uses a compact, reachable printer row with no gap behind it`, () => {
    for (const point of [...arena.supplies, ...arena.homes]) assert.ok(walkable(arena, point.x, point.z));
    for (const [index, printer] of arena.printers.slice(1).entries()) {
      const previous = arena.printers[index];
      const gap = printer.x - previous.x - (printer.width + previous.width) / 2;
      assert.ok(gap > 0 && gap < 0.2);
      assert.equal(walkable(arena, (printer.x + previous.x) / 2, printer.z), false);
    }
    const wall = arena.serviceWall!;
    const printer = arena.printers[0];
    const rearAisle = (wall.z + wall.depth / 2 + printer.z - printer.depth / 2) / 2;
    assert.equal(walkable(arena, printer.x, rearAisle), false);
  });

  test(`${arena.name} closes the lane ends and requires a two-lane crossing`, () => {
    for (const lane of arena.lanes) {
      assert.ok(arena.supplies.every(supply => supply.z + PICKUP_RADIUS < lane.z));
      assert.ok(arena.homes.every(home => home.z - FILE_RADIUS > lane.z));
      for (const direction of [-1, 1]) {
        const runner = { x: 0, z: lane.z };
        for (let i = 0; i < 100; i++) moveOnFloor(arena, runner, direction * 0.1, 0);
        assert.equal(runner.x, direction * (arena.width / 2 - PLAYER_RADIUS));
      }
    }
    assert.equal(walkable(arena, 0, arena.depth / 2), false);
    const x = arena.chaos ? arena.width / 2 - 2.4 : arena.width / 2 - PLAYER_RADIUS;
    const runner = { x, z: -3.5 };
    for (let i = 0; i < 100; i++) moveOnFloor(arena, runner, 0, -0.05);
    const wall = arena.printerSideWalls?.find(block => block.x > 0) ?? arena.serviceWall!;
    const wallFront = wall.z + wall.depth / 2 + PLAYER_RADIUS;
    assert.ok(runner.z >= wallFront - 1e-9 && runner.z < wallFront + 0.05);
  });
}

test('Trolley Crossing closes the side approaches and bunches the four filing desks', () => {
  const arena = CLOSING_BELL_TROLLEY;
  const outer = arena.printers.at(-1)!;
  assert.ok(arena.homes.every(home => home.z < CLOSING_BELL_COMPACT.homes[0].z));
  for (const wall of arena.printerSideWalls!) {
    const side = Math.sign(wall.x);
    const x = side * (outer.x + outer.width / 2 + PLAYER_RADIUS);
    assert.equal(walkable(arena, x, outer.z), false);
    assert.equal(walkable(arena, side * (arena.width / 2 - PLAYER_RADIUS - 0.01), outer.z), false);
    assert.ok(walkable(arena, side * outer.x, arena.supplies[0].z));
  }
  for (let i = 1; i < arena.desks.length; i++) {
    const delta = arena.desks[i].x - arena.desks[i - 1].x;
    assert.ok(delta > 2 * FILE_RADIUS);
    assert.ok(delta - arena.desks[i].width < 2 * PLAYER_RADIUS);
  }
  for (const bell of arena.chaos!.bells) {
    assert.ok(walkable(arena, bell.x - Math.sign(bell.x) * 0.9, bell.z));
  }
});

test('The Bell Test offers a return-lane bell from either inner approach and keeps the filing paths clear', () => {
  const arena = CLOSING_BELL_BELL_TEST;
  const match = fixture(arena);
  const baseline = fixture(CLOSING_BELL_TROLLEY);
  const filingBell = match.chaos!.bells[1];
  assert.deepEqual(match.chaos!.bells[0], baseline.chaos!.bells[0]);
  assert.deepEqual(match.bellNear(baseline.chaos!.bells[1].position), undefined);
  assert.equal(walkable(arena, filingBell.position.x, filingBell.position.z), false);
  for (const x of [-1.02, 1.02]) {
    const approach = { x, z: 3.65 };
    assert.ok(walkable(arena, approach.x, approach.z));
    assert.equal(match.bellNear(approach), filingBell);
    assert.equal(baseline.bellNear(approach), undefined);
  }
  for (const home of arena.homes) {
    for (let z = arena.lanes[1].z; z <= home.z; z += 0.05) assert.ok(walkable(arena, home.x, z));
  }
  Object.assign(match.players[0].position, { x: -1.02, z: 3.65 });
  match.step(STILL, true);
  assert.deepEqual(match.events, [{ type: 'bell', lane: 1, seat: 0 }]);
  assert.equal(filingBell.launchAt, match.tick + BELL_NOTICE_TICKS);
});

test('The opening trolleys travel at arena speed and a bell leaves room for the longer footprint', () => {
  const arena = CLOSING_BELL_TROLLEY;
  const { speed, halfLength, openingDelaySeconds } = arena.traffic;
  const opening = fixture(arena);
  assert.deepEqual(opening.nextCar, openingDelaySeconds!.map(seconds => READY_TICKS + Math.round(seconds * HZ)));
  const first = opening.nextCar[0];
  while (opening.tick < first) opening.step(STILL);
  assert.deepEqual(opening.events, [{ type: 'car', lane: 0 }]);
  assert.ok(Math.abs(Math.abs(opening.cars[0].x - opening.cars[0].previous) - speed / HZ) < 1e-10);

  const match = fixture(arena);
  const bell = match.chaos!.bells[1];
  const launch = match.tick + 1 + BELL_NOTICE_TICKS;
  match.nextCar[0] = Infinity;
  match.nextCar[1] = launch - 30;
  Object.assign(match.players[0].position, { x: bell.position.x, z: bell.position.z + 0.91 });
  match.step(STILL, true);
  assert.equal(bell.launchAt, launch);
  assert.ok(match.nextCar[1] > launch);
  while (match.cars.length < 2 && match.tick < launch + HZ) match.step(STILL);
  assert.equal(match.cars.length, 2);
  assert.ok(Math.abs(match.cars[0].x - match.cars[1].x) >= 2 * halfLength + 0.3);
});

test('The swap redirects a held folder immediately, including a delivery at the exact swap tick', () => {
  const match = fixture(CLOSING_BELL_CHAOS);
  const { swapAt } = match.chaos!;
  match.nextCar.fill(Infinity);
  match.tick = swapAt - SWAP_NOTICE_TICKS - 1;
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'swap-notice' }]);
  const runner = match.players[0];
  const oldDesk = match.homeFor(0);
  runner.carrying = true;
  Object.assign(runner.position, oldDesk);
  match.tick = swapAt - 1;
  match.step(STILL);
  assert.equal(match.events[0]?.type, 'desk-swap');
  assert.deepEqual(match.players.map(player => match.deskOf(player.seat)), [1, 3, 0, 2]);
  assert.equal(runner.score, 0);
  assert.equal(runner.carrying, true);
  assert.deepEqual(runner.position, oldDesk);
  Object.assign(runner.position, match.homeFor(0));
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'deposit', seat: 0 }]);
  assert.equal(runner.score, 1);
});

test('A chair bell has range, lead time and cooldown and leaves space before the following chair', () => {
  const match = fixture(CLOSING_BELL_CHAOS);
  match.nextCar.fill(Infinity);
  const bell = match.chaos!.bells[1];
  match.step(STILL, true);
  assert.equal(bell.launchAt, Infinity);
  Object.assign(match.players[0].position, { x: bell.position.x, z: bell.position.z + 0.91 });
  match.nextCar[1] = match.tick + BELL_NOTICE_TICKS + 2;
  match.step(STILL, true);
  const launch = match.tick + BELL_NOTICE_TICKS;
  assert.equal(bell.launchAt, launch);
  assert.deepEqual(match.events, [{ type: 'bell', lane: 1, seat: 0 }]);
  const cooldown = bell.readyAt;
  match.step(STILL, true);
  assert.equal(bell.readyAt, cooldown);
  while (match.tick < launch - 1) match.step(STILL);
  assert.equal(match.cars.length, 0);
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'car', lane: 1, extra: true }]);
  assert.equal(bell.launchAt, Infinity);
  assert.equal(match.nextCar[0], Infinity);
  assert.ok(match.nextCar[1] - launch >= Math.round(HZ * 0.4));
  while (match.cars.length < 2) match.step(STILL);
  assert.ok(Math.abs(match.cars[0].x - match.cars[1].x) > CLOSING_BELL_CHAOS.traffic.halfLength * 2);
});

test('A chair fumbles the folder onto the floor and the runner gets up where they fell', () => {
  const match = fixture(CLOSING_BELL_CHAOS);
  match.nextCar.fill(Infinity);
  const you = match.players[0];
  const lane = CLOSING_BELL_CHAOS.lanes[1];
  Object.assign(you.position, { x: 0, z: lane.z + 0.6 });
  you.carrying = true;
  match.cars.push({ ...lane, id: 0, lane: 1, x: 0, previous: 0 });
  match.step(STILL);
  const [folder] = match.chaos!.loose;
  assert.equal(you.carrying, false);
  assert.equal(you.recoverAt, match.tick + STUMBLE_TICKS);
  const fallen = { ...you.position };
  const impact = { ...folder.position };
  match.cars.length = 0;
  while (match.tick < folder.droppedAt + DROP_SLIDE_TICKS) match.step(STILL);
  assert.ok(Math.hypot(folder.position.x - impact.x, folder.position.z - impact.z) > 0.45);
  const rival = match.players[1];
  rival.recoverAt = 0;
  Object.assign(rival.position, folder.position);
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'pickup', seat: 1, fromFloor: true }]);
  assert.equal(match.chaos!.loose.length, 0);
  rival.recoverAt = match.endTick + 1;
  while (you.recoverAt) match.step(STILL);
  assert.deepEqual(you.position, fallen);
});

test('Quick Step plants, commits to the aimed direction and recharges at the exact tick', () => {
  const tune = CLOSING_BELL_QUICK_STEP.quickStep!;
  const match = quickStepFixture();
  const you = match.players[0];
  Object.assign(you.position, { x: -2, z: -1 });
  const diagonal = { x: 1, z: 1 };
  match.step(STILL, true, STILL);
  assert.deepEqual(match.events, []);
  assert.equal(quickStepPhase(you, match.tick), 'ready');
  match.step(STILL, true, diagonal);
  const start = match.tick;
  assert.deepEqual(match.events, [{ type: 'quick-step', seat: 0 }]);
  assert.equal(match.chaos!.bells.length, 0);
  assert.equal(quickStepPhase(you, start), 'plant');
  while (match.tick < start + tune.windupTicks - 1) match.step({ x: -1, z: 0 });
  assert.deepEqual(you.position, { x: -2, z: -1 });
  while (match.tick < start + tune.windupTicks + tune.burstTicks - 1) match.step({ x: -1, z: 0 });
  const travel = tune.burstSpeed * tune.burstTicks / HZ;
  assert.equal(quickStepPhase(you, match.tick), 'step');
  assert.ok(Math.abs(you.position.x + 2 - travel / Math.SQRT2) < 1e-9);
  assert.ok(Math.abs(you.position.z + 1 - travel / Math.SQRT2) < 1e-9);
  const before = { ...you.position };
  match.step({ x: -1, z: 0 });
  assert.equal(quickStepPhase(you, match.tick), 'recharge');
  assert.ok(you.position.x < before.x && you.position.z === before.z);
  while (match.tick < start + tune.cooldownTicks - 2) match.step(STILL);
  match.step(STILL, false, diagonal);
  assert.deepEqual(match.events, []);
  assert.equal(canQuickStep(you, match.tick), false);
  match.step(STILL, false, diagonal);
  assert.deepEqual(match.events, [{ type: 'quick-step', seat: 0 }]);
  assert.equal(quickStepPhase(new HeistMatch(CLOSING_BELL_QUICK_STEP, 17).players[0], 0), 'ready');
});

test('A shoulder bump uses a tapered shove, preserves cargo and respects the floor boundary', () => {
  const { width, quickStep } = CLOSING_BELL_QUICK_STEP;
  const edge = width / 2 - PLAYER_RADIUS;
  for (const targetX of [0.4, edge - 0.03]) {
    const match = quickStepFixture();
    const [you, rival] = match.players;
    Object.assign(you.position, { x: targetX - 1.5, z: 0 });
    Object.assign(rival.position, { x: targetX, z: 0 });
    rival.carrying = true;
    rival.folderPoints = 2;
    rival.recoverAt = 0;
    match.chaos!.alpha.phase = 'carried';
    match.step(STILL, false, { x: 1, z: 0 });
    let bumps = 0;
    let previousX = rival.position.x;
    let maxDisplacement = 0;
    for (let tick = 0; tick < quickStep!.windupTicks + quickStep!.burstTicks + quickStep!.shoveTicks; tick++) {
      match.step(STILL);
      bumps += match.events.filter(event => event.type === 'shoulder-bump').length;
      assert.equal(rival.recoverAt, 0);
      assert.equal(rival.folderPoints, 2);
      assert.ok(rival.carrying);
      assert.ok(walkable(CLOSING_BELL_QUICK_STEP, rival.position.x, rival.position.z));
      maxDisplacement = Math.max(maxDisplacement, rival.position.x - previousX);
      previousX = rival.position.x;
    }
    assert.equal(bumps, 1);
    assert.ok(maxDisplacement <= 2 * quickStep!.shoveDistance / (quickStep!.shoveTicks + 1) + 1e-9);
    assert.ok(Math.abs(rival.position.x - Math.min(targetX + quickStep!.shoveDistance, edge)) < 1e-9);
    assert.equal(match.chaos!.loose.length, 0);
  }
});

test('A rival can sidestep a committed Quick Step and desks remain outside the shove zone', () => {
  for (const scenario of ['crossing', 'sidestep', 'filing area']) {
    const match = quickStepFixture();
    const [you, rival] = match.players;
    const z = scenario === 'filing area' ? 3.85 : 0;
    Object.assign(you.position, { x: -1.8, z });
    Object.assign(rival.position, { x: 0, z });
    rival.recoverAt = 0;
    if (scenario === 'sidestep') {
      Object.assign(match, { steerBot: () => match.tick >= READY_TICKS + 9 ? { x: 0, z: 1 } : STILL });
    }
    match.step(STILL, false, { x: 1, z: 0 });
    let bumps = 0;
    while (match.tick < you.quickStep!.burstAt + CLOSING_BELL_QUICK_STEP.quickStep!.burstTicks + 2) {
      match.step(STILL);
      bumps += match.events.filter(event => event.type === 'shoulder-bump').length;
    }
    assert.equal(bumps, scenario === 'crossing' ? 1 : 0, scenario);
  }
});

test('Head-on Quick Steps resolve symmetrically and a second rival cannot immediately chain a shove', () => {
  const headOn = quickStepFixture();
  const [left, right] = headOn.players;
  Object.assign(left.position, { x: -0.9, z: 0 });
  Object.assign(right.position, { x: 0.9, z: 0 });
  right.recoverAt = 0;
  Object.assign(headOn, { botQuickStep: () => ({ x: -1, z: 0 }) });
  headOn.step(STILL, false, { x: 1, z: 0 });
  let bumps = 0;
  while (headOn.tick < READY_TICKS + 31) {
    headOn.step(STILL);
    bumps += headOn.events.filter(event => event.type === 'shoulder-bump').length;
    assert.ok(Math.abs(left.position.x + right.position.x) < 1e-9);
  }
  assert.equal(bumps, 2);
  assert.equal(left.shove?.at, right.shove?.at);

  const match = quickStepFixture();
  const [you, target, third] = match.players;
  Object.assign(you.position, { x: -1.35, z: 0 });
  Object.assign(target.position, { x: 0, z: 0 });
  Object.assign(third.position, { x: 2.0, z: 0 });
  target.recoverAt = third.recoverAt = 0;
  Object.assign(match, {
    botQuickStep: (runner: typeof third) => runner === third && match.tick === READY_TICKS + 14 ? { x: -1, z: 0 } : undefined,
  });
  match.step(STILL, false, { x: 1, z: 0 });
  let targetBumps = 0;
  while (match.tick < READY_TICKS + 40) {
    match.step(STILL);
    targetBumps += match.events.filter(event => event.type === 'shoulder-bump' && event.target === target.seat).length;
  }
  assert.ok(third.quickStep);
  assert.equal(targetBumps, 1);
});

test('A mistimed Quick Step can still be hit and dragged by a trolley while the folder flies', () => {
  const arena = CLOSING_BELL_QUICK_STEP;
  const tune = arena.quickStep!;
  const match = quickStepFixture();
  const lane = arena.lanes[1];
  const you = match.players[0];
  Object.assign(you.position, { x: 0, z: lane.z });
  you.carrying = true;
  you.heading = 0;
  const x = -arena.traffic.halfLength - PLAYER_RADIUS * 0.83 - arena.traffic.speed * (tune.windupTicks + 2) / HZ;
  match.cars.push({ ...lane, id: 0, lane: 1, x, previous: x });
  match.step(STILL, false, { x: 0, z: 1 });
  while (!you.recoverAt && match.tick < READY_TICKS + tune.windupTicks + tune.burstTicks) match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'hit', seat: 0, lostCargo: true }]);
  assert.equal(you.quickStep!.endAt, match.tick);
  assert.equal(you.recoverAt, match.tick + STUMBLE_TICKS);
  assert.equal(you.dragDirection, 1);
  const [folder] = match.chaos!.loose;
  assert.equal(folder.pickupAt, match.tick + FOLDER_FLIGHT_TICKS);
  assert.equal(folder.flight?.landing.z, 0);
  assert.equal(canQuickStep(you, match.tick), false);
});

test('Quick Step inputs leave older arenas unaffected and replay deterministically in the new arena', () => {
  const old = fixture(CLOSING_BELL_TROLLEY);
  old.nextCar.fill(Infinity);
  old.step(STILL, false, { x: 1, z: 0 });
  assert.equal(old.players[0].quickStep, undefined);
  assert.equal(old.chaos!.bells.length, 2);
  const first = new HeistMatch(CLOSING_BELL_QUICK_STEP, 902);
  const second = new HeistMatch(CLOSING_BELL_QUICK_STEP, 902);
  for (let tick = 0; tick < first.endTick; tick++) {
    const input = { x: tick % 317 < 25 ? 1 : 0, z: tick % 317 < 165 ? -1 : 1 };
    const request = tick % 126 === 0 ? input : undefined;
    first.step(input, false, request);
    second.step(input, false, request);
    assert.deepEqual(first.events, second.events);
    assert.ok(!first.events.some(event => event.type === 'bell'));
  }
  assert.deepEqual(first.players, second.players);
  assert.deepEqual(first.chaos, second.chaos);
  assert.equal(first.phase, 'result');
});

test('A trolley drags a hit Viber in its travel direction during the existing recovery', () => {
  const arena = CLOSING_BELL_TROLLEY;
  for (const [index, lane] of arena.lanes.entries()) {
    const match = fixture(arena);
    match.nextCar.fill(Infinity);
    const you = match.players[0];
    Object.assign(you.position, { x: 0, z: lane.z });
    you.carrying = true;
    match.cars.push({ ...lane, id: 0, lane: index, x: 0, previous: 0 });
    match.step(STILL);
    const impactTick = match.tick;
    const [folder] = match.chaos!.loose;
    assert.deepEqual(match.events, [{ type: 'hit', seat: 0, lostCargo: true }]);
    assert.equal(you.recoverAt, impactTick + STUMBLE_TICKS);
    assert.equal(you.dragDirection, lane.direction);
    assert.equal(folder.pickupAt, impactTick + FOLDER_FLIGHT_TICKS);
    assert.equal(folder.flight?.landing.z, 0);
    assert.equal(Math.sign(folder.flight!.landing.x - folder.position.x), lane.direction);
    match.cars.length = 0;

    const inputAgainstDrag = { x: -lane.direction, z: 0 };
    for (let tick = 1; tick <= TROLLEY_DRAG_TICKS; tick++) {
      match.step(inputAgainstDrag);
      assert.ok(Math.abs(you.position.x - lane.direction * arena.traffic.speed * tick / HZ) < 1e-9);
    }
    const draggedX = you.position.x;
    assert.equal(you.position.z, lane.z);
    while (match.tick < impactTick + STUMBLE_TICKS - 1) match.step(inputAgainstDrag);
    assert.deepEqual(folder.position, folder.flight!.landing);
    assert.equal(you.position.x, draggedX);
    match.step(inputAgainstDrag);
    assert.equal(you.recoverAt, 0);
    assert.equal(you.dragDirection, undefined);
    assert.ok((draggedX - you.position.x) * lane.direction > 0);
  }
});

test('Trolley impacts keep the runner and the folder inside the lane-end boundary', () => {
  const arena = CLOSING_BELL_TROLLEY;
  const match = fixture(arena);
  match.nextCar.fill(Infinity);
  const you = match.players[0];
  const lane = arena.lanes[1];
  const edge = arena.width / 2 - PLAYER_RADIUS;
  const x = edge - 0.06;
  Object.assign(you.position, { x, z: lane.z });
  you.carrying = true;
  match.cars.push({ ...lane, id: 0, lane: 1, x, previous: x });
  match.step(STILL);
  const [folder] = match.chaos!.loose;
  while (match.tick < folder.pickupAt) {
    match.step(STILL);
    assert.ok(walkable(arena, you.position.x, you.position.z));
  }
  assert.equal(you.position.x, edge);
  assert.deepEqual(folder.position, { x: edge, z: 0 });
  assert.ok(walkable(arena, folder.position.x, folder.position.z));
});

test('A trolley can clip a folder without stopping its carrier and the gold stays valuable after landing', () => {
  const arena = CLOSING_BELL_TROLLEY;
  const match = fixture(arena);
  match.nextCar.fill(Infinity);
  match.supplies.fill(Infinity);
  const [you, rival] = match.players;
  const report = match.chaos!.alpha;
  const lane = arena.lanes[1];
  Object.assign(you.position, { x: 0, z: lane.z + 1.22 });
  you.carrying = true;
  you.folderPoints = 2;
  report.phase = 'carried';
  match.cars.push({ ...lane, id: 0, lane: 1, x: 0, previous: 0 });
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'hit', seat: 0, lostCargo: true, cargoOnly: true }]);
  assert.equal(you.carrying, false);
  assert.equal(you.recoverAt, 0);
  assert.equal(you.dragDirection, undefined);
  assert.equal(report.phase, 'loose');
  const [gold] = match.chaos!.loose;
  match.step({ x: 1, z: 0 });
  assert.ok(you.position.x > 0.06);
  assert.equal(you.recoverAt, 0);
  while (match.tick < gold.pickupAt - 2) match.step(STILL);
  rival.recoverAt = 0;
  Object.assign(rival.position, gold.flight!.landing);
  match.step(STILL);
  assert.equal(rival.carrying, false);
  assert.equal(report.phase, 'loose');
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'pickup', seat: 1, points: 2, fromFloor: true }]);
  assert.equal(report.phase, 'carried');
  Object.assign(rival.position, match.homeFor(1));
  match.step(STILL);
  assert.equal(rival.score, 2);
  assert.equal(report.phase, 'filed');
});

test('A fumbler waits for the rival pickup window to end before reclaiming the folder', () => {
  const arena = CLOSING_BELL_TROLLEY;
  const match = fixture(arena);
  match.nextCar.fill(Infinity);
  const you = match.players[0];
  const lane = arena.lanes[1];
  Object.assign(you.position, { x: 0, z: lane.z + 1.22 });
  you.carrying = true;
  match.cars.push({ ...lane, id: 0, lane: 1, x: 0, previous: 0 });
  match.step(STILL);
  const [folder] = match.chaos!.loose;
  assert.equal(folder.flight?.droppedBy, you.seat);
  const reclaimAt = folder.pickupAt + FOLDER_RIVAL_PRIORITY_TICKS;
  Object.assign(you.position, folder.flight!.landing);
  while (match.tick < reclaimAt - 1) {
    match.step(STILL);
    assert.equal(you.carrying, false);
  }
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'pickup', seat: 0, fromFloor: true }]);
  assert.equal(you.carrying, true);
  assert.equal(match.chaos!.loose.length, 0);
});

test('The final printer makes one two-point report and a fumble preserves its value', () => {
  const match = fixture(CLOSING_BELL_CHAOS);
  match.nextCar.fill(Infinity);
  const report = match.chaos!.alpha;
  const you = match.players[0];
  match.tick = report.announceAt - 1;
  match.step(STILL);
  assert.equal(match.secondsLeft, 15);
  assert.equal(report.phase, 'printing');
  assert.deepEqual(match.events, [{ type: 'alpha-printing' }]);
  Object.assign(you.position, CLOSING_BELL_CHAOS.supplies[report.printer]);
  match.tick = report.readyAt - 2;
  match.step(STILL);
  assert.equal(you.carrying, false);
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'alpha-ready' }, { type: 'pickup', seat: 0, points: 2 }]);
  assert.equal(report.phase, 'carried');
  const lane = CLOSING_BELL_CHAOS.lanes[1];
  Object.assign(you.position, { x: 0, z: lane.z });
  match.cars.push({ ...lane, id: 0, lane: 1, x: 0, previous: 0 });
  match.step(STILL);
  assert.equal(report.phase, 'loose');
  const [gold] = match.chaos!.loose;
  assert.equal(gold.points, 2);
  match.cars.length = 0;
  while (match.tick < gold.droppedAt + DROP_SLIDE_TICKS) match.step(STILL);
  const rival = match.players[2];
  rival.recoverAt = 0;
  Object.assign(rival.position, gold.position);
  match.step(STILL);
  assert.equal(rival.folderPoints, 2);
  assert.equal(report.phase, 'carried');
  Object.assign(rival.position, match.homeFor(2));
  match.step(STILL);
  assert.equal(report.phase, 'filed');
  assert.equal(rival.score, 2);
  assert.deepEqual(match.events, [{ type: 'deposit', seat: 2, points: 2 }]);
  Object.assign(rival.position, CLOSING_BELL_CHAOS.supplies[report.printer]);
  match.supplies[report.printer] = match.tick;
  match.step(STILL);
  assert.equal(rival.carrying, true);
  assert.equal(rival.folderPoints, 1);
});

test('A carrier can wait at either edge of the crossing strip as chairs pass', () => {
  const diagonal = Math.atan2(FOLDER.width / 2, FOLDER.reach + FOLDER.depth / 2);
  for (const arena of [CLOSING_BELL_CROSSING, CLOSING_BELL_TROLLEY]) {
    for (const side of [-1, 1]) {
      const match = fixture(arena);
      match.nextCar.fill(Infinity);
      const runner = match.players[0];
      Object.assign(runner.position, { x: 0, z: side * 0.36 });
      runner.heading = side > 0 ? diagonal : Math.PI - diagonal;
      runner.carrying = true;
      match.cars = arena.lanes.map((lane, i) => ({ ...lane, id: i, lane: i, x: -lane.direction * 2, previous: -lane.direction * 2 }));
      for (let tick = 0; tick < 30; tick++) {
        match.step(STILL);
        assert.equal(runner.recoverAt, 0);
        assert.equal(runner.carrying, true);
      }
    }
  }
});

test('Closing Bell prints on independent schedules and credits only the owner’s inbox', () => {
  const match = fixture(CLOSING_BELL);
  match.nextCar.fill(Infinity);
  const initialPrints = [...match.supplies];
  assert.equal(new Set(initialPrints).size, 4);
  assert.ok(initialPrints.every(tick => tick >= READY_TICKS + 2 * HZ && tick <= READY_TICKS + 4 * HZ));

  const you = match.players[0];
  Object.assign(you.position, CLOSING_BELL.supplies[0]);
  while (match.tick < initialPrints[0] - 1) match.step(STILL);
  assert.equal(you.carrying, false);
  match.step(STILL);
  assert.equal(you.carrying, true);
  assert.deepEqual(match.events, [{ type: 'pickup', seat: 0 }]);
  assert.ok(match.supplies[0] - match.tick >= 2 * HZ && match.supplies[0] - match.tick <= 4 * HZ);
  Object.assign(you.position, CLOSING_BELL.homes[1]);
  match.step(STILL);
  assert.equal(you.carrying, true);
  assert.equal(you.score, 0);
  Object.assign(you.position, CLOSING_BELL.homes[0]);
  match.step(STILL);
  assert.deepEqual(match.events, [{ type: 'deposit', seat: 0 }]);
  assert.equal(you.carrying, false);
  assert.equal(you.score, 1);
});

test('Closing Bell detects a folder-only chair hit and preserves a nearby clear pass', () => {
  const lane = CLOSING_BELL.lanes[0];
  for (const [carrying, offset, hit] of [[false, 1.25, false], [true, 1.25, true], [true, 1.41, false]] as const) {
    const match = fixture(CLOSING_BELL);
    const player = match.players[0];
    Object.assign(player.position, { x: 0, z: lane.z + offset });
    player.heading = Math.PI;
    player.carrying = carrying;
    player.score = 3;
    match.cars.push({ id: 0, lane: 0, direction: lane.direction, x: -0.145, previous: -0.145, z: lane.z });
    match.step(STILL);
    if (!hit) {
      assert.equal(player.recoverAt, 0);
      assert.equal(player.carrying, carrying);
      continue;
    }
    assert.deepEqual(match.events, [{ type: 'hit', seat: 0, lostCargo: true }]);
    assert.equal(player.score, 3);
    assert.equal(player.carrying, false);
    assert.equal(player.recoverAt, match.tick + RECOVERY_TICKS);
    for (let i = 1; i < RECOVERY_TICKS; i++) match.step(STILL);
    assert.notEqual(player.recoverAt, 0);
    match.step(STILL);
    assert.equal(player.recoverAt, 0);
    assert.deepEqual(player.position, CLOSING_BELL.homes[0]);
  }
});

test('Closing Bell runs both chair lanes independently through a repeatable 85-second round', () => {
  const one = new HeistMatch(CLOSING_BELL, 17);
  const two = new HeistMatch(CLOSING_BELL, 17);
  const spawns: number[][] = [[], []];
  const deposits = [0, 0, 0, 0];
  while (one.phase !== 'result') {
    one.step(STILL);
    two.step(STILL);
    assert.deepEqual(one.events, two.events);
    for (const event of one.events) {
      if (event.type === 'car') spawns[event.lane].push(one.tick);
      if (event.type === 'deposit') deposits[event.seat]++;
    }
  }
  assert.equal(one.tick, READY_TICKS + 85 * HZ);
  assert.deepEqual(one.players, two.players);
  assert.notDeepEqual(spawns[0], spawns[1]);
  assert.ok(deposits.slice(1).every(score => score >= 5), 'every bot should file repeatedly');
  for (const lane of spawns) {
    assert.ok(lane.length > 5);
    lane.forEach((tick, i) => {
      const elapsed = tick - (lane[i - 1] ?? READY_TICKS);
      assert.ok(elapsed >= Math.round(2.3 * HZ) && elapsed <= Math.round(5.5 * HZ));
    });
  }
});

test('Mixed traffic warns for the actual next vehicle and varies repeatable lane schedules', () => {
  const arena = CLOSING_BELL_MIXED_TRAFFIC;
  const sequences = new Set<string>();
  const openingLanes = new Set<number>();
  for (const seed of [6, 11, 17, 32, 87, 705]) {
    const match = new HeistMatch(arena, seed);
    const replay = new HeistMatch(arena, seed);
    const lanes: HazardKind[][] = [[], []];
    const notice = [-Infinity, -Infinity];
    const spawnTime = [-Infinity, -Infinity];
    assert.deepEqual(new Set(match.nextHazard), new Set(['chair', 'table']));
    openingLanes.add(match.nextHazard.indexOf('chair'));
    while (match.phase !== 'result') {
      const before = match.nextHazard.slice();
      const scheduled = match.nextCar.slice();
      for (let lane = 0; lane < 2; lane++) {
        if (scheduled[lane] - match.tick === match.trafficWarningTicks(lane)) notice[lane] = match.tick;
      }
      match.step(STILL);
      replay.step(STILL);
      assert.deepEqual(match.events, replay.events);
      for (const event of match.events) {
        if (event.type !== 'car') continue;
        const { lane, hazard } = event;
        assert.ok(hazard);
        assert.equal(hazard, before[lane]);
        assert.equal(match.tick, scheduled[lane]);
        assert.equal(match.tick - notice[lane], Math.round((hazard === 'chair' ? 0.95 : 0.70) * HZ));
        const laneKinds = lanes[lane];
        assert.ok(laneKinds.at(-1) !== hazard || laneKinds.at(-2) !== hazard);
        const previous = laneKinds.at(-1);
        if (previous) {
          const minimum = Math.round((previous === 'chair' ? 1.82 : 2.3) * HZ);
          assert.ok(match.tick - spawnTime[lane] >= minimum);
        }
        const cars = match.cars.filter(car => car.lane === lane);
        assert.equal(cars.length, 1, 'same-lane hazards should clear before the next one enters');
        const [car] = cars;
        assert.equal(car.kind, hazard);
        const motion = hazard === 'chair' ? ROLLING_CHAIR : arena.traffic;
        assert.ok(Math.abs(car.previous) - motion.halfLength >= arena.width / 2 - 1e-9);
        assert.ok(Math.abs((car.x - car.previous) * car.direction - motion.speed / HZ) < 1e-9);
        laneKinds.push(hazard);
        spawnTime[lane] = match.tick;
      }
    }
    assert.deepEqual(match.players, replay.players);
    assert.ok(match.players.slice(1).every(player => player.score > 5));
    for (const lane of lanes) assert.deepEqual(new Set(lane), new Set(['chair', 'table']));
    sequences.add(lanes.map(lane => lane.join(',')).join('/'));
  }
  assert.equal(sequences.size, 6);
  assert.equal(openingLanes.size, 2);
});

test('The same crossing can clear a short chair and hit a long table', () => {
  const arena = CLOSING_BELL_MIXED_TRAFFIC;
  const lane = arena.lanes[1];
  for (const kind of ['chair', 'table'] as const) {
    const match = fixture(arena);
    match.nextCar.fill(Infinity);
    match.supplies.fill(Infinity);
    const you = match.players[0];
    Object.assign(you.position, { x: -1.49, z: lane.z });
    match.cars.push({ ...lane, kind, id: 0, lane: 1, x: 0, previous: 0 });
    match.step({ x: 0, z: 1 });
    const hit = match.events.find(event => event.type === 'hit');
    if (kind === 'table') assert.deepEqual(hit, { type: 'hit', seat: 0, lostCargo: false, hazard: 'table' });
    else assert.equal(hit, undefined);
  }
});

test('A chair can clip a folder and a body hit slides less than a table hit', () => {
  const arena = CLOSING_BELL_MIXED_TRAFFIC;
  const lane = arena.lanes[1];
  const slides: number[] = [];
  for (const [kind, offset] of [['chair', 0], ['table', 0], ['chair', -1.02]] as const) {
    const match = fixture(arena);
    match.nextCar.fill(Infinity);
    match.supplies.fill(Infinity);
    const you = match.players[0];
    Object.assign(you.position, { x: 0, z: lane.z + offset });
    you.heading = 0;
    you.carrying = true;
    you.score = 3;
    match.cars.push({ ...lane, kind, id: 0, lane: 1, x: 0, previous: 0 });
    match.step(STILL);
    assert.equal(you.score, 3);
    assert.equal(you.carrying, false);
    const [folder] = match.chaos!.loose;
    assert.equal(folder.flight?.landing.z, 0);
    assert.equal(folder.pickupAt, match.tick + FOLDER_FLIGHT_TICKS);
    if (offset) {
      assert.deepEqual(match.events, [{ type: 'hit', seat: 0, lostCargo: true, hazard: 'chair', cargoOnly: true }]);
      assert.equal(you.recoverAt, 0);
      continue;
    }
    assert.deepEqual(match.events, [{ type: 'hit', seat: 0, lostCargo: true, hazard: kind }]);
    assert.equal(you.recoverAt, match.tick + STUMBLE_TICKS);
    const speed = kind === 'chair' ? ROLLING_CHAIR.speed : arena.traffic.speed;
    const ticks = trafficDragTicks(you);
    match.cars.length = 0;
    for (let tick = 0; tick <= ticks; tick++) match.step(STILL);
    assert.ok(Math.abs(you.position.x - lane.direction * speed * ticks / HZ) < 1e-9);
    slides.push(Math.abs(you.position.x));
    while (you.recoverAt) match.step(STILL);
    assert.equal(you.hitBy, undefined);
  }
  assert.ok(slides[0] < slides[1]);
});
