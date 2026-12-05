import { PLAYER_RADIUS } from '../simulation.ts';
import type { Vec } from '../simulation.ts';

export type Block = Vec & { width: number; depth: number };
export type Lane = { z: number; direction: -1 | 1 };
export type HazardKind = 'table' | 'chair';
type TrafficMotion = { halfLength: number; halfWidth: number; speed: number };
export type QuickStepTuning = {
  windupTicks: number;
  burstTicks: number;
  burstSpeed: number;
  shoveDistance: number;
  shoveTicks: number;
  shoveAlignment: number;
  cooldownTicks: number;
};

type ArenaDetails = {
  name: string;
  instruction: string;
  seconds: number;
  width: number;
  depth: number;
  homes: readonly Vec[];
  blocks: readonly Block[];
  supplies: readonly Vec[];
};

type TrafficArena = ArenaDetails & {
  lanes: readonly Lane[];
  traffic: TrafficMotion & { openingDelaySeconds?: readonly number[] };
};

export type Street = TrafficArena & { id: 'market' };
export const OFFICE_VISUAL_CAMERAS = {
  front: { elevation: 30, yaw: 0 },
  angled: { elevation: 33, yaw: 8 },
  raised: { elevation: 38, yaw: 13 },
} as const;

export const OFFICE_CAMERA_STUDIES = {
  centered: { label: 'Centered', elevation: 35, wideElevation: 27.8, yaw: 0, distance: 23.7 },
  low: { label: 'Low', elevation: 28, wideElevation: 24.5, yaw: 0, distance: 25.7 },
  high: { label: 'High', elevation: 42, wideElevation: 35.5, yaw: 0, distance: 26 },
  offset: { label: 'Offset', elevation: 35, wideElevation: 27.8, yaw: 6, distance: 23.7 },
} as const;
export type OfficeCameraStudy = keyof typeof OFFICE_CAMERA_STUDIES;

export type Office = TrafficArena & {
  id: 'closing-bell';
  printers: readonly Block[];
  desks: readonly Block[];
  camera?: 'overhead' | 'low-angle';
  visualTest?: keyof typeof OFFICE_VISUAL_CAMERAS | 'office';
  polished?: true;
  depthPass?: true;
  cameraStudy?: OfficeCameraStudy;
  serviceWall?: Block;
  printerSideWalls?: readonly Block[];
  trafficModel?: 'trolley';
  mixedTraffic?: true;
  quickStep?: QuickStepTuning;
  chaos?: { bells: readonly Block[] };
};
export type Vault = ArenaDetails & { id: 'vault' };
export type HeistArena = Street | Office | Vault;

export const HOME_RADIUS = 1.02;
export const PICKUP_RADIUS = 0.65;
export const FILE_RADIUS = 0.9;
export const FOLDER = { width: 0.68, depth: 0.46, thickness: 0.1, reach: 0.54 } as const;
export const PRINTER = { z: -4.9, width: 1.6, depth: 0.95 } as const;
export const DESK = { z: 4.9, width: 2.2, depth: 1.1 } as const;
export const ROLLING_CHAIR = { halfLength: 0.72, halfWidth: 0.53, speed: 12.1 } as const;

export function trafficMotion(arena: Street | Office, kind?: HazardKind): TrafficMotion {
  return kind === 'chair' ? ROLLING_CHAIR : arena.traffic;
}

export const MARKET: Street = {
  id: 'market',
  name: 'Market Run',
  instruction: 'Grab a bag from the market stalls and run it back to your safe. Watch for traffic.',
  seconds: 85,
  width: 18.4,
  depth: 11.5,
  homes: [{ x: -6.45, z: 4.35 }, { x: 6.45, z: -4.35 }, { x: 6.45, z: 4.35 }, { x: -6.45, z: -4.35 }],
  blocks: [
    { x: -3.65, z: 0, width: 1.5, depth: 0.94 },
    { x: 3.65, z: 0, width: 1.5, depth: 0.94 },
  ],
  supplies: [{ x: -5.55, z: 0 }, { x: -1.7, z: 0 }, { x: 1.7, z: 0 }, { x: 5.55, z: 0 }],
  lanes: [{ z: -2.35, direction: 1 }, { z: 2.35, direction: -1 }],
  traffic: { halfLength: 1.32, halfWidth: 0.55, speed: 8.7 },
};

const officeColumns = [-6.6, -2.2, 2.2, 6.6];
const officePrinters = officeColumns.map(x => ({ x, ...PRINTER }));
const officeDesks = officeColumns.map(x => ({ x, ...DESK }));

export const CLOSING_BELL: Office = {
  id: 'closing-bell',
  name: 'Closing Bell',
  instruction: 'Grab a folder from any printer, dodge the rolling chairs, and file it at your desk.',
  seconds: 85,
  width: 18.4,
  depth: 11.5,
  homes: officeColumns.map(x => ({ x, z: 3.8 })),
  supplies: officeColumns.map(x => ({ x, z: -3.8 })),
  printers: officePrinters,
  desks: officeDesks,
  blocks: officePrinters.flatMap((printer, seat) => [printer, officeDesks[seat]]),
  lanes: [{ z: -1.05, direction: 1 }, { z: 1.05, direction: -1 }],
  traffic: { halfLength: 0.85, halfWidth: 0.625, speed: 8.7 },
};

const overheadWidth = 9.6;
const overheadPrinters = [-2.58, -0.86, 0.86, 2.58].map(x => ({ x, ...PRINTER, z: -6.8 }));
const overheadDesks = [-3.57, -1.19, 1.19, 3.57].map(x => ({ x, ...DESK, z: 5.8 }));
const serviceWall: Block = { x: 0, z: -8.45, width: overheadWidth, depth: 1.1 };

export const CLOSING_BELL_OVERHEAD: Office = {
  ...CLOSING_BELL,
  name: 'Closing Bell - Overhead',
  camera: 'overhead',
  width: overheadWidth,
  depth: 18,
  printers: overheadPrinters,
  desks: overheadDesks,
  serviceWall,
  homes: overheadDesks.map(({ x, z }) => ({ x, z: z - 1.1 })),
  supplies: overheadPrinters.map(({ x, z }) => ({ x, z: z + 1.1 })),
  blocks: [...overheadPrinters, ...overheadDesks, serviceWall],
  lanes: [{ z: -1.05, direction: -1 }, { z: 1.05, direction: 1 }],
};

const lowOfficeWidth = 16.6;
const lowOfficePrinters = [-2.64, -0.88, 0.88, 2.64].map(x => ({ x, ...PRINTER, z: -6.3 }));
const lowOfficeDesks = [-5.58, -1.86, 1.86, 5.58].map(x => ({ x, ...DESK, z: 7 }));
const lowOfficeBackWall: Block = { x: 0, z: -7.45, width: lowOfficeWidth, depth: 0.7 };

export const CLOSING_BELL_3D: Office = {
  ...CLOSING_BELL,
  name: 'Closing Bell - 3D',
  camera: 'low-angle',
  width: lowOfficeWidth,
  depth: 15.6,
  printers: lowOfficePrinters,
  desks: lowOfficeDesks,
  serviceWall: lowOfficeBackWall,
  homes: lowOfficeDesks.map(({ x, z }) => ({ x, z: z - 1.8 })),
  supplies: lowOfficePrinters.map(({ x, z }) => ({ x, z: z + 1.1 })),
  blocks: [...lowOfficePrinters, ...lowOfficeDesks, lowOfficeBackWall],
  lanes: CLOSING_BELL_OVERHEAD.lanes,
};

export const CLOSING_BELL_CROSSING: Office = {
  ...CLOSING_BELL_3D,
  name: 'Closing Bell - Crossing Test',
  instruction: 'Grab a folder, use the green strip to time the two chair lanes, and file it at your desk.',
  lanes: CLOSING_BELL_3D.lanes.map(lane => ({ ...lane, z: Math.sign(lane.z) * 1.85 })),
};

const chairBellInset = 0.92;
const chairBells = CLOSING_BELL_CROSSING.lanes.map(lane => ({
  x: -lane.direction * (lowOfficeWidth / 2 - chairBellInset),
  z: lane.z + Math.sign(lane.z) * 1.42,
  width: 0.64,
  depth: 0.64,
}));

export const CLOSING_BELL_CHAOS: Office = {
  ...CLOSING_BELL_CROSSING,
  name: 'Closing Bell - Office Chaos',
  instruction: 'File folders, race for fumbles, and ring the brass bells to send chairs. Desks change halfway through.',
  blocks: [...CLOSING_BELL_CROSSING.blocks, ...chairBells],
  chaos: { bells: chairBells },
};

const compactOfficeWidth = 14.2;
const compactOfficeDepth = 13.8;
const compactPrinters = lowOfficePrinters.map(printer => ({ ...printer, z: printer.z + 0.7 }));
const compactDesks = lowOfficeDesks.map((desk, index) => ({ ...desk, x: (index - 1.5) * 3.2, z: desk.z - 0.7 }));
const compactWall = {
  ...lowOfficeBackWall,
  width: compactOfficeWidth,
  z: (lowOfficeBackWall.depth - compactOfficeDepth) / 2,
};
const compactBells = chairBells.map(bell => ({ ...bell, x: Math.sign(bell.x) * (compactOfficeWidth / 2 - chairBellInset) }));

export const CLOSING_BELL_COMPACT: Office = {
  ...CLOSING_BELL_CHAOS,
  name: 'Closing Bell - Compact Office',
  width: compactOfficeWidth,
  depth: compactOfficeDepth,
  printers: compactPrinters,
  desks: compactDesks,
  serviceWall: compactWall,
  homes: compactDesks.map(({ x, z }) => ({ x, z: z - 1.8 })),
  supplies: compactPrinters.map(({ x, z }) => ({ x, z: z + 1.1 })),
  blocks: [...compactPrinters, ...compactDesks, compactWall, ...compactBells],
  chaos: { bells: compactBells },
};

const trolleyOfficeDepth = 12.5;
const trolleyPrinters = compactPrinters.map(printer => ({ ...printer, z: -5.12 }));
const trolleyWall = { ...compactWall, z: (compactWall.depth - trolleyOfficeDepth) / 2 };
const outerPrinter = trolleyPrinters[trolleyPrinters.length - 1];
const printerBankHalfWidth = outerPrinter.x + outerPrinter.width / 2 + 0.04;
const sideWallWidth = compactOfficeWidth / 2 - printerBankHalfWidth;
const printerSideWalls = [-1, 1].map(side => ({
  x: side * (printerBankHalfWidth + sideWallWidth / 2),
  z: -5.02,
  width: sideWallWidth,
  depth: 1.1,
}));
const trolleyDesks = compactDesks.map((desk, index) => ({ ...desk, x: (index - 1.5) * 2.6, z: 5.7 }));

export const CLOSING_BELL_TROLLEY: Office = {
  ...CLOSING_BELL_COMPACT,
  name: 'Closing Bell - Trolley Crossing',
  instruction: 'Cross both lanes and collect folders from the printer wall. File them at your inbox and ring the brass bell to send a trolley.',
  depth: trolleyOfficeDepth,
  printers: trolleyPrinters,
  desks: trolleyDesks,
  serviceWall: trolleyWall,
  printerSideWalls,
  homes: trolleyDesks.map(({ x, z }) => ({ x, z: z - 1.8 })),
  supplies: trolleyPrinters.map(({ x, z }) => ({ x, z: z + 1.1 })),
  blocks: [...trolleyPrinters, ...trolleyDesks, trolleyWall, ...printerSideWalls, ...compactBells],
  trafficModel: 'trolley',
  traffic: { halfLength: 2.05, halfWidth: 0.625, speed: 8.15, openingDelaySeconds: [0.85, 1.15] },
};

const [printerBell, filingBell] = compactBells;
const innerFilingBell = { ...filingBell, x: 0, z: 3.65 };

export const CLOSING_BELL_BELL_TEST: Office = {
  ...CLOSING_BELL_TROLLEY,
  name: 'Closing Bell - Bell Test',
  instruction: 'File folders at your inbox. Ring the brass bell between the inner desks to send a trolley across the return lane.',
  blocks: CLOSING_BELL_TROLLEY.blocks.map(block => block === filingBell ? innerFilingBell : block),
  chaos: { bells: [printerBell, innerFilingBell] },
};

export const CLOSING_BELL_QUICK_STEP: Office = {
  ...CLOSING_BELL_TROLLEY,
  name: 'Closing Bell - Quick Step',
  instruction: 'File folders at your inbox. Quick Step through a trolley gap or lean into a rival along the crossing.',
  blocks: CLOSING_BELL_TROLLEY.blocks.filter(block => !compactBells.includes(block)),
  chaos: { bells: [] },
  quickStep: {
    windupTicks: 9,
    burstTicks: 12,
    burstSpeed: 8.6,
    shoveDistance: 0.42,
    shoveTicks: 7,
    shoveAlignment: 0.82,
    cooldownTicks: 120,
  },
};

export const CLOSING_BELL_VISUAL_TEST: Office = {
  ...CLOSING_BELL_QUICK_STEP,
  name: 'Closing Bell - Visual Test',
  visualTest: 'angled',
};

export const CLOSING_BELL_OFFICE_VIEW: Office = {
  ...CLOSING_BELL_VISUAL_TEST,
  name: 'Closing Bell - Office View',
  visualTest: 'office',
};

export const CLOSING_BELL_POLISH: Office = {
  ...CLOSING_BELL_OFFICE_VIEW,
  name: 'Closing Bell - Polished Playtest',
  polished: true,
};

export const CLOSING_BELL_MIXED_TRAFFIC: Office = {
  ...CLOSING_BELL_POLISH,
  name: 'Closing Bell - Mixed Traffic',
  instruction: 'File folders at your inbox. Read the gates for fast chairs and wide rolling tables.',
  mixedTraffic: true,
  traffic: { ...CLOSING_BELL_POLISH.traffic, openingDelaySeconds: [1.02, 1.28] },
};

export const CLOSING_BELL_DEPTH: Office = {
  ...CLOSING_BELL_MIXED_TRAFFIC,
  name: 'Closing Bell - Depth Pass',
  depthPass: true,
};

export const CLOSING_BELL_CAMERA_STUDY: Office = {
  ...CLOSING_BELL_DEPTH,
  name: 'Closing Bell - Camera Study',
  cameraStudy: 'centered',
};

export const VAULT: Vault = {
  id: 'vault',
  name: 'Vault Raid',
  instruction: 'Bank the loose gold, then steal from rival stashes. Protect the bags you bank.',
  seconds: 50,
  width: 17.4,
  depth: 11.7,
  homes: [{ x: -5.7, z: 3.75 }, { x: 5.7, z: -3.75 }, { x: 5.7, z: 3.75 }, { x: -5.7, z: -3.75 }],
  blocks: [
    { x: 0, z: 0, width: 2.9, depth: 2.3 },
    { x: -5.1, z: 0, width: 1.8, depth: 0.8 },
    { x: 5.1, z: 0, width: 1.8, depth: 0.8 },
  ],
  supplies: [
    { x: -3, z: -1.95 }, { x: 0, z: -2.4 }, { x: 3, z: -1.95 },
    { x: -2.65, z: 0 }, { x: 2.65, z: 0 },
    { x: -3, z: 1.95 }, { x: 0, z: 2.4 }, { x: 3, z: 1.95 },
  ],
};

export const HEIST_ARENAS = [MARKET, VAULT] as const;

export function distance(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function walkable(arena: HeistArena, x: number, z: number): boolean {
  return Math.abs(x) <= arena.width / 2 - PLAYER_RADIUS &&
    Math.abs(z) <= arena.depth / 2 - PLAYER_RADIUS &&
    !arena.blocks.some(block => Math.abs(x - block.x) < block.width / 2 + PLAYER_RADIUS &&
      Math.abs(z - block.z) < block.depth / 2 + PLAYER_RADIUS);
}

export function moveOnFloor(arena: HeistArena, at: Vec, x: number, z: number): void {
  const nextX = clamp(at.x + x, PLAYER_RADIUS - arena.width / 2, arena.width / 2 - PLAYER_RADIUS);
  const nextZ = clamp(at.z + z, PLAYER_RADIUS - arena.depth / 2, arena.depth / 2 - PLAYER_RADIUS);
  if (walkable(arena, nextX, at.z)) at.x = nextX;
  if (walkable(arena, at.x, nextZ)) at.z = nextZ;
}

// Clip the segment against a rectangle. The same test handles visibility and swept car contact.
export function crossesBox(from: Vec, to: Vec, center: Vec, halfX: number, halfZ: number): boolean {
  let entry = 0;
  let exit = 1;
  for (const [axis, half] of [['x', halfX], ['z', halfZ]] as const) {
    const start = from[axis] - center[axis];
    const delta = to[axis] - from[axis];
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(start) > half) return false;
      continue;
    }
    const a = (-half - start) / delta;
    const b = (half - start) / delta;
    entry = Math.max(entry, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (entry > exit) return false;
  }
  return true;
}

export function makeNavigator(arena: HeistArena) {
  const radius = PLAYER_RADIUS + 0.09;
  const corners = arena.blocks.flatMap(block => [-1, 1].flatMap(x => [-1, 1].map(z => ({
    x: block.x + x * (block.width / 2 + radius),
    z: block.z + z * (block.depth / 2 + radius),
  })))).filter(at => walkable(arena, at.x, at.z));
  const open = (a: Vec, b: Vec) => !arena.blocks.some(block =>
    crossesBox(a, b, block, block.width / 2 + PLAYER_RADIUS, block.depth / 2 + PLAYER_RADIUS));
  const links = corners.map(a => corners.map(b => a !== b && open(a, b) ? distance(a, b) : Infinity));

  return (start: Vec, goal: Vec): Vec => {
    if (open(start, goal)) return goal;
    const remaining = new Set(corners.keys());
    const costs = corners.map(at => open(start, at) ? distance(start, at) : Infinity);
    const first = [...corners];
    let best = goal;
    let bestCost = Infinity;
    while (remaining.size) {
      let next = -1;
      let cost = bestCost;
      for (const i of remaining) {
        if (costs[i] < cost) {
          cost = costs[i];
          next = i;
        }
      }
      if (next < 0) break;
      const toGoal = cost + distance(corners[next], goal);
      if (toGoal < bestCost && open(corners[next], goal)) {
        best = first[next];
        bestCost = toGoal;
      }
      remaining.delete(next);
      for (const i of remaining) {
        const through = cost + links[next][i];
        if (through < costs[i]) {
          costs[i] = through;
          first[i] = first[next];
        }
      }
    }
    return best;
  };
}
