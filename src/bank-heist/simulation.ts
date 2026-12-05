import { HZ, PLAYER_RADIUS, STEP } from '../simulation.ts';
import type { Vec } from '../simulation.ts';
import {
  FILE_RADIUS, FOLDER, HOME_RADIUS, PICKUP_RADIUS, clamp, crossesBox,
  distance, makeNavigator, moveOnFloor, ROLLING_CHAIR, trafficMotion, walkable,
} from './arena.ts';
import type { HazardKind, HeistArena, QuickStepTuning } from './arena.ts';

export const READY_TICKS = Math.round(HZ * 1.2);
export const TRAFFIC_WARNING_TICKS = Math.round(HZ * 0.7);
const CHAIR_WARNING_TICKS = Math.round(HZ * 0.95);
export const RECOVERY_TICKS = Math.round(HZ * 1.5);
export const STUMBLE_TICKS = Math.round(HZ * 0.7);
export const DROP_SLIDE_TICKS = Math.round(HZ * 0.36);
export const TROLLEY_DRAG_TICKS = Math.round(HZ * 0.25);
const CHAIR_DRAG_TICKS = Math.round(HZ * 0.10);
export const FOLDER_FLIGHT_TICKS = Math.round(HZ * 0.32);
export const FOLDER_RIVAL_PRIORITY_TICKS = Math.round(HZ * 1.25);
export const SWAP_NOTICE_TICKS = 5 * HZ;
export const BELL_NOTICE_TICKS = Math.round(HZ * 0.75);
const BELL_COOLDOWN_TICKS = 8 * HZ;
const CHAIR_SPACING_TICKS = Math.round(HZ * 0.45);
const BELL_REACH = 1.23;
const PLAYER_SPEED = 4.25;
const BOT_SPEED = 4.1;
const BODY_WIDTH = PLAYER_RADIUS * 2;
const TRAFFIC_BODY_RADIUS = PLAYER_RADIUS * 0.83;
const SHOVE_PROTECTION_TICKS = Math.round(HZ * 0.55);
const STILL: Vec = { x: 0, z: 0 };
const SEATS = [0, 1, 2, 3] as const;
const SWAPPED_DESKS = [1, 3, 0, 2] as const;

export type HeistEvent =
  | { type: 'pickup' | 'deposit'; seat: number; points?: 2; fromFloor?: true }
  | { type: 'hit'; seat: number; lostCargo: boolean; cargoOnly?: true; hazard?: HazardKind }
  | { type: 'steal'; seat: number; from: number }
  | { type: 'car'; lane: number; extra?: true; hazard?: HazardKind }
  | { type: 'bell'; lane: number; seat: number }
  | { type: 'quick-step'; seat: number }
  | { type: 'shoulder-bump'; seat: number; target: number }
  | { type: 'swap-notice' | 'desk-swap' | 'alpha-printing' | 'alpha-ready' }
  | { type: 'finish' };

export type Runner = {
  seat: number;
  position: Vec;
  previous: Vec;
  heading: number;
  previousHeading: number;
  stride: number;
  carrying: boolean;
  folderPoints: 1 | 2;
  recoverAt: number;
  dragDirection?: -1 | 1;
  hitBy?: HazardKind;
  protectedUntil: number;
  quickStep?: { direction: Vec; startedAt: number; burstAt: number; endAt: number; readyAt: number };
  shove?: { direction: Vec; at: number };
  score: number;
};

export type Car = { id: number; lane: number; direction: -1 | 1; x: number; previous: number; z: number; kind?: HazardKind };

export type LooseFolder = {
  id: number;
  position: Vec;
  previous: Vec;
  velocity: Vec;
  angle: number;
  droppedAt: number;
  pickupAt: number;
  flight?: { origin: Vec; landing: Vec; direction: -1 | 1; droppedBy: number };
  points: 1 | 2;
};

export type ChairBell = { lane: number; position: Vec; launchAt: number; readyAt: number };

type OfficeRound = {
  swapAt: number;
  bells: ChairBell[];
  loose: LooseFolder[];
  alpha: {
    printer: number;
    announceAt: number;
    readyAt: number;
    phase: 'hidden' | 'printing' | 'ready' | 'carried' | 'loose' | 'filed';
  };
};

type Route = { goal: Vec; waypoint: Vec; refreshAt: number };

export function isBeingDragged(player: Runner, tick: number): boolean {
  return !!player.dragDirection && tick <= player.recoverAt - STUMBLE_TICKS + trafficDragTicks(player);
}

export function trafficDragTicks(player: Runner): number {
  return player.hitBy === 'chair' ? CHAIR_DRAG_TICKS : TROLLEY_DRAG_TICKS;
}

export function canQuickStep(player: Runner, tick: number): boolean {
  return tick >= player.recoverAt && tick >= player.protectedUntil && tick >= (player.quickStep?.readyAt ?? 0);
}

export function quickStepPhase(player: Runner, tick: number): 'plant' | 'step' | 'ready' | 'recharge' {
  const step = player.quickStep;
  if (step && tick < step.endAt) return tick < step.burstAt ? 'plant' : 'step';
  return canQuickStep(player, tick) ? 'ready' : 'recharge';
}

export function isReclaimBlocked(folder: LooseFolder, seat: number, tick: number): boolean {
  return folder.flight?.droppedBy === seat && tick < folder.pickupAt + FOLDER_RIVAL_PRIORITY_TICKS;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function folderContact(from: Vec, to: Vec, heading: number, previousHeading: number,
  center: Vec, halfLength: number, halfWidth: number): boolean {
  const sine = Math.sin(heading);
  const cosine = Math.cos(heading);
  const width = FOLDER.width / 2;
  const depth = FOLDER.depth / 2;
  // The carried folder has a separate swept footprint in front of the runner.
  return crossesBox(
    { x: from.x + Math.sin(previousHeading) * FOLDER.reach, z: from.z + Math.cos(previousHeading) * FOLDER.reach },
    { x: to.x + sine * FOLDER.reach, z: to.z + cosine * FOLDER.reach }, center,
    halfLength + Math.abs(cosine) * width + Math.abs(sine) * depth,
    halfWidth + Math.abs(sine) * width + Math.abs(cosine) * depth,
  );
}

export type SeatControl = { direction: Vec; ringBell?: boolean; quickStep?: Vec };

export class HeistMatch {
  readonly arena: HeistArena;
  readonly seed: number;
  readonly players: Runner[];
  readonly supplies: number[];
  readonly nextCar: number[];
  readonly nextHazard: HazardKind[] = [];
  readonly endTick: number;
  readonly chaos?: OfficeRound;
  readonly events: HeistEvent[] = [];
  cars: Car[] = [];
  tick = 0;
  private readonly random: () => number;
  private readonly navigate: ReturnType<typeof makeNavigator>;
  private readonly routes: (Route | undefined)[] = [];
  private readonly hazardRoll?: () => number;
  private readonly hazardStreak: number[] = [];
  private carId = 0;
  private folderId = 0;

  constructor(arena: HeistArena, seed: number) {
    this.arena = arena;
    this.seed = seed;
    this.random = seeded(seed);
    this.navigate = makeNavigator(arena);
    this.endTick = READY_TICKS + arena.seconds * HZ;
    this.players = SEATS.map(seat => {
      const home = arena.homes[seat];
      const heading = arena.id === 'closing-bell' ? Math.PI : Math.atan2(-home.x, -home.z);
      return {
        seat, position: { ...home }, previous: { ...home },
        heading, previousHeading: heading, stride: 0, carrying: false,
        folderPoints: 1, recoverAt: 0, protectedUntil: 0, score: 0,
      };
    });
    this.supplies = arena.supplies.map(() => READY_TICKS + (arena.id === 'closing-bell' ? this.interval(2, 4) : 0));
    this.nextCar = arena.id === 'vault' ? [] : arena.lanes.map((_, lane) => {
      const opening = arena.traffic.openingDelaySeconds?.[lane];
      if (opening !== undefined) return READY_TICKS + Math.round(opening * HZ);
      return READY_TICKS + (arena.id === 'closing-bell'
        ? this.interval(2.3, 5.5) : Math.round((1.5 + lane * 0.9) * HZ));
    });
    if (arena.id === 'closing-bell' && arena.mixedTraffic) {
      this.hazardRoll = seeded(Math.imul(seed ^ 0x5b228d17, 0x9e3779b1));
      const firstChair = Math.floor(this.hazardRoll() * arena.lanes.length);
      this.nextHazard = arena.lanes.map((_, lane) => lane === firstChair ? 'chair' : 'table');
      this.hazardStreak = arena.lanes.map(() => 1);
    }
    if (arena.id === 'closing-bell' && arena.chaos) {
      const announceAt = this.endTick - 15 * HZ;
      const printer = Math.floor(seeded(seed ^ 0xa07a4c5b)() * arena.supplies.length);
      this.chaos = {
        swapAt: READY_TICKS + Math.round(arena.seconds * HZ / 2),
        loose: [],
        bells: arena.chaos.bells.map((position, lane) => ({ lane, position, launchAt: Infinity, readyAt: 0 })),
        alpha: { announceAt, readyAt: announceAt + 2 * HZ, printer, phase: 'hidden' },
      };
    }
  }

  get phase(): 'ready' | 'play' | 'result' {
    if (this.tick < READY_TICKS) return 'ready';
    return this.tick >= this.endTick ? 'result' : 'play';
  }

  get secondsLeft(): number {
    return Math.ceil((this.endTick - Math.max(this.tick, READY_TICKS)) / HZ);
  }

  get leaders(): Runner[] {
    const best = Math.max(...this.players.map(player => player.score));
    return this.players.filter(player => player.score === best);
  }

  deskOf(seat: number): number {
    return this.chaos && this.tick >= this.chaos.swapAt ? this.nextDeskOf(seat) : seat;
  }

  nextDeskOf(seat: number): number {
    return SWAPPED_DESKS[seat];
  }

  homeFor(seat: number): Vec {
    return this.arena.homes[this.deskOf(seat)];
  }

  bellNear(position: Vec): ChairBell | undefined {
    return this.chaos?.bells.find(bell => distance(position, bell.position) <= BELL_REACH);
  }

  trafficWarningTicks(lane: number): number {
    return this.nextHazard[lane] === 'chair' ? CHAIR_WARNING_TICKS : TRAFFIC_WARNING_TICKS;
  }

  step(input: Vec, ringBell = false, stepDirection?: Vec): void {
    this.stepSeats([{ direction: input, ringBell, quickStep: stepDirection }]);
  }

  stepSeats(inputs: readonly (SeatControl | undefined)[]): void {
    this.events.length = 0;
    if (this.phase === 'result') return;
    this.tick++;
    if (this.tick <= READY_TICKS) return;
    if (this.chaos) this.advanceOfficeEvents(this.chaos);
    this.advanceTraffic();
    const tuning = this.arena.id === 'closing-bell' ? this.arena.quickStep : undefined;

    for (const player of this.players) {
      if (player.recoverAt) {
        if (this.tick < player.recoverAt) {
          if (player.dragDirection) {
            Object.assign(player.previous, player.position);
            if (this.arena.id !== 'vault' && isBeingDragged(player, this.tick)) {
              const speed = player.hitBy === 'chair' ? ROLLING_CHAIR.speed : this.arena.traffic.speed;
              moveOnFloor(this.arena, player.position, player.dragDirection * speed * STEP, 0);
            }
          }
          continue;
        }
        if (!this.chaos) {
          Object.assign(player.position, this.homeFor(player.seat));
          if (this.arena.id === 'closing-bell') player.heading = Math.PI;
        }
        player.recoverAt = 0;
        if (player.dragDirection) delete player.dragDirection;
        if (player.hitBy) delete player.hitBy;
      }
      Object.assign(player.previous, player.position);
      player.previousHeading = player.heading;
      const control = inputs[player.seat];
      const speed = control ? PLAYER_SPEED : BOT_SPEED;
      const ongoing = tuning && player.quickStep && this.tick < player.quickStep.endAt;
      const direction = ongoing ? STILL : control ? control.direction : this.steerBot(player);
      if (tuning && canQuickStep(player, this.tick)) {
        const aim = control ? control.quickStep : this.botQuickStep(player, direction);
        if (aim) this.startQuickStep(player, aim, tuning);
      }
      const step = player.quickStep;
      if (tuning && step && this.tick < step.endAt) {
        if (this.tick >= step.burstAt) {
          const progress = (this.tick - step.burstAt + 0.5) / tuning.burstTicks;
          const travel = tuning.burstSpeed * STEP * (1 + 0.12 * (1 - 2 * progress));
          moveOnFloor(this.arena, player.position, step.direction.x * travel, step.direction.z * travel);
        }
      } else {
        const length = Math.hypot(direction.x, direction.z);
        if (length > 0.015) {
          const scale = speed * STEP / Math.max(1, length);
          moveOnFloor(this.arena, player.position, direction.x * scale, direction.z * scale);
          player.heading = Math.atan2(direction.x, direction.z);
        }
      }
      if (tuning && player.shove) this.moveShovedPlayer(player, tuning);
      player.stride = Math.min(1, distance(player.previous, player.position) / (speed * STEP));
    }

    if (tuning) this.resolveShoulderBumps(tuning);
    this.separatePlayers();
    this.checkTraffic();
    if (this.chaos?.bells.length) {
      for (const player of this.players) {
        const control = inputs[player.seat];
        if (player.recoverAt) continue;
        if (control ? !control.ringBell : !player.seat) continue;
        const bell = this.bellNear(player.position);
        if (bell && (control ? true : this.bellOpportunity(player, bell))) this.ringChairBell(player.seat, bell);
      }
    }
    this.transferBags();
    if (this.tick === this.endTick) this.events.push({ type: 'finish' });
  }

  private startQuickStep(player: Runner, aim: Vec, tuning: QuickStepTuning): void {
    const length = Math.hypot(aim.x, aim.z);
    if (!Number.isFinite(length) || length < 0.2) return;
    const direction = { x: aim.x / length, z: aim.z / length };
    const burstAt = this.tick + tuning.windupTicks;
    player.quickStep = { direction, startedAt: this.tick, burstAt, endAt: burstAt + tuning.burstTicks,
      readyAt: this.tick + tuning.cooldownTicks };
    player.heading = Math.atan2(direction.x, direction.z);
    this.events.push({ type: 'quick-step', seat: player.seat });
  }

  private moveShovedPlayer(player: Runner, tuning: QuickStepTuning): void {
    const shove = player.shove!;
    const remaining = tuning.shoveTicks - (this.tick - shove.at);
    if (remaining <= 0) return;
    // Ease out over several ticks so the runner can steer during the shove.
    const travel = tuning.shoveDistance * 2 * remaining / (tuning.shoveTicks * (tuning.shoveTicks + 1));
    moveOnFloor(this.arena, player.position, shove.direction.x * travel, shove.direction.z * travel);
  }

  private onCrossing(position: Vec): boolean {
    if (this.arena.id === 'vault') return false;
    const edge = this.arena.traffic.halfWidth + PLAYER_RADIUS;
    return position.z > this.arena.lanes[0].z - edge && position.z < this.arena.lanes[1].z + edge;
  }

  private resolveShoulderBumps(tuning: QuickStepTuning): void {
    const lunging = this.players.filter(player => quickStepPhase(player, this.tick) === 'step' && this.onCrossing(player.position));
    if (!lunging.length) return;
    const contacts: { attacker: Runner; target: Runner; separation: number; normal: Vec }[] = [];
    for (const attacker of lunging) {
      const { direction } = attacker.quickStep!;
      const travel = (attacker.position.x - attacker.previous.x) * direction.x +
        (attacker.position.z - attacker.previous.z) * direction.z;
      if (travel < 0.028) continue;
      for (const target of this.players) {
        if (target === attacker || !this.canBeShoved(target) || !this.onCrossing(target.position)) continue;
        const dx = target.position.x - attacker.position.x;
        const dz = target.position.z - attacker.position.z;
        const separation = Math.hypot(dx, dz);
        if (separation <= 0 || separation >= BODY_WIDTH ||
            dx * direction.x + dz * direction.z < separation * tuning.shoveAlignment) continue;
        contacts.push({ attacker, target, separation, normal: { x: dx / separation, z: dz / separation } });
      }
    }
    // A crowded approach can yield several contacts at once. Resolve the closest and let a true head-on clash push both.
    contacts.sort((a, b) => a.separation - b.separation);
    for (const { attacker, target, normal } of contacts) {
      if (quickStepPhase(attacker, this.tick) !== 'step' || !this.canBeShoved(target)) continue;
      const mutual = contacts.some(contact => contact.attacker === target && contact.target === attacker);
      attacker.quickStep!.endAt = this.tick;
      this.shovePlayer(attacker, target, normal, tuning);
      if (mutual) this.shovePlayer(target, attacker, { x: -normal.x, z: -normal.z }, tuning);
    }
  }

  private canBeShoved(player: Runner): boolean {
    return !player.recoverAt && this.tick >= player.protectedUntil &&
      this.tick >= (player.shove?.at ?? -Infinity) + SHOVE_PROTECTION_TICKS;
  }

  private shovePlayer(attacker: Runner, target: Runner, direction: Vec, tuning: QuickStepTuning): void {
    if (target.quickStep && this.tick < target.quickStep.endAt) target.quickStep.endAt = this.tick;
    target.shove = { direction, at: this.tick };
    this.moveShovedPlayer(target, tuning);
    this.events.push({ type: 'shoulder-bump', seat: attacker.seat, target: target.seat });
  }

  private interval(min: number, max: number): number {
    return Math.round((min + this.random() * (max - min)) * HZ);
  }

  private advanceOfficeEvents(office: OfficeRound): void {
    if (this.tick === office.swapAt - SWAP_NOTICE_TICKS) this.events.push({ type: 'swap-notice' });
    if (this.tick === office.swapAt) {
      this.routes.fill(undefined);
      this.events.push({ type: 'desk-swap' });
    }
    const report = office.alpha;
    if (this.tick === report.announceAt) {
      report.phase = 'printing';
      this.supplies[report.printer] = Infinity;
      this.events.push({ type: 'alpha-printing' });
    } else if (this.tick === report.readyAt) {
      report.phase = 'ready';
      this.supplies[report.printer] = this.tick;
      this.events.push({ type: 'alpha-ready' });
    }
    for (let i = office.loose.length - 1; i >= 0; i--) {
      const folder = office.loose[i];
      const age = this.tick - folder.droppedAt;
      if (folder.points === 1 && age >= 8 * HZ) {
        office.loose.splice(i, 1);
        continue;
      }
      Object.assign(folder.previous, folder.position);
      if (folder.flight) {
        const { origin, landing } = folder.flight;
        const progress = Math.min(1, age / FOLDER_FLIGHT_TICKS);
        folder.position.x = origin.x + (landing.x - origin.x) * progress;
        folder.position.z = origin.z + (landing.z - origin.z) * progress;
        continue;
      }
      const speed = Math.max(0, 1 - age / DROP_SLIDE_TICKS) * STEP;
      if (speed) moveOnFloor(this.arena, folder.position, folder.velocity.x * speed, folder.velocity.z * speed);
    }
  }

  private ringChairBell(seat: number, bell: ChairBell): void {
    const launchAt = this.tick + BELL_NOTICE_TICKS;
    if (this.arena.id === 'vault' || this.tick < bell.readyAt || launchAt >= this.endTick) return;
    bell.launchAt = launchAt;
    bell.readyAt = this.tick + BELL_COOLDOWN_TICKS;
    const { halfLength, speed } = this.arena.traffic;
    const spacing = Math.max(CHAIR_SPACING_TICKS, Math.ceil((2 * halfLength + 0.3) / (speed * STEP)));
    if (Math.abs(this.nextCar[bell.lane] - launchAt) < spacing) {
      this.nextCar[bell.lane] = launchAt + spacing;
    }
    this.events.push({ type: 'bell', lane: bell.lane, seat });
  }

  private advanceTraffic(): void {
    const arena = this.arena;
    if (arena.id === 'vault') return;
    const halfWidth = arena.width / 2;
    for (const [lane, route] of arena.lanes.entries()) {
      const bell = this.chaos?.bells[lane];
      const extra = bell !== undefined && this.tick >= bell.launchAt;
      if (!extra && this.tick < this.nextCar[lane]) continue;
      const kind = extra ? undefined : this.nextHazard[lane];
      const x = -route.direction * (halfWidth + trafficMotion(arena, kind).halfLength);
      const car: Car = { id: this.carId++, lane, direction: route.direction, x, previous: x, z: route.z };
      if (kind) car.kind = kind;
      this.cars.push(car);
      if (extra) {
        bell.launchAt = Infinity;
        this.events.push({ type: 'car', lane, extra: true });
      } else {
        const delay = kind === 'chair' ? this.interval(1.82, 4.5) : this.interval(2.3, 5.5);
        this.nextCar[lane] = this.tick + delay;
        this.events.push(kind ? { type: 'car', lane, hazard: kind } : { type: 'car', lane });
        if (kind && this.hazardRoll) {
          const choice = this.hazardRoll() < 0.4 ? 'chair' : 'table';
          const next = choice === kind && this.hazardStreak[lane] >= 2 ? (kind === 'chair' ? 'table' : 'chair') : choice;
          this.hazardStreak[lane] = next === kind ? this.hazardStreak[lane] + 1 : 1;
          this.nextHazard[lane] = next;
        }
      }
    }
    for (const car of this.cars) {
      car.previous = car.x;
      car.x += car.direction * trafficMotion(arena, car.kind).speed * STEP;
    }
    this.cars = this.cars.filter(car => car.direction * car.x <= halfWidth + trafficMotion(arena, car.kind).halfLength + 0.4);
  }

  private checkTraffic(): void {
    const arena = this.arena;
    if (arena.id === 'vault' || !this.cars.length) return;
    const trolleyImpact = arena.id === 'closing-bell' && arena.trafficModel === 'trolley';
    for (const player of this.players) {
      if (player.recoverAt || this.tick < player.protectedUntil) continue;
      let struck: Car | undefined;
      let cargoOnly = false;
      for (const car of this.cars) {
        const { halfLength, halfWidth } = trafficMotion(arena, car.kind);
        const from = { x: player.previous.x - car.previous, z: player.previous.z };
        const to = { x: player.position.x - car.x, z: player.position.z };
        const center = { x: 0, z: car.z };
        if (crossesBox(from, to, center, halfLength + TRAFFIC_BODY_RADIUS, halfWidth + TRAFFIC_BODY_RADIUS)) {
          struck = car;
          cargoOnly = false;
          break;
        }
        if (!struck && arena.id === 'closing-bell' && player.carrying &&
            folderContact(from, to, player.heading, player.previousHeading, center, halfLength, halfWidth)) {
          struck = car;
          cargoOnly = trolleyImpact;
          if (!trolleyImpact) break;
        }
      }
      if (!struck) continue;
      const hit: HeistEvent = { type: 'hit', seat: player.seat, lostCargo: player.carrying };
      if (cargoOnly) hit.cargoOnly = true;
      if (struck.kind) hit.hazard = struck.kind;
      this.events.push(hit);
      if (player.carrying && this.chaos) this.dropFolder(this.chaos, player, struck);
      player.carrying = false;
      player.folderPoints = 1;
      this.routes[player.seat] = undefined;
      if (cargoOnly) continue;
      if (player.quickStep && this.tick < player.quickStep.endAt) player.quickStep.endAt = this.tick;
      if (player.shove) {
        // Preserve the anti-chain timer while the trolley takes over movement and posture.
        player.shove.direction = STILL;
      }
      player.stride = 0;
      player.recoverAt = this.tick + (this.chaos ? STUMBLE_TICKS : RECOVERY_TICKS);
      if (this.chaos) player.protectedUntil = player.recoverAt + Math.round(HZ * 0.35);
      if (trolleyImpact) player.dragDirection = struck.direction;
      if (struck.kind) player.hitBy = struck.kind;
    }
  }

  private dropFolder(office: OfficeRound, runner: Runner, chair: Car): void {
    const position = { ...runner.position };
    moveOnFloor(this.arena, position, Math.sin(runner.heading) * FOLDER.reach, Math.cos(runner.heading) * FOLDER.reach);
    const side = position.z >= chair.z ? 1 : -1;
    const arena = this.arena;
    let flight: LooseFolder['flight'];
    if (arena.id === 'closing-bell' && arena.trafficModel === 'trolley') {
      const edge = arena.width / 2 - PLAYER_RADIUS;
      flight = {
        origin: { ...position },
        landing: {
          x: clamp(position.x + chair.direction * 1.3, -edge, edge),
          z: (arena.lanes[0].z + arena.lanes[1].z) / 2,
        },
        direction: chair.direction,
        droppedBy: runner.seat,
      };
    }
    office.loose.push({
      id: this.folderId++, position, previous: { ...position }, angle: runner.heading,
      velocity: { x: chair.direction * 4.2, z: side * 3.7 },
      points: runner.folderPoints, droppedAt: this.tick,
      pickupAt: this.tick + (flight ? FOLDER_FLIGHT_TICKS : 10), flight,
    });
    if (runner.folderPoints === 2) office.alpha.phase = 'loose';
  }

  private separatePlayers(): void {
    for (let pass = 0; pass < 3; pass++) {
      for (const [i, a] of this.players.entries()) {
        if (a.recoverAt) continue;
        for (let j = i + 1; j < this.players.length; j++) {
          const b = this.players[j];
          if (b.recoverAt) continue;
          const dx = b.position.x - a.position.x;
          const dz = b.position.z - a.position.z;
          const length = Math.hypot(dx, dz);
          if (length >= BODY_WIDTH) continue;
          const push = (BODY_WIDTH - length) / 2;
          const x = length ? push * dx / length : push;
          const z = length ? push * dz / length : 0;
          moveOnFloor(this.arena, a.position, -x, -z);
          moveOnFloor(this.arena, b.position, x, z);
        }
      }
    }
  }

  private transferBags(): void {
    // Deliveries become banked before anyone can take from that stash on the same tick.
    const fileRadius = this.arena.id === 'closing-bell' ? FILE_RADIUS : HOME_RADIUS;
    for (const runner of this.players) {
      if (!runner.recoverAt && runner.carrying && distance(runner.position, this.homeFor(runner.seat)) <= fileRadius) {
        const points = runner.folderPoints;
        runner.carrying = false;
        runner.folderPoints = 1;
        runner.score += points;
        this.routes[runner.seat] = undefined;
        if (points === 2 && this.chaos) {
          this.chaos.alpha.phase = 'filed';
          this.events.push({ type: 'deposit', seat: runner.seat, points });
        } else this.events.push({ type: 'deposit', seat: runner.seat });
      }
    }
    const offset = (this.tick + this.seed) % SEATS.length;
    for (const seat of SEATS) {
      const runner = this.players[(seat + offset) % SEATS.length];
      if (runner.carrying || runner.recoverAt) continue;
      if (this.chaos && this.claimLooseFolder(this.chaos, runner)) continue;
      const supply = this.arena.supplies.findIndex((at, i) =>
        this.supplies[i] <= this.tick && distance(runner.position, at) <= PICKUP_RADIUS);
      if (supply >= 0) {
        this.supplies[supply] = this.arena.id === 'vault' ? Infinity : this.tick + this.interval(2, 4);
        const report = this.chaos?.alpha;
        if (report?.phase === 'ready' && report.printer === supply) {
          report.phase = 'carried';
          runner.folderPoints = 2;
          this.events.push({ type: 'pickup', seat: runner.seat, points: 2 });
        } else this.events.push({ type: 'pickup', seat: runner.seat });
      } else if (this.arena.id === 'vault') {
        const from = this.arena.homes.findIndex((at, i) => i !== runner.seat &&
          this.players[i].score > 0 && distance(runner.position, at) <= HOME_RADIUS);
        if (from < 0) continue;
        this.players[from].score--;
        this.events.push({ type: 'steal', seat: runner.seat, from });
      } else continue;
      runner.carrying = true;
      this.routes[runner.seat] = undefined;
    }
  }

  private claimLooseFolder(office: OfficeRound, runner: Runner): boolean {
    const index = office.loose.findIndex(folder => this.tick >= folder.pickupAt &&
      !isReclaimBlocked(folder, runner.seat, this.tick) &&
      distance(runner.position, folder.position) <= PICKUP_RADIUS);
    if (index < 0) return false;
    const [folder] = office.loose.splice(index, 1);
    runner.carrying = true;
    runner.folderPoints = folder.points;
    this.routes[runner.seat] = undefined;
    if (folder.points === 2) {
      office.alpha.phase = 'carried';
      this.events.push({ type: 'pickup', seat: runner.seat, points: 2, fromFloor: true });
    } else this.events.push({ type: 'pickup', seat: runner.seat, fromFloor: true });
    return true;
  }

  private chooseGoal(player: Runner): Vec {
    if (player.carrying) return this.homeFor(player.seat);
    const at = player.position;
    const report = this.chaos?.alpha;
    const choices = this.arena.supplies.flatMap((target, i) => {
      const gold = report?.printer === i && (report.phase === 'ready' || report.phase === 'printing');
      const wait = ((gold ? report.readyAt : this.supplies[i]) - this.tick) / HZ;
      if (!Number.isFinite(wait)) return [];
      return [{ target, cost: distance(at, target) + Math.max(0, wait - 0.55) * BOT_SPEED - (gold ? 4.9 : 0) }];
    });
    if (this.arena.id === 'vault') {
      for (const [i, target] of this.arena.homes.entries()) {
        const stock = this.players[i].score;
        if (i !== player.seat && stock) choices.push({ target, cost: distance(at, target) - Math.min(6, stock) * 0.9 });
      }
    }
    if (this.chaos) {
      for (const folder of this.chaos.loose) {
        if (isReclaimBlocked(folder, player.seat, this.tick)) continue;
        const target = folder.flight?.landing ?? folder.position;
        choices.push({ target, cost: distance(at, target) - (folder.points === 2 ? 5.3 : 1.0) });
      }
      for (const bell of this.chaos.bells) {
        const approach = distance(at, bell.position);
        if (approach < 4.6 && this.bellOpportunity(player, bell)) choices.push({ target: bell.position, cost: approach - 1.45 });
      }
    }
    let best = Infinity;
    let goal = this.homeFor(player.seat);
    for (const choice of choices) {
      const rivals = this.routes.filter((route, seat) => route?.goal === choice.target && seat !== player.seat &&
        !this.players[seat].carrying).length;
      const cost = choice.cost + rivals * 1.1;
      if (cost < best) {
        best = cost;
        goal = choice.target;
      }
    }
    return goal;
  }

  private bellOpportunity(player: Runner, bell: ChairBell): boolean {
    if (player.carrying || this.tick < bell.readyAt || this.arena.id === 'vault') return false;
    const lane = this.arena.lanes[bell.lane];
    return this.players.some(rival => rival.seat !== player.seat && !rival.recoverAt && rival.carrying &&
      rival.position.z < lane.z + 0.22 && rival.position.z > lane.z - 4.7 &&
      (rival.position.x - bell.position.x) * lane.direction < 12.4);
  }

  private steerBot(player: Runner): Vec {
    let route = this.routes[player.seat];
    if (!route || this.tick >= route.refreshAt) {
      const goal = this.chooseGoal(player);
      route = { goal, waypoint: this.navigate(player.position, goal), refreshAt: this.tick + 10 + player.seat };
      this.routes[player.seat] = route;
    } else if (route.waypoint !== route.goal && distance(player.position, route.waypoint) < 0.18) {
      route.waypoint = this.navigate(player.position, route.goal);
    }
    const x = route.waypoint.x - player.position.x;
    const z = route.waypoint.z - player.position.z;
    const length = Math.hypot(x, z);
    if (length < 0.09) return STILL;
    const direction = this.avoidRunner(player, { x: x / length, z: z / length });
    return this.waitForTraffic(player, direction) ? STILL : direction;
  }

  private botQuickStep(player: Runner, direction: Vec): Vec | undefined {
    const arena = this.arena;
    if (arena.id !== 'closing-bell' || (this.tick + 3 * player.seat) % 8 !== 0 || !this.onCrossing(player.position)) return;
    const at = player.position;
    if (!player.carrying && (Math.floor(this.tick / HZ) + this.seed + player.seat) % 3 === 0) {
      for (const rival of this.players) {
        if (rival === player || !rival.carrying || !this.canBeShoved(rival) || !this.onCrossing(rival.position)) continue;
        const dx = rival.position.x - at.x;
        const dz = rival.position.z - at.z;
        const range = Math.hypot(dx, dz);
        if (range <= BODY_WIDTH || range > 1.75 || dx * direction.x + dz * direction.z < 0.24) continue;
        const aim = { x: dx / range, z: dz / range };
        if (!this.waitForTraffic(player, aim)) return aim;
      }
    }
    if (Math.abs(direction.z) < 0.68) return;
    const trailingCar = this.cars.some(car => {
      const gap = car.z - at.z;
      const rearClearance = (car.x - at.x) * car.direction - trafficMotion(arena, car.kind).halfLength;
      return Math.abs(gap) > 1.15 && Math.abs(gap) < 2.1 && Math.sign(gap) === Math.sign(direction.z) &&
        rearClearance > 0.52 && rearClearance < 1.45;
    });
    return trailingCar ? direction : undefined;
  }

  private avoidRunner(player: Runner, direction: Vec): Vec {
    const at = player.position;
    const side = { x: -direction.z, z: direction.x };
    let clearance = 1.62;
    let steer = 0;
    for (const rival of this.players) {
      if (rival === player || rival.recoverAt) continue;
      const x = rival.position.x - at.x;
      const z = rival.position.z - at.z;
      const ahead = x * direction.x + z * direction.z;
      const across = x * side.x + z * side.z;
      if (ahead <= 0 || ahead >= clearance || Math.abs(across) >= BODY_WIDTH * 0.83) continue;
      clearance = ahead;
      steer = across > 0.22 ? -1 : 1;
    }
    if (!steer) return direction;
    for (const sign of [steer, -steer]) {
      const x = direction.x * 0.56 + sign * side.x * 0.83;
      const z = direction.z * 0.56 + sign * side.z * 0.83;
      if (walkable(this.arena, at.x + x * 0.55, at.z + z * 0.55)) return { x, z };
    }
    return direction;
  }

  private waitForTraffic(player: Runner, direction: Vec): boolean {
    if (this.arena.id === 'vault' || Math.abs(direction.z) < 0.12) return false;
    const at = player.position;
    const sideSpeed = direction.z * BOT_SPEED;
    const forwardSpeed = direction.x * BOT_SPEED;
    const cargoReach = this.arena.id === 'closing-bell' && player.carrying ? FOLDER.reach + FOLDER.depth / 2 : PLAYER_RADIUS;
    for (const car of this.cars) {
      const { halfLength, halfWidth, speed } = trafficMotion(this.arena, car.kind);
      const margin = halfWidth + cargoReach + 0.16;
      const gap = car.z - at.z;
      if (Math.abs(gap) <= margin || Math.sign(gap) !== Math.sign(sideSpeed)) continue;
      const entry = (Math.abs(gap) - margin) / Math.abs(sideSpeed);
      if (entry > 0.52) continue;
      const exit = clamp((Math.abs(gap) + margin) / Math.abs(sideSpeed), entry, 1.05);
      const relativeSpeed = forwardSpeed - car.direction * speed;
      const near = at.x - car.x + relativeSpeed * entry;
      const far = at.x - car.x + relativeSpeed * exit;
      const clearance = halfLength + PLAYER_RADIUS + 0.25;
      if (Math.min(near, far) <= clearance && Math.max(near, far) >= -clearance) return true;
    }
    return false;
  }
}
