import { coverLayoutForSeed, mixSeed } from './round-seed.ts';

export const HZ = 60;
export const STEP = 1 / HZ;
export const READY_TICKS = 3 * HZ;
export const ROUND_TICKS = 60 * HZ;
export const PIE_REFILL_TICKS = 180; // 3 seconds to bake/respawn
export const HIT_STUN_TICKS = 84;
export const HIT_GRACE_TICKS = HIT_STUN_TICKS + 36;
export const PLAYER_RADIUS = 0.62;
export const HALF_WIDTH = 8.47;
export const HALF_DEPTH = 7.37;
export const RAIL_HALF_WIDTH = 1.38;
export const FLOOR_Y = 0.044;
export const COVER_HEIGHT = 1.35;
export const CRATE_WIDTH = 1.15;
export const CRATE_DEPTH = 1.42;
export const CRATE_HEIGHT = 0.70;
export const BELT_TOP_Y = 0.34;

export const SHOT_RADIUS = 0.26;
export const SHOT_SPEED = 40;
export const SHOT_STOP_SPEED = 27.9;
export const SHOT_DAMPING = 0.86;
const DRAG_PER_STEP = Math.exp(-SHOT_DAMPING * STEP);
export const SHOT_REACH = (SHOT_SPEED - SHOT_STOP_SPEED) / SHOT_DAMPING;
export const LAUNCH_Y = 1.03;
export const MOVE_SPEED = 6.4;
// Velocity is eased rather than snapped so runners carry weight: ~0.16s to full speed, ~0.09s to stop.
const ACCELERATION = 0.42;
const BRAKING = 0.50;
export const PICKUP_RADIUS = 1.08;
const STEERING_DEADZONE = 0.08;
const BOT_RELEASE_RECOVERY = 25;
const COVER_CHECK_TICKS = 18;
export const CONVEYOR_SPEED = 2.4; // Units per second

export type Vec = { x: number; z: number };
export type Team = 0 | 1;
export type Phase = 'lobby' | 'ready' | 'play' | 'results';
export type BotMode = 'seek-pie' | 'line-up' | 'hunt' | 'dodge' | 'recover';
export type PieAim = { direction: Vec } | { point: Vec };
export type PieInput = { move: Vec; aim?: PieAim; toss: boolean };
export type PieSeatInput = PieInput;
export const ZERO: Vec = { x: 0, z: 0 };

export const TEAMS = [
  { name: 'Cream', color: '#ffbe76', ink: '#ffcb91' },
  { name: 'Berry', color: '#cd9bff', ink: '#dfbdff' },
] as const;

// Inset corner stations leave turning room beside the court boundary.
const leftStations: readonly Vec[] = [
  { x: -7.59, z: -5.28 }, { x: -7.59, z: -2.26 },
  { x: -7.59, z: 2.26 }, { x: -7.59, z: 5.28 },
];
export const OVEN_SPOTS: readonly Vec[] = [...leftStations, ...leftStations.map(p => ({ x: -p.x, z: -p.z }))];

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
  { x: -5.12, z: 1.78 },
  { x: -5.12, z: -1.78 },
  { x: 5.12, z: -1.78 },
  { x: 5.12, z: 1.78 },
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
  speed: number;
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
  aimReadyAt: number;
  coverCheckUntil: number;
  recoverUntil: number;
};

export type PieEvent =
  | { type: 'go' | 'finish' }
  | { type: 'pickup' | 'toss'; player: number }
  | { type: 'splat'; by: number; player: number; pos: Vec; y: number; team: Team }
  | { type: 'miss'; pos: Vec; y: number; team: Team }
  | { type: 'crate-hit'; pos: Vec; y: number; crateId: number; center: Vec };

const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, z: a.z + b.z });
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, z: a.z - b.z });
const scale = (v: Vec, s: number): Vec => ({ x: v.x * s, z: v.z * s });
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.z * b.z;
const length = (v: Vec): number => Math.hypot(v.x, v.z);
const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

function unit(v: Vec): Vec {
  const d = length(v);
  return d > 1e-8 ? scale(v, 1 / d) : { x: 1, z: 0 };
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
  private humanSeats = new Set<number>();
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

  get coverLayout() {
    return coverLayoutForSeed(this.seed);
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
    return this.humanSeats.has(id) ? undefined : this.bots[id]?.mode;
  }

  aimFor(player: Player): Vec { return player.facing; }

  guideDistance(from: Vec, direction: Vec): number {
    return SHOT_REACH * clamp(this.flightObstacle(from, scale(direction, SHOT_REACH)).time, 0, 1);
  }

  private flightObstacle(from: Vec, delta: Vec): { time: number; hitCrate?: ConveyorCrate } {
    const wallX = delta.x ? ((delta.x > 0 ? HALF_WIDTH : -HALF_WIDTH) - from.x) / delta.x : Infinity;
    const wallZ = delta.z ? ((delta.z > 0 ? HALF_DEPTH : -HALF_DEPTH) - from.z) / delta.z : Infinity;
    let time = Math.min(wallX >= 0 ? wallX : Infinity, wallZ >= 0 ? wallZ : Infinity);
    let hitCrate: ConveyorCrate | undefined;
    for (const crate of this.crates) {
      const span = boxSpan(from, delta, crate, crate.w / 2 + SHOT_RADIUS, crate.d / 2 + SHOT_RADIUS);
      if (span && span.enter < time) { time = span.enter; hitCrate = crate; }
    }
    return { time, hitCrate };
  }

  /** Local play: seat 0 is the human, seats 1-3 are bots. */
  step(input: PieInput): void {
    this.humanSeats = new Set([0]);
    this.advance([input, undefined, undefined, undefined]);
  }

  /** Online play: one optional input per seat. A missing seat stays on bot control. */
  stepSeats(inputs: readonly (PieSeatInput | undefined)[]): void {
    this.humanSeats = new Set(inputs.flatMap((input, seat) => input ? [seat] : []));
    this.advance(inputs);
  }

  private advance(inputs: readonly (PieSeatInput | undefined)[]): void {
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

    // Only seats without a human keep planning; a connected player owns their Viber.
    for (const player of this.players) {
      if (!inputs[player.id]) this.planBot(player);
    }

    // Facing before movement, so a cursor held inside the dead zone keeps the old heading.
    const previousFacing = this.players.map(player => player.facing);
    this.movePlayers(inputs);

    for (const player of this.players) {
      const seat = inputs[player.id];
      if (!seat?.aim || this.tick < player.stunnedUntil) continue;
      // Resolve a cursor target from the same position the pie will launch from.
      const aim = seat.aim;
      const offset = 'point' in aim ? sub(aim.point, player.pos) : aim.direction;
      const distance = length(offset);
      const minimum = 'point' in aim ? .16 : 1e-6;
      player.facing = Number.isFinite(distance) && distance >= minimum
        ? scale(offset, 1 / distance)
        : previousFacing[player.id];
    }

    this.collectPies();

    for (const player of this.players) {
      if (!this.canToss(player)) continue;
      const seat = inputs[player.id];
      if (seat) {
        if (seat.toss) this.toss(player, this.aimFor(player));
      } else {
        const bot = this.bots[player.id];
        if (bot.toss) this.toss(player, bot.aim);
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
    this.conveyorOffset = 0;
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
      { id: 0, lane: 0, x: -0.70, z: -4.1, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 0 },
      { id: 1, lane: 0, x: -0.70, z: 2.3, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 1 },
      // Right lane (x = +0.68, moves up)
      { id: 2, lane: 1, x: 0.70, z: -2.3, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 2 },
      { id: 3, lane: 1, x: 0.70, z: 4.1, w: CRATE_WIDTH, d: CRATE_DEPTH, h: CRATE_HEIGHT, foodType: 3 },
    ];
    if (this.coverLayout === 'shifted') {
      const edge = HALF_DEPTH + .9;
      const track = edge * 2;
      const shift = mixSeed(this.seed ^ 0x6ac690c5) / 0x100000000 * track;
      for (const crate of this.crates) {
        const z = crate.z + (crate.lane === 0 ? -shift : shift);
        crate.z = (((z + edge) % track) + track) % track - edge;
      }
      this.conveyorOffset = shift % 2;
    }

    this.humanSeats.clear();
    this.bots = SPAWNS.map((_, id) => ({
      mode: 'seek-pie',
      thinkAt: READY_TICKS,
      move: ZERO,
      aim: ZERO,
      toss: false,
      aimReadyAt: 0,
      coverCheckUntil: 0,
      recoverUntil: 0,
      shift: ((this.random() < 0.5 ? -1 : 1) * (0.7 + id * 0.09)),
    }));
  }

  private random(): number {
    this.rng ^= this.rng << 13;
    this.rng ^= this.rng >>> 17;
    this.rng ^= this.rng << 5;
    return (this.rng >>> 0) / 0x100000000;
  }

  private movePlayers(inputs: readonly (PieSeatInput | undefined)[]): void {
    for (const player of this.players) {
      player.prev = player.pos;
      const seat = inputs[player.id];
      const direction = seat
        ? (length(seat.move) > STEERING_DEADZONE ? seat.move : ZERO)
        : this.bots[player.id].move;
      const magnitude = Math.min(1, length(direction));
      const movement = unit(direction);
      const stunned = this.tick < player.stunnedUntil;
      if (stunned) {
        player.velocity = scale(player.velocity, 0.74);
      } else {
        const target = scale(movement, MOVE_SPEED * magnitude);
        const grip = magnitude > 0.1 ? ACCELERATION : BRAKING;
        player.velocity = add(scale(player.velocity, 1 - grip), scale(target, grip));
      }
      player.pos = limitToCourt(add(player.pos, scale(player.velocity, STEP)), player.team);

      const bot = seat ? undefined : this.bots[player.id];
      if (!stunned && bot?.mode === 'hunt') player.facing = bot.aim;
      else if (!stunned && magnitude > 0.1) player.facing = movement;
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
      if (nearest.id !== 0) {
        const bot = this.bots[nearest.id];
        const wait = nearest.throwAt < 0 ? 0.85 + this.random() * 1.45 : 1.1 + this.random() * 1.8;
        bot.aimReadyAt = this.tick + Math.round(wait * HZ);
        const choice = mixSeed(this.seed ^ Math.imul(nearest.id, 0x9e3779b9) ^ this.tick);
        bot.coverCheckUntil = bot.aimReadyAt + ((choice & 1) === 1 ? COVER_CHECK_TICKS : 0);
        bot.thinkAt = this.tick + 7;
      }
      oven.refillAt = this.tick + PIE_REFILL_TICKS;
      this.events.push({ type: 'pickup', player: nearest.id });
    }
  }

  private toss(player: Player, direction: Vec): void {
    player.loaded = false;
    player.facing = direction;
    player.tossAt = this.tick + 20;
    player.throwAt = this.tick;
    if (player.id !== 0) {
      const bot = this.bots[player.id];
      bot.mode = 'recover';
      bot.move = ZERO;
      bot.toss = false;
      bot.recoverUntil = this.tick + BOT_RELEASE_RECOVERY;
      bot.thinkAt = bot.recoverUntil;
    }
    this.shots.push({ id: this.nextShot++, by: player.id, team: player.team, pos: player.pos, direction, speed: SHOT_SPEED, age: 0 });
    this.events.push({ type: 'toss', player: player.id });
  }

  private advanceShots(): void {
    const continuing: Shot[] = [];
    for (const shot of this.shots) {
      const speed = Math.max(SHOT_STOP_SPEED, shot.speed * DRAG_PER_STEP);
      const delta = scale(shot.direction, (shot.speed - speed) / SHOT_DAMPING);
      const obstacle = this.flightObstacle(shot.pos, delta);
      let firstHit = obstacle.time;
      let target: Player | undefined;

      for (const player of this.players) {
        if (player.team === shot.team || this.tick < player.safeUntil) continue;
        const start = shot.age === 0 ? player.pos : player.prev;
        const relativeMove = sub(delta, sub(player.pos, start));
        const span = circleSpan(sub(shot.pos, start), relativeMove, PLAYER_RADIUS + SHOT_RADIUS);
        if (!span) continue;
        const collision = span.enter;
        if (collision < firstHit) {
          firstHit = collision;
          target = player;
        }
      }

      const progress = clamp(firstHit, 0, 1);
      shot.pos = add(shot.pos, scale(delta, progress));
      shot.age += progress;
      shot.speed = speed;
      const y = LAUNCH_Y;

      if (target) {
        target.loaded = false;
        target.stunnedUntil = this.tick + HIT_STUN_TICKS;
        target.safeUntil = this.tick + HIT_GRACE_TICKS;
        target.hitAt = this.tick;
        target.velocity = scale(shot.direction, 2.2);
        this.players[shot.by].hits++;
        this.scores[shot.team]++;
        this.events.push({ type: 'splat', player: target.id, by: shot.by, pos: shot.pos, y, team: shot.team });
      } else if (obstacle.hitCrate && firstHit <= 1) {
        // Splat against moving conveyor crate!
        this.events.push({ type: 'crate-hit', pos: shot.pos, y, crateId: obstacle.hitCrate.id,
          center: { x: obstacle.hitCrate.x, z: obstacle.hitCrate.z },
        });
      } else if (firstHit <= 1 || speed === SHOT_STOP_SPEED) {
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

  private sidestep(player: Player): Vec | undefined {
    for (const shot of this.shots) {
      if (shot.team === player.team || shot.age < 5 || player.safeUntil > this.tick) continue;
      const offset = sub(player.pos, shot.pos);
      const perpendicular = { x: -shot.direction.z, z: shot.direction.x };
      const ahead = dot(offset, shot.direction);
      const side = dot(offset, perpendicular);
      if (ahead < 0.65 || ahead > 5.2 || Math.abs(side) > PLAYER_RADIUS + SHOT_RADIUS) continue;
      if (this.flightObstacle(shot.pos, scale(shot.direction, ahead)).time < 1) continue;
      const direction = scale(perpendicular, side < 0 ? -1 : 1);
      const goal = add(player.pos, scale(direction, 1.65));
      const clear = limitToCourt(goal, player.team);
      if (dist(clear, player.pos) >= 0.6) return scale(this.steer(player, clear), 0.92);
    }
  }

  private planBot(player: Player): void {
    const bot = this.bots[player.id];
    if (this.tick < player.stunnedUntil || this.tick < bot.recoverUntil) {
      bot.mode = 'recover';
      bot.move = ZERO;
      bot.toss = false;
      return;
    }
    if (this.tick < bot.thinkAt) return;
    bot.thinkAt = this.tick + 7 + Math.floor(this.random() * 5);
    bot.toss = false;

    const sidestep = this.sidestep(player);
    if (sidestep) {
      bot.mode = 'dodge';
      bot.move = sidestep;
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
        const crowd = !teammate.loaded && dist(teammate.pos, oven.pos) < gap - 0.3 ? 2.1 : 0;
        const score = gap + wait * 3.2 + crowd;
        if (score >= best) continue;
        best = score;
        goal = oven.pos;
      }
      bot.move = scale(this.steer(player, goal), 0.80);
      return;
    }

    const rivals = this.players.filter(other => other.team !== player.team)
      .sort((a, b) => dist(player.pos, a.pos) - dist(player.pos, b.pos));
    const rival = rivals.find(other => other.safeUntil <= this.tick) ?? rivals[0];
    const gap = dist(rival.pos, player.pos);
    const lead = Math.min(.17, gap / SHOT_SPEED * .72);
    const aimPoint = limitToCourt(add(rival.pos, scale(rival.velocity, lead)), rival.team);
    const offset = sub(aimPoint, player.pos);
    if (this.tick >= bot.aimReadyAt && length(offset) < SHOT_REACH && rival.safeUntil <= this.tick &&
      (this.tick >= bot.coverCheckUntil || this.flightObstacle(player.pos, offset).time >= 1)) {
      bot.mode = 'hunt';
      bot.move = ZERO;
      bot.aim = unit(offset);
      bot.toss = true;
      return;
    }

    bot.mode = 'line-up';
    const x = player.team === 0 ? -3.15 : 3.15;
    // Start attacks from different lanes so teammates can throw across distinct gaps.
    const side = Math.sign(SPAWNS[player.id].z);
    const z = side * 1.15 + rival.pos.z * .36 + Math.sin(this.tick / 45 + bot.shift * 3) * 2.05;
    bot.move = scale(this.steer(player, { x, z }), 0.84);
  }
}
