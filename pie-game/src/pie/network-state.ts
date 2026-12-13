import type { ConveyorCrate, Oven, Phase, PieEvent, PieSeatInput, Player, Shot, Team, Vec } from './simulation.ts';

/** Idle input used when a seat is connected but has not sent anything recently. */
export const PIE_IDLE: PieSeatInput = { move: { x: 0, z: 0 }, toss: false };
/** Ticks after which a silent seat falls back to idle instead of holding its last stick. */
export const PIE_STALE_TICKS = 24;

export type PieTimedEvent = PieEvent & { tick: number };

export type PieView = {
  seed: number;
  tick: number;
  phase: Phase;
  remaining: number;
  scores: [number, number];
  winner: Team | null;
  conveyorOffset: number;
  players: Player[];
  shots: Shot[];
  crates: ConveyorCrate[];
  ovens: Oven[];
};

export type PieSnapshot = {
  round: number;
  /** Highest accepted input sequence per seat. */
  acknowledgments: number[];
  /** Seats driven by humans this round; every other seat is a bot. */
  seats: number[];
  /** Last applied input per seat, so the client can predict its own Viber. */
  directions: (Vec | null)[];
  /** Only populated on snapshots that carry events. */
  events: PieTimedEvent[];
  view: PieView;
};

export type PieHostMessage =
  | { type: 'open'; you: number; roster: number[]; round?: number }
  | { type: 'snapshot'; snapshot: PieSnapshot }
  | { type: 'room' }
  | { type: 'back' }
  | { type: 'connection'; message: string }
  | { type: 'start'; music: number; effects: number }
  | { type: 'volume'; channel: 'music' | 'effects'; level: number };

export type PieFrameMessage =
  | { type: 'mounted' }
  | { type: 'ready' }
  | { type: 'input'; round: number; move: Vec; aim?: { direction: Vec } | { point: Vec }; toss: boolean }
  | { type: 'room' }
  | { type: 'back' };
