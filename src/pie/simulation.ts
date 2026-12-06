export const HZ = 60;
export const STEP = 1 / HZ;
export const READY_TICKS = 3 * HZ;
export const ROUND_TICKS = 60 * HZ;
export const PIE_REFILL_TICKS = 180; // 3 seconds to bake/respawn
export const HIT_STUN_TICKS = 45; // 0.75s stun/wobble on hit
export const HIT_GRACE_TICKS = 60; // 1.0s invulnerability grace
export const PLAYER_RADIUS = 0.62;
export const HALF_WIDTH = 9.2;
export const HALF_DEPTH = 5.5;
export const RAIL_HALF_WIDTH = 1.35; // Center conveyor channel width
export const FLOOR_Y = 0.044;
export const COVER_HEIGHT = 1.35;
export const CRATE_WIDTH = 0.95;
export const CRATE_DEPTH = 1.6;
export const CRATE_HEIGHT = 1.35;

export const SHOT_RADIUS = 0.26;
export const SHOT_HALF_HEIGHT = 0.12;
export const SHOT_SPEED = 18.0;
export const SHOT_STEP = SHOT_SPEED * STEP;
export const LAUNCH_Y = 0.85;
export const LAUNCH_UP = 3.8;
export const GRAVITY = 9.8;
export const PLAYER_HIT_HEIGHT = 1.70;
export const LAND_Y = FLOOR_Y + SHOT_HALF_HEIGHT;

export const AIR_TICKS = (LAUNCH_UP + Math.sqrt(LAUNCH_UP ** 2 + 2 * GRAVITY * (LAUNCH_Y - LAND_Y))) /
  (GRAVITY * STEP);
export const MOVE_SPEED = 6.8;
export const PICKUP_RADIUS = 1.35;
export const CONVEYOR_SPEED = 2.4; // Units per second

export type Vec = { x: number; z: number };
export type Team = 0 | 1;
export type Phase = 'lobby' | 'ready' | 'play' | 'results';
export type BotMode = 'seek-pie' | 'line-up' | 'hunt' | 'dodge' | 'recover';
export type PieInput = { move: Vec; aim?: Vec; toss: boolean };
export const ZERO: Vec = { x: 0, z: 0 };

export const TEAMS = [
  { name: 'Cream', color: '#ffbe76', ink: '#ffcb91' },
  { name: 'Berry', color: '#cd9bff', ink: '#dfbdff' },
] as const;

// 4 Pie Plates on Far-Left Wall (Team 0), 4 Pie Plates on Far-Right Wall (Team 1)
export const OVEN_SPOTS: readonly Vec[] = [
  // Team 0 (Cream / Left Outer Counter at x = -8.1)
  { x: -8.1, z: -3.45 },
  { x: -8.1, z: -1.15 },
  { x: -8.1, z: 1.15 },
  { x: -8.1, z: 3.45 },
  // Team 1 (Berry / Right Outer Counter at x = +8.1)
  { x: 8.1, z: -3.45 },
  { x: 8.1, z: -1.15 },
  { x: 8.1, z: 1.15 },
  { x: 8.1, z: 3.45 },
];

export type ConveyorCrate = {
  id: number;
  lane: number; // 0 = Left (-X, scrolls downward), 1 = Right (+X, scrolls upward)
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  foodType: number; // 0: Croissants, 1: Baguettes, 2: Cupcakes, 3: Sourdough
};

// Export COVERS for backwards-compatibility with test suite imports
export const COVERS = [
  { x: -0.68, z: -2.5, radius: 0.8 },
  { x: 0.68, z: 2.5, radius: 0.8 },
] as const;

export const SPAWNS: readonly Vec[] = [
  { x: -5.5, z: 1.5 },   // P0: Human (Cream)
  { x: -5.5, z: -1.5 },  // P1: Bot (Cream)
  { x: 5.5, z: 1.5 },    // P2: Bot (Berry)
  { x: 5.5, z: -1.5 },   // P3: Bot (Berry)
];

export type Player = {
  id: number;
  team: Team;
  pos: Vec;
  prev: Vec;
  velocity: Vec;
  facing: Vec;
  loaded: boolean;
  hits: number;
  tossAt: number;
  stunnedUntil: number;
  safeUntil: number;
  hitAt: number;
  throwAt: number;
};

export type Shot = {
  id: number;
  by: number;
  team: Team;
  pos: Vec;
  direction: Vec;
  age: number;
};

export type Oven = {
  pos: Vec;
  team: Team;
  refillAt: number;
};

type Bot = {
  mode: BotMode;
  thinkAt: number;
  move: Vec;
  aim: Vec;
  toss: boolean;
  shift: number;
  turn: number;
  target: number | null;
  aimReadyAt: number;
};

export type PieEvent =
  | { type: 'go' | 'finish' }
  | { type: 'pickup' | 'toss'; player: number }
  | { type: 'splat'; by: number; player: number; pos: Vec; y: number; team: Team }
  | { type: 'miss'; pos: Vec; y: number; team: Team }
  | { type: 'crate-hit'; pos: Vec; y: number; crateId: number };

const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, z: a.z + b.z });
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, z: a.z - b.z });
const scale = (v: Vec, s: number): Vec => ({ x: v.x * s, z: v.z * s });
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.z * b.z;
const length = (v: Vec): number => Math.hypot(v.x, v.z);
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const side = (v: Vec): Vec => ({ x: -v.z, z: v.x });

function unit(v: Vec): Vec {
  const d = length(v);
  return d > 1e-8 ? scale(v, 1 / d) : { x: 1, z: 0 };
}

export function shotHeight(t: number): number {
  const seconds = t * STEP;
  return Math.max(FLOOR_Y + SHOT_HALF_HEIGHT, LAUNCH_Y + LAUNCH_UP * seconds - 0.5 * GRAVITY * seconds * seconds);
}

export function guideHeight(distance: number): number {
  return shotHeight(distance / SHOT_STEP);
}

type Span = { enter: number; leave: number };

function circleSpan(start: Vec, delta: Vec, radius: number): Span | undefined {
  const offset = dot(start, start) - radius * radius;
  const a = dot(delta, delta);
  if (a === 0) return offset <= 0 ? { enter: 0, leave: 1 } : undefined;
  const b = dot(start, delta);
  const determinant = b * b - a * offset;
  if (determinant < 0) return;
  const root = Math.sqrt(determinant);
  const enter = Math.max(0, (-b - root) / a);
  const leave = Math.min(1, (-b + root) / a);
  if (enter <= leave) return { enter, leave };
}

function boxSpan(from: Vec, delta: Vec, center: Vec, halfW: number, halfD: number): Span | undefined {
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(delta.x) > 1e-8) {
    const tx1 = (center.x - halfW - from.x) / delta.x;
    const tx2 = (center.x + halfW - from.x) / delta.x;
    tMin = Math.max(tMin, Math.min(tx1, tx2));
    tMax = Math.min(tMax, Math.max(tx1, tx2));
  } else if (Math.abs(from.x - center.x) > halfW) {
    return undefined;
  }

  if (Math.abs(delta.z) > 1e-8) {
    const tz1 = (center.z - halfD - from.z) / delta.z;
    const tz2 = (center.z + halfD - from.z) / delta.z;
    tMin = Math.max(tMin, Math.min(tz1, tz2));
    tMax = Math.min(tMax, Math.max(tz1, tz2));
  } else if (Math.abs(from.z - center.z) > halfD) {
    return undefined;
  }

  return tMin <= tMax ? { enter: Math.max(0, tMin), leave: Math.min(1, tMax) } : undefined;
}

function limitToCourt(pos: Vec, team: Team): Vec {
  const inside = RAIL_HALF_WIDTH + PLAYER_RADIUS;
  const outside = HALF_WIDTH - PLAYER_RADIUS;
  return {
    x: team === 0 ? clamp(pos.x, -outside, -inside) : clamp(pos.x, inside, outside),
    z: clamp(pos.z, -HALF_DEPTH + PLAYER_RADIUS, HALF_DEPTH - PLAYER_RADIUS),
  };
}

function makePlayer(id: number, pos: Vec): Player {
  const team = (id < 2 ? 0 : 1) as Team;
  return {
    id, team, pos, prev: pos, velocity: ZERO, facing: { x: team === 0 ? 1 : -1, z: 0 },
    loaded: false, hits: 0, tossAt: 0, stunnedUntil: 0, safeUntil: 0, hitAt: -HZ, throwAt: -HZ,
  };
}

export class PieMatch {
  phase: Phase = 'lobby';
  tick = 0;
  scores: [number, number] = [0, 0];
  players: Player[] = [];
  ovens: Oven[] = [];
  shots: Shot[] = [];
  crates: ConveyorCrate[] = [];
  events: PieEvent[] = [];
  winner: Team | null = null;
  seed = 0;
  conveyorOffset = 0; // For animated belt texture scrolling

  private bots: Bot[] = [];
  private rng = 1;
  private nextShot = 0;

  constructor(seed: number) {
    this.reset(seed);
  }

  start(seed = this.seed): void {
    this.reset(seed);
    this.phase = 'ready';
  }

  restart(seed = this.seed): void {
    this.start(seed);
  }

  get remaining(): number {
    return clamp(READY_TICKS + ROUND_TICKS - this.tick, 0, ROUND_TICKS);
  }

  get readyIn(): number {
    return Math.max(0, READY_TICKS - this.tick);
  }

  canToss(player: Player): boolean {
    return this.phase === 'play' && player.loaded && this.tick >= Math.max(player.tossAt, player.stunnedUntil);
  }

  botMode(id: number): BotMode | undefined {
    return id === 0 ? undefined : this.bots[id]?.mode;
  }

  aimFor(player: Player): Vec {
    let bestDot = 0.945;
    let aim = player.facing;
    for (const rival of this.players) {
      if (rival.team === player.team || rival.safeUntil > this.tick) continue;
      const difference = sub(rival.pos, player.pos);
      const distance = length(difference);
      if (distance === 0 || distance > 14.0 || !this.clearShot(player.pos, rival.pos)) continue;
      const direction = scale(difference, 1 / distance);
      const alignment = dot(direction, player.facing);
      if (alignment <= bestDot) continue;
      const predicted = add(rival.pos, scale(rival.velocity, distance / SHOT_SPEED * 0.5));
      const lead = unit(sub(predicted, player.pos));
      if (dot(lead, player.facing) < 0.9 || !this.clearShot(player.pos, predicted)) continue;
      bestDot = alignment;
      aim = lead;
    }
    return aim;
  }

  guideDistance(from: Vec, direction: Vec): number {
    const reach = SHOT_STEP * AIR_TICKS;
    return reach * clamp(this.flightObstacle(from, scale(direction, reach), 0, AIR_TICKS).time, 0, 1);
  }

  private clearShot(from: Vec, to: Vec): boolean {
    const offset = sub(to, from);
    const gap = length(offset);
    return gap > 0 && this.guideDistance(from, scale(offset, 1 / gap)) >= gap - PLAYER_RADIUS * 0.6;
  }

  flightObstacle(from: Vec, delta: Vec, age: number, ticks: number): { time: number; hitCrate?: ConveyorCrate } {
    const wallX = delta.x ? ((delta.x > 0 ? HALF_WIDTH : -HALF_WIDTH) - from.x) / delta.x : Infinity;
    const wallZ = delta.z ? ((delta.z > 0 ? HALF_DEPTH : -HALF_DEPTH) - from.z) / delta.z : Infinity;
    let contact = Math.min(wallX > 0 ? wallX : Infinity, wallZ > 0 ? wallZ : Infinity);
    let hitCrate: ConveyorCrate | undefined;

    // Check collision against all 4 moving conveyor crates
    for (const crate of this.crates) {
      const span = boxSpan(from, delta, { x: crate.x, z: crate.z }, crate.w / 2 + SHOT_RADIUS, crate.d / 2 + SHOT_RADIUS);
      if (span && span.enter >= 0 && span.enter <= 1) {
        const impactY = shotHeight(age + span.enter * ticks);
        if (impactY <= crate.h + SHOT_HALF_HEIGHT) {
          if (span.enter < contact) {
            contact = span.enter;
            hitCrate = crate;
          }
        }
      }
    }
    return { time: contact, hitCrate };
  }

  step(input: PieInput): void {
    this.events.length = 0;
    if (this.phase === 'lobby' || this.phase === 'results') return;
    this.tick++;

    // Advance center conveyor belts and moving food crates
    this.advanceConveyors();

    if (this.tick < READY_TICKS) return;
    if (this.phase === 'ready') {
      this.phase = 'play';
      this.events.push({ type: 'go' });
    }
    if (this.remaining === 0) {
      this.phase = 'results';
      this.winner = this.scores[0] === this.scores[1] ? null : this.scores[0] > this.scores[1] ? 0 : 1;
      this.shots = [];
      this.events.push({ type: 'finish' });
      return;
    }

    for (const bot of this.players.slice(1)) this.planBot(bot);
    this.movePlayers(input.move, input.aim);
    this.collectPies();
    for (const player of this.players) {
      const bot = this.bots[player.id];
      if (this.canToss(player) && (player.id === 0 ? input.toss : bot.toss)) {
        this.toss(player, player.id === 0 ? this.aimFor(player) : bot.aim);
      }
    }
    this.advanceShots();
  }

  private advanceConveyors(): void {
    const shift = CONVEYOR_SPEED * STEP;
    this.conveyorOffset = (this.conveyorOffset + shift) % 2.0;

    for (const crate of this.crates) {
      if (crate.lane === 0) {
        // Left belt scrolls down (-Z)
        crate.z -= shift;
        if (crate.z < -HALF_DEPTH - 0.9) {
          crate.z += (HALF_DEPTH * 2 + 1.8);
          crate.foodType = (crate.foodType + 1) % 4;
        }
      } else {
        // Right belt scrolls up (+Z)
        crate.z += shift;
        if (crate.z > HALF_DEPTH + 0.9) {
          crate.z -= (HALF_DEPTH * 2 + 1.8);
          crate.foodType = (crate.foodType + 1) % 4;
        }
      }
    }
  }

  private reset(seed: number): void {
    this.seed = seed >>> 0;
    this.rng = this.seed || 0xa8413c9e;
    this.tick = 0;
    this.scores = [0, 0];
    this.winner = null;
    this.nextShot = 0;
    this.events = [];
    this.shots = [];
    this.players = SPAWNS.map((spot, id) => makePlayer(id, spot));

    // 4 Wall-mounted Pie Plates per Team
    this.ovens = OVEN_SPOTS.map((pos, idx) => ({
      pos,
      team: (idx < 4 ? 0 : 1) as Team,
      refillAt: READY_TICKS,
    }));

    // 4 Moving Conveyor Crates in the center
    this.crates = [
      // Left lane (x = -0.68, moves down)
      { id: 0, lane: 0, x: -0.68, z: -2.6, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 0 },
      { id: 1, lane: 0, x: -0.68, z: 2.6, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 1 },
      // Right lane (x = +0.68, moves up)
      { id: 2, lane: 1, x: 0.68, z: -2.6, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 2 },
      { id: 3, lane: 1, x: 0.68, z: 2.6, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 3 },
    ];

    this.bots = SPAWNS.map((_, id) => ({
      mode: 'seek-pie',
      thinkAt: READY_TICKS,
      move: ZERO,
      aim: ZERO,
      toss: false,
      turn: 0,
      target: null,
      aimReadyAt: 0,
      shift: ((this.random() < 0.5 ? -1 : 1) * (0.7 + id * 0.09)),
    }));
  }

  private random(): number {
    this.rng ^= this.rng << 13;
    this.rng ^= this.rng >>> 17;
    this.rng ^= this.rng << 5;
    return (this.rng >>> 0) / 0x100000000;
  }

  private movePlayers(human: Vec, aim?: Vec): void {
    for (const player of this.players) {
      player.prev = player.pos;
      const bot = this.bots[player.id];
      const direction = player.id === 0 ? human : bot.move;
      const magnitude = Math.min(1, length(direction));
      const movement = unit(direction);
      const stunned = this.tick < player.stunnedUntil;
      const target = stunned ? ZERO : scale(movement, MOVE_SPEED * magnitude * (player.id === 0 ? 1.04 : 0.94));
      const traction = stunned ? 0.13 : magnitude ? 0.28 : 0.42;
      player.velocity = add(scale(player.velocity, 1 - traction), scale(target, traction));
      player.pos = limitToCourt(add(player.pos, scale(player.velocity, STEP)), player.team);

      const aimVector = player.id === 0 && aim && length(aim) > 0.1 ? unit(aim) : undefined;
      if (stunned) { /* stunned players keep their last facing */ }
      else if (player.id !== 0 && bot.mode === 'hunt') player.facing = bot.aim;
      else if (aimVector) player.facing = aimVector;
      else if (magnitude > 0.1) player.facing = movement;
    }

    // Player-to-player collision avoidance
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.players.length; i++) {
        const a = this.players[i];
        for (const b of this.players.slice(i + 1)) {
          if (a.team !== b.team) continue; // Different courts
          const offset = sub(b.pos, a.pos);
          const gap = length(offset);
          if (gap >= 2 * PLAYER_RADIUS) continue;
          const normal = gap > 1e-8 ? scale(offset, 1 / gap) : { x: 1, z: 0 };
          const displacement = scale(normal, PLAYER_RADIUS - gap / 2);
          a.pos = limitToCourt(sub(a.pos, displacement), a.team);
          b.pos = limitToCourt(add(b.pos, displacement), b.team);
        }
      }
    }
    for (const player of this.players) player.velocity = scale(sub(player.pos, player.prev), HZ);
  }

  private collectPies(): void {
    for (const oven of this.ovens) {
      if (this.tick < oven.refillAt) continue;
      let nearest: Player | undefined;
      let gap = PICKUP_RADIUS;
      for (const player of this.players) {
        if (player.team !== oven.team) continue; // Only pick up from your team's side counter!
        if (player.loaded || this.tick < player.stunnedUntil) continue;
        const distance = dist(player.pos, oven.pos);
        if (distance > gap || (nearest && distance === gap)) continue;
        gap = distance;
        nearest = player;
      }
      if (!nearest) continue;
      nearest.loaded = true;
      this.bots[nearest.id].thinkAt = this.tick + 9;
      oven.refillAt = this.tick + PIE_REFILL_TICKS;
      this.events.push({ type: 'pickup', player: nearest.id });
    }
  }

  private toss(player: Player, direction: Vec): void {
    player.loaded = false;
    player.facing = direction;
    player.tossAt = this.tick + 20;
    player.throwAt = this.tick;
    this.bots[player.id].mode = 'seek-pie';
    this.bots[player.id].toss = false;
    this.bots[player.id].target = null;
    this.bots[player.id].thinkAt = this.tick + 8;
    this.shots.push({ id: this.nextShot++, by: player.id, team: player.team, pos: player.pos, direction, age: 0 });
    this.events.push({ type: 'toss', player: player.id });
  }

  private advanceShots(): void {
    const continuing: Shot[] = [];
    for (const shot of this.shots) {
      const ticks = Math.min(1, AIR_TICKS - shot.age);
      const delta = scale(shot.direction, SHOT_STEP * ticks);
      const obstacle = this.flightObstacle(shot.pos, delta, shot.age, ticks);
      let firstHit = obstacle.time;
      let target: Player | undefined;

      for (const player of this.players) {
        if (player.team === shot.team || this.tick < player.safeUntil) continue;
        const start = shot.age === 0 ? player.pos : player.prev;
        const relativeMove = sub(delta, scale(sub(player.pos, start), ticks));
        const span = circleSpan(sub(shot.pos, start), relativeMove, PLAYER_RADIUS + SHOT_RADIUS);
        if (!span) continue;
        const collision = span.enter;
        const enteredAt = shot.age + collision * ticks;
        if (shotHeight(enteredAt) <= PLAYER_HIT_HEIGHT && collision < firstHit) {
          firstHit = collision;
          target = player;
        }
      }

      const progress = clamp(firstHit, 0, 1);
      shot.pos = add(shot.pos, scale(delta, progress));
      shot.age += ticks * progress;
      const y = shotHeight(shot.age);

      if (target) {
        target.loaded = false;
        target.stunnedUntil = this.tick + HIT_STUN_TICKS;
        target.safeUntil = this.tick + HIT_GRACE_TICKS;
        target.hitAt = this.tick;
        target.velocity = scale(shot.direction, 5.2);
        this.players[shot.by].hits++;
        this.scores[shot.team]++;
        this.events.push({ type: 'splat', player: target.id, by: shot.by, pos: shot.pos, y, team: shot.team });
      } else if (obstacle.hitCrate && firstHit <= 1) {
        // Splat against moving conveyor crate!
        this.events.push({ type: 'crate-hit', pos: shot.pos, y, crateId: obstacle.hitCrate.id });
      } else if (firstHit <= 1 || shot.age >= AIR_TICKS - 1e-8) {
        this.events.push({ type: 'miss', pos: shot.pos, y, team: shot.team });
      } else {
        continuing.push(shot);
      }
    }
    this.shots = continuing;
  }

  private steer(player: Player, goal: Vec): Vec {
    const delta = sub(limitToCourt(goal, player.team), player.pos);
    const direct = unit(delta);
    return scale(direct, clamp(length(delta), 0, 1));
  }

  private dodge(player: Player): Vec | undefined {
    for (const shot of this.shots) {
      if (shot.team === player.team || shot.age < 6 || player.safeUntil > this.tick) continue;
      const offset = sub(player.pos, shot.pos);
      const ahead = dot(offset, shot.direction);
      if (ahead < 0.1 || ahead > 5.0 || Math.abs(dot(offset, side(shot.direction))) > 1.2) continue;
      const obstacle = this.flightObstacle(shot.pos, scale(shot.direction, ahead), shot.age, ahead / SHOT_STEP);
      if (obstacle.time < 1.0) continue;
      const sideways = side(shot.direction);
      const sign = dot(offset, sideways) >= 0 ? 1 : -1;
      const step = scale(sideways, 1.8 * sign);
      const exit = limitToCourt(add(player.pos, step), player.team);
      return dist(exit, player.pos) > 0.65 ? exit : limitToCourt(add(player.pos, scale(step, -1)), player.team);
    }
  }

  private planBot(player: Player): void {
    const bot = this.bots[player.id];
    if (this.tick < player.stunnedUntil) {
      bot.mode = 'recover';
      bot.toss = false;
      bot.target = null;
      return;
    }
    if (this.tick < bot.thinkAt) return;
    bot.thinkAt = this.tick + 7 + Math.floor(this.random() * 6);
    bot.toss = false;

    const escape = this.dodge(player);
    if (escape) {
      bot.mode = 'dodge';
      bot.target = null;
      bot.move = this.steer(player, escape);
      return;
    }

    if (!player.loaded) {
      bot.mode = 'seek-pie';
      const teammate = this.players[player.id ^ 1];
      let best = Infinity;
      let goal = player.pos;

      for (const oven of this.ovens) {
        if (oven.team !== player.team) continue;
        const gap = dist(player.pos, oven.pos);
        const wait = Math.max(0, oven.refillAt - this.tick) * STEP;
        const crowd = !teammate.loaded && dist(teammate.pos, oven.pos) < gap - 0.3 ? 2.5 : 0;
        const score = gap + wait * 4 + crowd;
        if (score >= best) continue;
        best = score;
        goal = oven.pos;
      }
      bot.move = this.steer(player, goal);
      return;
    }

    // Bot is loaded with pie: advance toward center firing line and find clear window
    const rivals = this.players.filter(other => other.team !== player.team)
      .sort((a, b) => dist(player.pos, a.pos) - dist(player.pos, b.pos));
    const rival = rivals.find(other => other.safeUntil <= this.tick && this.clearShot(player.pos, other.pos));

    if (!rival) {
      bot.mode = 'line-up';
      bot.target = null;
      const firingX = player.team === 0 ? -3.5 : 3.5;
      // Strafe to track rival's Z position while waiting for a conveyor gap
      const targetZ = rivals[0] ? rivals[0].pos.z : 0;
      bot.move = this.steer(player, { x: firingX, z: targetZ });
      return;
    }

    bot.mode = 'hunt';
    const offset = sub(rival.pos, player.pos);
    const gap = length(offset);
    const forward = unit(offset);
    const leadTime = Math.min(0.28, gap / SHOT_SPEED * 0.63);
    const lateralMiss = (this.random() - 0.5) * (0.28 + gap * 0.08);
    const target = add(rival.pos, add(scale(rival.velocity, leadTime), scale(side(forward), lateralMiss)));
    bot.aim = unit(sub(target, player.pos));

    if (gap > 13.0 || !this.clearShot(player.pos, target)) {
      bot.target = null;
    } else if (bot.target !== rival.id) {
      bot.target = rival.id;
      bot.aimReadyAt = this.tick + 14 + Math.floor(this.random() * 8);
    } else {
      bot.toss = this.tick >= bot.aimReadyAt && this.random() < 0.88;
    }

    const strafe = scale(side(forward), bot.shift * 1.5);
    const firingX = player.team === 0 ? -3.8 : 3.8;
    const goal = { x: firingX, z: player.pos.z + strafe.z };
    bot.move = this.steer(player, goal);
  }
}
