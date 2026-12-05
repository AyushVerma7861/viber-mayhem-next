import { HeistMatch } from '../src/bank-heist/simulation.ts';
import type { SeatControl } from '../src/bank-heist/simulation.ts';
import type { HeistArena } from '../src/bank-heist/arena.ts';
import type { HeistSnapshot } from '../src/bank-heist/network-state.ts';
import type { Vec } from '../src/simulation.ts';

const STILL: Vec = { x: 0, z: 0 };
const SEATS = [0, 1, 2, 3];

export class HeistRound {
  match: HeistMatch;
  private readonly arena: HeistArena;
  private active = new Set<number>();
  private directions: Vec[] = SEATS.map(() => STILL);

  constructor(arena: HeistArena) {
    this.arena = arena;
    this.match = new HeistMatch(arena, 0);
  }

  start(seed: number, humans: readonly number[]): void {
    this.match = new HeistMatch(this.arena, seed);
    this.active = new Set(humans);
    this.directions = SEATS.map(() => STILL);
  }

  queue(seat: number, direction: Vec): void {
    this.directions[seat] = direction;
  }

  clear(seat: number): void {
    this.directions[seat] = STILL;
  }

  step(): void {
    const inputs = SEATS.map((seat): SeatControl | undefined =>
      this.active.has(seat) ? { direction: this.directions[seat] } : undefined);
    this.match.stepSeats(inputs);
  }

  snapshot(round: number, acknowledgments: number[], includeEvents: boolean): HeistSnapshot {
    const match = this.match;
    const events = includeEvents ? match.events.splice(0) : [];
    return {
      round,
      acknowledgments,
      view: {
        arena: match.arena.id,
        seed: match.seed,
        tick: match.tick,
        phase: match.phase,
        endTick: match.endTick,
        players: match.players,
        cars: match.cars,
        supplies: match.supplies,
        events,
      },
    };
  }
}
