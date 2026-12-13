import { randomBytes } from 'node:crypto';
import { CloseCode, Room, ServerError } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import { KITCHEN_ARENA } from '../src/arena.ts';
import { HZ, Match } from '../src/simulation.ts';
import type { MatchView } from '../src/simulation.ts';
import { RECONNECT_SECONDS, ROOM_PING, ROOM_SERVER_BUSY, SEAT_COUNT, SNAPSHOT_TICKS } from '../src/online-protocol.ts';
import type { AppliedInput, GameId, OnlineInput, RoomPhase, RoomView, Snapshot } from '../src/online-protocol.ts';
import { PizzaRound } from './pizza-round.ts';
import { PieRound } from './pie-round.ts';
import { HeistRound } from './heist-round.ts';
import { CLOSING_BELL_CAMERA_STUDY } from '../src/bank-heist/arena.ts';

type Seat = {
  viber: number;
  session: string | null;
  client?: Client;
  resumeToken: string;
  intentionalLeave: boolean;
  eraseTimer?: ReturnType<typeof setTimeout>;
  connected: boolean;
  ready: boolean;
  input?: OnlineInput;
  lastSequence: number;
  receivedAt: number;
  applied: AppliedInput | null;
};
const TICK_MS = 1000 / HZ;
const MAX_CATCH_UP_STEPS = 24;
const STALE_INPUT_MS = 450;
const PIZZA_LOAD_TIMEOUT_MS = 12000;
const MAX_ROOMS = Number(process.env.MAYHEM_MAX_ROOMS ?? 8);
if (!Number.isSafeInteger(MAX_ROOMS) || MAX_ROOMS < 1) throw new Error('MAYHEM_MAX_ROOMS must be a positive integer.');
const ROOM_CREATION_WINDOW_MS = 10000;
const RESUME_WINDOW_SECONDS = 60;
const RESULTS_RESUME_SECONDS = 15;
const roomCreations: number[] = [];
let activeRooms = 0;
const numberInRange = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v < max;

export class MayhemRoom extends Room {
  maxClients = SEAT_COUNT;
  maxMessagesPerSecond = 120;
  private readonly match = new Match(0, 'nearest', KITCHEN_ARENA);
  private pizza: PizzaRound | undefined;
  private pie: PieRound | undefined;
  private heist: HeistRound | undefined;
  private pizzaLoading: { seats: Set<number>; until: number } | undefined;
  private pieLoading: { seats: Set<number>; until: number } | undefined;
  private game: GameId = 'let-them-cook';
  private readonly seats: Seat[] = Array.from({ length: SEAT_COUNT }, (_, viber) => ({
    viber, session: null, resumeToken: '', intentionalLeave: false, eraseTimer: undefined, connected: false, ready: false, lastSequence: -1, receivedAt: -Infinity, applied: null,
  }));
  private phase: RoomPhase = 'waiting';
  private round = 0;
  private roundHumans = new Set<number>();
  private host = -1;
  private readonly reconnecting = new Set<number>();
  private elapsed = 0;
  private lastUpdate = 0;
  private lastSnapshot = 0;
  private events: MatchView['events'][number][] = [];
  private admitted = false;

  async onCreate(options: { game?: unknown } = {}) {
    const now = performance.now();
    while (roomCreations.length && roomCreations[0] <= now - ROOM_CREATION_WINDOW_MS) roomCreations.shift();
    if (activeRooms >= MAX_ROOMS || roomCreations.length >= MAX_ROOMS * 2) {
      throw new ServerError(ROOM_SERVER_BUSY, 'This server is busy. Try again soon or choose another region.');
    }
    activeRooms++;
    roomCreations.push(now);
    this.admitted = true;
    try {
      if (options.game === 'pizza-party') {
        this.game = options.game;
        this.pizza = new PizzaRound();
      } else if (options.game === 'closing-bell') {
        this.game = options.game;
        this.heist = new HeistRound(CLOSING_BELL_CAMERA_STUDY);
      } else if (options.game === 'pie-in-the-face') {
        this.game = options.game;
        this.pie = new PieRound();
      }
      this.roomId = randomBytes(9).toString('base64url');
      await this.setPrivate(true);
      this.onMessage('sync', client => this.sync(client));
      this.onMessage(ROOM_PING, () => this.pizza && this.phase === 'playing' && !this.pizzaLoading
        ? { round: this.round, tick: this.pizza.match.tick + (this.elapsed + performance.now() - this.lastUpdate) / TICK_MS }
        : true);
      this.onMessage('viber', (client, value: unknown) => this.selectViber(client, value));
      this.onMessage('ready', (client, value: unknown) => this.ready(client, value));
      this.onMessage('start', client => this.startRound(client));
      this.onMessage('waiting', client => this.openWaitingRoom(client));
      this.onMessage('leave-intent', client => {
        const index = this.indexOf(client);
        if (index >= 0) this.seats[index].intentionalLeave = true;
      });
      this.onMessage('input', (client, value: unknown) => this.acceptInput(client, value));
      this.onMessage('pizza-loaded', (client, round: unknown) => {
        if (round === this.round && this.pizzaLoading) this.pizzaLoading.seats.delete(this.indexOf(client));
      });
      this.onMessage('pie-loaded', (client, round: unknown) => {
        if (round === this.round && this.pieLoading) this.pieLoading.seats.delete(this.indexOf(client));
      });
      this.setSimulationInterval(() => this.advance(), TICK_MS);
    } catch (error) {
      this.releaseAdmission();
      throw error;
    }
  }

  onDispose() {
    this.releaseAdmission();
  }

  private releaseAdmission() {
    if (!this.admitted) return;
    this.admitted = false;
    activeRooms--;
  }

  onAuth(_client: Client, options: { pizza?: unknown; pie?: unknown; resume?: unknown } = {}) {
    const resuming = typeof options.resume === 'string' &&
      this.seats.some(seat => seat.resumeToken === options.resume);
    return (this.phase === 'waiting' || resuming) &&
      (this.game !== 'pizza-party' || options.pizza === true) &&
      (this.game !== 'pie-in-the-face' || options.pie === true);
  }

  onJoin(client: Client, options: { viber?: unknown; resume?: unknown } = {}) {
    const resumeIndex = typeof options.resume === 'string'
      ? this.seats.findIndex(item => item.resumeToken === options.resume)
      : -1;
    const seat = resumeIndex >= 0 ? resumeIndex : this.seats.findIndex(item => item.session === null);
    if (seat < 0 || (resumeIndex < 0 && this.phase !== 'waiting')) {
      client.leave();
      return;
    }
    const item = this.seats[seat];
    if (item.eraseTimer) clearTimeout(item.eraseTimer);
    item.eraseTimer = undefined;
    item.resumeToken = randomBytes(12).toString('base64url');
    item.intentionalLeave = false;
    item.session = client.sessionId;
    item.client = client;
    item.connected = true;
    item.ready = false;
    if (this.host < 0) this.host = seat;
    if (resumeIndex >= 0) {
      this.pie?.activate(seat);
      this.pizza?.clear(seat);
      this.heist?.clear(seat);
    } else if (numberInRange(options.viber, SEAT_COUNT)) this.assignViber(seat, options.viber);
    this.publishRoom();
  }

  onDrop(client: Client) {
    const index = this.indexOf(client);
    if (index < 0 || this.seats[index].client !== client) return;
    this.holdSeatForReconnect(index, client);
  }

  /** Park the seat briefly so a reload or network drop can resume it. */
  private holdSeatForReconnect(index: number, client: Client): void {
    if (this.reconnecting.has(index)) return;
    const seat = this.seats[index];
    this.reconnecting.add(index);
    seat.connected = seat.ready = false;
    seat.input = undefined;
    this.pizza?.clear(index);
    this.heist?.clear(index);
    this.pie?.clear(index);
    this.publishRoom();
    // The SDK reservation is only a fallback. Our resume token owns the seat
    // lifetime, because browser reloads can invalidate SDK reservations early.
    void this.allowReconnection(client, RECONNECT_SECONDS).catch(() => {});
    if (seat.eraseTimer) clearTimeout(seat.eraseTimer);
    const token = seat.resumeToken;
    seat.eraseTimer = setTimeout(() => {
      if (!seat.connected && seat.resumeToken === token) this.release(index);
    }, RESUME_WINDOW_SECONDS * 1000);
  }

  /** Results are a natural boundary: keep a short recovery window, not a full minute. */
  private shortenResumeTimers(): void {
    for (const [index, seat] of this.seats.entries()) {
      if (seat.connected || seat.session === null || !seat.eraseTimer) continue;
      clearTimeout(seat.eraseTimer);
      const token = seat.resumeToken;
      seat.eraseTimer = setTimeout(() => {
        if (!seat.connected && seat.resumeToken === token) this.release(index);
      }, RESULTS_RESUME_SECONDS * 1000);
    }
  }

  /** A host starting the next round should not wait on a seat that is already away. */
  private releaseAwaySeats(): void {
    this.seats.forEach((seat, index) => {
      if (seat.session !== null && !seat.connected) this.release(index);
    });
  }

  private enterResults(): void {
    if (this.phase === 'results') return;
    this.phase = 'results';
    this.shortenResumeTimers();
    this.publishRoom();
  }

  onReconnect(client: Client) {
    const index = this.indexOf(client);
    if (index < 0) return;
    this.reconnecting.delete(index);
    const seat = this.seats[index];
    if (seat.eraseTimer) clearTimeout(seat.eraseTimer);
    seat.eraseTimer = undefined;
    seat.client = client;
    seat.connected = true;
    seat.input = undefined;
    // The browser restarts its input counter after a reload. Accept the new
    // stream from zero instead of rejecting every packet against the old one.
    seat.lastSequence = -1;
    seat.receivedAt = -Infinity;
    seat.applied = null;
    this.pie?.activate(index);
    this.publishRoom();
  }

  onLeave(client: Client, code?: number) {
    const index = this.indexOf(client);
    if (index < 0 || this.seats[index].client !== client) return;
    if (code === CloseCode.CONSENTED && this.seats[index].intentionalLeave) {
      this.release(index);
      return;
    }
    // Some reloads reach onLeave without onDrop. The reconnect contract still
    // applies to non-consented closes, so hold the seat rather than releasing it.
    this.holdSeatForReconnect(index, client);
  }

  private indexOf(client: Client) {
    return this.seats.findIndex(seat => seat.session === client.sessionId);
  }

  private release(index: number) {
    const seat = this.seats[index];
    if (seat.eraseTimer) clearTimeout(seat.eraseTimer);
    seat.eraseTimer = undefined;
    this.reconnecting.delete(index);
    seat.client = undefined;
    seat.resumeToken = '';
    seat.intentionalLeave = false;
    seat.connected = seat.ready = false;
    seat.input = undefined;
    this.pizza?.clear(index);
    this.heist?.clear(index);
    this.pie?.clear(index);
    this.pizzaLoading?.seats.delete(index);
    this.pieLoading?.seats.delete(index);
    seat.session = null;
    if (index === this.host) {
      this.host = this.seats.findIndex(item => item.connected);
      if (this.host < 0) this.host = this.seats.findIndex(item => item.session !== null);
    }
    this.publishRoom();
  }

  private roomView(you: number): RoomView {
    return {
      code: this.roomId, game: this.game, phase: this.phase, round: this.round, host: this.host, you,
      resumeToken: this.seats[you].resumeToken,
      seats: this.seats.map((seat, index) => ({
        viber: seat.viber, ready: seat.ready,
        kind: seat.connected ? 'human' : seat.session !== null ? 'away' :
          this.phase === 'playing' && this.roundHumans.has(index) ? 'left' : 'bot',
      })),
    };
  }

  private publishRoom() {
    for (const client of this.clients) {
      const seat = this.indexOf(client);
      if (seat >= 0) client.send('room', this.roomView(seat));
    }
  }

  private sync(client: Client) {
    const index = this.indexOf(client);
    if (index < 0) return;
    client.send('room', this.roomView(index));
    if (this.phase === 'waiting') return;
    if (this.pizza) client.send('pizza-snapshot', this.pizzaSnapshot(false));
    else if (this.pie) client.send('pie-snapshot', this.pie.snapshot(this.round, false, this.seats.map(seat => seat.lastSequence)));
    else client.send('snapshot', this.snapshot([]));
  }

  private assignViber(index: number, viber: number) {
    const other = this.seats.findIndex(item => item.viber === viber);
    if (other === index) return;
    if (this.seats[other].session !== null) return;
    this.seats[other].viber = this.seats[index].viber;
    this.seats[index].viber = viber;
  }

  private selectViber(client: Client, value: unknown) {
    const index = this.indexOf(client);
    if (index < 0 || this.phase !== 'waiting' || !numberInRange(value, SEAT_COUNT)) return;
    this.assignViber(index, value);
    this.publishRoom();
  }

  private ready(client: Client, value: unknown) {
    const index = this.indexOf(client);
    if (index < 0 || this.phase === 'playing' || typeof value !== 'boolean') return;
    this.seats[index].ready = value;
    this.publishRoom();
  }

  private notice(client: Client, message: string) {
    client.send('notice', message);
  }

  private startRound(client: Client) {
    if (this.indexOf(client) !== this.host || this.phase === 'playing') return;
    if (this.phase === 'results') this.releaseAwaySeats();
    if (this.seats.some((seat, index) => index !== this.host && seat.connected && !seat.ready)) {
      this.notice(client, 'Waiting for everyone to ready up.');
      return;
    }
    if (this.seats.some(seat => seat.session !== null && !seat.connected)) {
      this.notice(client, 'A player is reconnecting. Their seat is held briefly.');
      return;
    }
    const humans = this.seats.flatMap((seat, index) => seat.connected ? [index] : []);
    this.roundHumans = new Set(humans);
    this.round++;
    this.phase = 'playing';
    this.elapsed = this.lastSnapshot = 0;
    this.lastUpdate = performance.now();
    this.events = [];
    for (const seat of this.seats) {
      seat.ready = false;
      seat.lastSequence = -1;
      seat.input = undefined;
      seat.receivedAt = -Infinity;
      seat.applied = null;
    }
    const seed = randomBytes(4).readUInt32LE();
    if (this.pizza) {
      this.pizza.start(seed, humans, this.round);
      // Each browser finishes constructing and drawing the kitchen before the round clock runs.
      this.pizzaLoading = { seats: new Set(humans), until: performance.now() + PIZZA_LOAD_TIMEOUT_MS };
    }
    else if (this.heist) this.heist.start(seed, humans);
    else if (this.pie) {
      this.pie.start(seed, humans);
      // Each browser finishes building the bakery before the clock runs.
      this.pieLoading = { seats: new Set(humans), until: performance.now() + PIZZA_LOAD_TIMEOUT_MS };
    }
    else this.match.start(seed, humans);
    // Stay unlocked so resumed seats can rejoin by room code. onAuth rejects new joins.
    this.publishRoom();
    if (this.pizza) this.broadcast('pizza-snapshot', this.pizzaSnapshot(false));
    else if (this.pie) this.broadcast('pie-snapshot', this.pie.snapshot(this.round, false, this.seats.map(seat => seat.lastSequence)));
    else if (this.heist) this.broadcast('heist-snapshot', this.heist.snapshot(this.round, this.seats.map(seat => seat.lastSequence), false));
    else this.broadcast('snapshot', this.snapshot([]));
  }

  private openWaitingRoom(client: Client) {
    if (this.indexOf(client) !== this.host || this.phase !== 'results') return;
    this.phase = 'waiting';
    this.seats.forEach(seat => { seat.ready = false; });
    void this.unlock();
    this.publishRoom();
  }

  private acceptInput(client: Client, value: unknown) {
    const index = this.indexOf(client);
    if (index < 0 || this.phase !== 'playing' || !value || typeof value !== 'object') return;
    const input = value as Partial<OnlineInput>;
    const seat = this.seats[index];
    if (!seat.connected || input.round !== this.round || !numberInRange(input.sequence, Number.MAX_SAFE_INTEGER) ||
      input.sequence <= seat.lastSequence || typeof input.x !== 'number' || typeof input.z !== 'number' ||
      !Number.isFinite(input.x) || !Number.isFinite(input.z)) return;
    if (this.pizza && !numberInRange(input.tick, Number.MAX_SAFE_INTEGER)) return;
    const ringBell = input.ringBell === true;
    const quickStep = input.quickStep && Number.isFinite(input.quickStep.x) && Number.isFinite(input.quickStep.z)
      ? { x: Math.max(-1, Math.min(1, input.quickStep.x)), z: Math.max(-1, Math.min(1, input.quickStep.z)) }
      : undefined;
    seat.lastSequence = input.sequence;
    seat.receivedAt = performance.now();
    seat.input = {
      round: this.round, sequence: input.sequence,
      x: Math.max(-1, Math.min(1, input.x)), z: Math.max(-1, Math.min(1, input.z)),
    };
    if (this.pizza) this.pizza.queue(index, input.tick!, { x: seat.input.x, z: seat.input.z });
    if (this.heist) this.heist.queue(index, { x: seat.input.x, z: seat.input.z }, ringBell, quickStep);
    if (this.pie) {
      const aim = input.aim && Number.isFinite(input.aim.x) && Number.isFinite(input.aim.z)
        ? { direction: { x: input.aim.x, z: input.aim.z } }
        : undefined;
      this.pie.queue(index, {
        move: { x: seat.input.x, z: seat.input.z },
        aim,
        toss: input.toss === true,
      });
    }
  }

  private pizzaSnapshot(events: boolean) {
    return this.pizza!.snapshot(this.round, this.seats.map(seat => seat.lastSequence), events);
  }

  private snapshot(events: MatchView['events']): Snapshot {
    const match = this.match;
    return {
      round: this.round,
      acknowledgments: this.seats.map(seat => seat.lastSequence),
      appliedInputs: this.seats.map(seat => seat.applied),
      view: {
        tick: match.tick, phase: match.phase, playAt: match.playAt, holder: match.holder, passAt: match.passAt,
        remaining: match.remaining, winner: match.winner, players: match.players, carts: match.carts,
        lanes: match.lanes.map(({ warned }) => ({ warned })), events,
      },
    };
  }

  private advance() {
    if (this.phase !== 'playing') return;
    const now = performance.now();
    if (this.pizzaLoading) {
      if (this.pizzaLoading.seats.size === 0 || now >= this.pizzaLoading.until) this.pizzaLoading = undefined;
      this.elapsed = 0;
      this.lastUpdate = now;
      return;
    }
    this.elapsed += now - this.lastUpdate;
    this.lastUpdate = now;
    if (this.pizza) {
      const match = this.pizza.match;
      for (let n = 0; this.elapsed >= TICK_MS && n < MAX_CATCH_UP_STEPS; n++) {
        this.elapsed -= TICK_MS;
        this.pizza.step();
        if (match.phase === 'over') {
          this.enterResults();
          break;
        }
      }
      if (match.phase === 'over' || match.tick - this.lastSnapshot >= SNAPSHOT_TICKS) {
        this.lastSnapshot = match.tick;
        this.broadcast('pizza-snapshot', this.pizzaSnapshot(true));
      }
      return;
    }
    if (this.pie) {
      if (this.pieLoading) {
        if (this.pieLoading.seats.size === 0 || now >= this.pieLoading.until) this.pieLoading = undefined;
        this.elapsed = 0;
        this.lastUpdate = now;
        return;
      }
      const match = this.pie.match;
      for (let n = 0; this.elapsed >= TICK_MS && n < MAX_CATCH_UP_STEPS; n++) {
        this.elapsed -= TICK_MS;
        this.pie.step();
        if (match.phase === 'results') {
          this.enterResults();
          break;
        }
      }
      if (match.phase === 'results' || match.tick - this.lastSnapshot >= SNAPSHOT_TICKS) {
        this.lastSnapshot = match.tick;
        this.broadcast('pie-snapshot', this.pie.snapshot(this.round, true, this.seats.map(seat => seat.lastSequence)));
      }
      return;
    }
    if (this.heist) {
      const match = this.heist.match;
      for (let n = 0; this.elapsed >= TICK_MS && n < MAX_CATCH_UP_STEPS; n++) {
        this.elapsed -= TICK_MS;
        this.heist.step();
        if (match.phase === 'result') {
          this.enterResults();
          break;
        }
      }
      if (match.phase === 'result' || match.tick - this.lastSnapshot >= SNAPSHOT_TICKS) {
        this.lastSnapshot = match.tick;
        this.broadcast('heist-snapshot', this.heist.snapshot(this.round, this.seats.map(seat => seat.lastSequence), true));
      }
      return;
    }
    const inputs = this.seats.map(seat =>
      seat.connected && now - seat.receivedAt < STALE_INPUT_MS ? seat.input : undefined);
    for (let n = 0; this.elapsed >= TICK_MS && n < MAX_CATCH_UP_STEPS; n++) {
      this.elapsed -= TICK_MS;
      this.match.stepSeats(inputs);
      this.events.push(...this.match.events);
      if (this.match.phase === 'play') {
        for (const [index, input] of inputs.entries()) {
          const seat = this.seats[index];
          if (input && this.match.players[index].alive && seat.applied?.sequence !== input.sequence) {
            seat.applied = { sequence: input.sequence, tick: this.match.tick };
          }
        }
      }
      if (this.match.phase === 'result') {
        this.enterResults();
        break;
      }
    }
    if (this.match.phase === 'result' || this.match.tick - this.lastSnapshot >= SNAPSHOT_TICKS) {
      this.lastSnapshot = this.match.tick;
      this.broadcast('snapshot', this.snapshot(this.events));
      this.events = [];
    }
  }
}
