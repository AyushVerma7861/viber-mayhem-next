import * as THREE from 'three';
import { ballGeo, batchMeshes, bevel, box, latheGeo, mat, part, ring, tubeGeo } from '../scene-parts.ts';
import type { Viber } from '../vibers.ts';
import { HOME_RADIUS } from './arena.ts';
import type { Street, Vault } from './arena.ts';

const ink = mat('#182524');
const rubber = mat('#141a1b');
const metal = mat('#405759', 0, 0.38, 0.42);
const enamel = mat('#32694f', 0, 0.5);
const brass = mat('#cb9d50', 0, 0.42, 0.38);
const lightBrass = mat('#f3c771', 0.17, 0.54);
const linen = mat('#ead6a8');
const glow = mat('#ffcc83', 0.9);
const lining = mat('#263f39');
const green = mat('#588672', 0, 0.46);

export function moneyBag(): THREE.Group {
  const bag = new THREE.Group();
  bevel(bag, brass, 0, 0.21, 0, 0.58, 0.43, 0.4);
  bevel(bag, lightBrass, 0, 0.414, -0.022, 0.40, 0.10, 0.36);
  bevel(bag, enamel, 0, 0.446, -0.01, 0.23, 0.17, 0.255);
  box(bag, linen, 0, 0.215, 0.212, 0.19, 0.16, 0.026).rotation.z = Math.PI / 4;
  return bag;
}

function sign(group: THREE.Group, text: string, x: number, y: number, z: number, width: number): void {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#173b31';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#b58c4d';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 76);
  ctx.fillStyle = '#fff0ca';
  ctx.font = '800 50px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50, 446);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  part(group, new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture }),
    x, y, z, width, width * 96 / 512, 1);
}

function kiosk(group: THREE.Group, x: number, z: number, red: boolean): void {
  const stripe = red ? mat('#af5849') : enamel;
  bevel(group, lining, x, 0.58, z, 2.18, 1.16, 0.88);
  bevel(group, brass, x, 0.93, z + 0.07, 2.3, 0.15, 1.1);
  box(group, ink, x, 1.51, z - 0.22, 2.14, 1.12, 0.19);
  for (const side of [-1, 1]) {
    box(group, metal, x + side * 1.02, 1.45, z + 0.38, 0.105, 1.17, 0.10);
    bevel(group, stripe, x + side * 0.56, 0.52, z + 0.453, 0.95, 0.49, 0.045);
    box(group, glow, x + side * 0.91, 1.795, z + 0.53, 0.17, 0.05, 0.11);
  }
  for (let i = 0; i < 9; i++) {
    const canopy = bevel(group, i % 2 ? linen : stripe, x + (i - 4) * 0.272, 2.01, z + 0.195, 0.273, 0.13, 1.25);
    canopy.rotation.x = 0.17;
  }
  box(group, glow, x, 1.64, z - 0.095, 0.82, 0.36, 0.025);
}

function pave(group: THREE.Group, width: number, depth: number, light: THREE.Material, dark: THREE.Material): void {
  for (let x = 0; x < 16; x++) {
    for (let z = 0; z < 10; z++) {
      const w = width / 16;
      const d = depth / 10;
      box(group, (x * 7 + z * 11 + x * z) % 5 < 3 ? light : dark,
        (x + 0.5) * w - width / 2, -0.039, (z + 0.5) * d - depth / 2, w - 0.023, 0.078, d - 0.023);
    }
  }
}

function buildMarket(group: THREE.Group, arena: Street): THREE.Mesh[] {
  const pavers = mat('#637263');
  const paversDark = mat('#586b61');
  const curb = mat('#839184');
  const road = mat('#26393d', 0, 0.6);
  const line = mat('#ccaf77');
  const signals: THREE.Mesh[] = [];
  pave(group, arena.width, arena.depth, pavers, paversDark);
  for (const lane of arena.lanes) {
    box(group, road, 0, 0.004, lane.z, arena.width + 5.3, 0.04, 1.7);
    for (const side of [-1, 1]) {
      box(group, line, 0, 0.026, lane.z + side * 0.74, arena.width + 4.3, 0.009, 0.035);
      box(group, curb, 0, 0.026, lane.z + side * 0.94, arena.width, 0.065, 0.14);
    }
    for (const x of [-6.45, -1.7, 1.7, 6.45]) {
      for (let stripe = -1; stripe <= 1; stripe++) {
        box(group, line, x + stripe * 0.205, 0.025, lane.z, 0.105, 0.012, 1.24);
      }
    }
    const edge = -lane.direction * (arena.width / 2 - 0.13);
    const z = lane.z + 0.97;
    bevel(group, ink, edge, 0.36, z, 0.18, 0.72, 0.25);
    bevel(group, lining, edge, 0.79, z, 0.37, 0.45, 0.37);
    const signal = part(group, ballGeo, glow.clone(), edge, 0.83, z + 0.205, 0.115, 0.115, 0.083);
    signals.push(signal);
  }
  for (const block of arena.blocks) {
    bevel(group, lining, block.x, 0.28, block.z, block.width, 0.54, block.depth);
    bevel(group, wood, block.x, 0.565, block.z, block.width + 0.08, 0.12, block.depth + 0.07);
    for (const x of [-0.43, 0.12, 0.43]) {
      bevel(group, green, block.x + x, 0.67, block.z, 0.32, 0.085, 0.51);
    }
    box(group, brass, block.x, 0.37, block.z + block.depth / 2, block.width * 0.86, 0.09, 0.022);
  }
  for (const supply of arena.supplies) {
    part(group, latheGeo, lining, supply.x, 0.039, supply.z, 0.59, 0.09, 0.59);
    part(group, latheGeo, brass, supply.x, 0.09, supply.z, 0.49, 0.035, 0.49);
  }
  const back = -arena.depth / 2 - 0.74;
  box(group, lining, 0, -0.08, back, arena.width + 1, 0.25, 2.3);
  box(group, metal, 0, 0.81, back - 0.64, arena.width + 1.2, 1.75, 0.42);
  box(group, brass, 0, 1.71, back - 0.64, arena.width + 1.2, 0.095, 0.53);
  for (const [i, x] of [-6.7, -3.8, 3.8, 6.7].entries()) kiosk(group, x, back, i % 3 === 0);
  bevel(group, brass, 0, 1.42, back, 4.52, 1.1, 0.44);
  sign(group, 'NIGHT MARKET', 0, 1.43, back + 0.232, 4.37);
  for (let i = 0; i < 21; i++) {
    const x = (i - 10) * 0.84;
    const y = 2.37 + (Math.cos(x * 0.63) + 1) * 0.10;
    part(group, ballGeo, glow, x, y, back - 0.12, 0.063, 0.09, 0.063);
  }
  return signals;
}

const wood = mat('#976451', 0, 0.51);

function buildVault(group: THREE.Group, arena: Vault): void {
  const cream = mat('#c8cbaf', 0, 0.52);
  const stone = mat('#b8c4ab', 0, 0.58);
  const marble = mat('#385d56', 0, 0.4);
  const panels = mat('#234841', 0, 0.58);
  pave(group, arena.width, arena.depth, cream, stone);
  box(group, marble, 0, 0.005, 0, arena.width - 0.66, 0.013, 2.12);
  for (const x of [-7.5, 7.5]) {
    box(group, marble, x, 0.005, 0, 0.56, 0.013, arena.depth - 0.7);
    box(group, brass, x, 0.016, 0, 0.035, 0.012, arena.depth - 0.68);
  }
  for (const z of [-1.07, 1.07]) {
    box(group, brass, 0, 0.014, z, arena.width - 0.66, 0.009, 0.05);
    box(group, panels, 0, 0.01, z * 1.13, arena.width - 0.66, 0.015, 0.023);
  }
  for (const [index, block] of arena.blocks.entries()) {
    const tall = index === 0;
    const h = tall ? 0.72 : 0.52;
    bevel(group, ink, block.x, h / 2, block.z, block.width, h, block.depth);
    bevel(group, brass, block.x, h + 0.035, block.z, block.width + 0.035, 0.11, block.depth + 0.04);
    bevel(group, marble, block.x, h + 0.103, block.z, block.width - 0.13, 0.078, block.depth - 0.13);
    if (tall) {
      part(group, latheGeo, brass, 0, 0.94, 0, 0.69, 0.13, 0.69);
      bevel(group, lightBrass, 0, 1.223, 0, 0.63, 0.53, 0.41).rotation.y = Math.PI / 4;
      bevel(group, enamel, 0, 1.37, 0, 0.79, 0.10, 0.57).rotation.y = Math.PI / 4;
    } else {
      bevel(group, cream, block.x, h + 0.14, block.z, block.width - 0.63, 0.07, 0.35);
    }
  }

  const z = -arena.depth / 2 - 0.55;
  box(group, panels, 0, 1.13, z, arena.width + 0.46, 2.37, 0.4);
  box(group, brass, 0, 2.38, z, arena.width + 0.48, 0.085, 0.56);
  box(group, marble, 0, 0.21, z + 0.26, arena.width + 0.49, 0.49, 0.25);
  for (const side of [-1, 1]) {
    for (const step of [3.55, 6.45, 8.23]) {
      const x = side * step;
      bevel(group, marble, x, 1.27, z + 0.27, 0.48, 2.36, 0.68);
      bevel(group, brass, x, 1.9, z + 0.57, 0.32, 0.37, 0.15);
      bevel(group, glow, x, 1.884, z + 0.668, 0.16, 0.20, 0.08);
      bevel(group, brass, x, 0.23, z + 0.27, 0.62, 0.06, 0.76);
    }
  }
  for (const [radius, material, offset] of [[1.09, brass, 0.33], [0.97, ink, 0.46], [0.84, metal, 0.53]] as const) {
    part(group, latheGeo, material, 0, 1.195, z + offset, radius, 0.24, radius).rotation.x = Math.PI / 2;
  }
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    part(group, tubeGeo, lightBrass, Math.sin(a) * 0.939, 1.195 + Math.cos(a) * 0.939, z + 0.588,
      0.057, 0.099, 0.057).rotation.x = Math.PI / 2;
  }
  part(group, latheGeo, brass, 0, 1.195, z + 0.664, 0.33, 0.131, 0.33).rotation.x = Math.PI / 2;
  for (const rotation of [0, Math.PI / 3, Math.PI * 2 / 3]) {
    bevel(group, lightBrass, 0, 1.195, z + 0.77, 0.87, 0.055, 0.068).rotation.z = rotation;
  }
  sign(group, 'MINT EXCHANGE', 0, 2.49, z + 0.39, 3.43);
}

export function makeArena(scene: THREE.Scene, arena: Street | Vault, cast: readonly Viber[]) {
  const model = new THREE.Group();
  const theme = arena.id === 'market' ? '#244641' : '#45635b';
  bevel(model, mat(theme), 0, -0.43, -0.48, arena.width + 0.65, 0.61, arena.depth + 1.63);
  bevel(model, ink, 0, -0.61, -0.46, arena.width + 0.98, 0.20, arena.depth + 1.88);
  box(model, ink, 0, -0.07, 0, arena.width, 0.08, arena.depth);
  const signals = arena.id === 'market' ? buildMarket(model, arena) : [];
  if (arena.id === 'vault') buildVault(model, arena);
  const pads = arena.homes.map((home, seat) => {
    const base = mat(cast[seat].color, 0.1, 0.47);
    part(model, latheGeo, lining, home.x, 0.033, home.z, HOME_RADIUS, 0.079, HOME_RADIUS);
    part(model, latheGeo, base, home.x, 0.058, home.z, HOME_RADIUS * 0.82, 0.043, HOME_RADIUS * 0.82);
    const halo = ring(cast[seat].color, HOME_RADIUS, 0.075);
    halo.position.set(home.x, 0.089, home.z);
    scene.add(halo);
    return halo.material as THREE.MeshBasicMaterial;
  });
  for (const signal of signals) {
    signal.removeFromParent();
    scene.add(signal);
  }
  batchMeshes(model, scene);
  return { signals, pads };
}

const carPaints = [mat('#cf644b', 0, 0.4, 0.17), mat('#338977', 0, 0.34, 0.16), mat('#d9a350', 0, 0.48, 0.12)];
const glass = mat('#82b6b1', 0.13, 0.25, 0.14);

export function makeCar(color: number): THREE.Group {
  const parts = new THREE.Group();
  const car = new THREE.Group();
  const paint = carPaints[color % carPaints.length];
  bevel(parts, ink, 0, 0.19, 0, 2.63, 0.2, 1.08);
  bevel(parts, paint, 0, 0.43, 0, 2.54, 0.49, 1.09);
  bevel(parts, metal, -0.36, 0.79, 0, 1.35, 0.39, 1.0);
  bevel(parts, paint, -0.46, 1.027, 0, 1.34, 0.125, 0.99);
  bevel(parts, glass, 0.313, 0.798, 0, 0.115, 0.31, 0.87).rotation.z = 0.19;
  for (const z of [-0.51, 0.51]) {
    bevel(parts, glass, -0.34, 0.82, z, 0.88, 0.246, 0.039);
    box(parts, metal, -0.37, 0.82, z * 1.08, 0.07, 0.268, 0.025);
    bevel(parts, glow, 1.285, 0.447, z * 0.77, 0.046, 0.141, 0.235);
    for (const x of [-0.83, 0.81]) {
      part(parts, tubeGeo, rubber, x, 0.216, z, 0.208, 0.215, 0.208).rotation.x = Math.PI / 2;
      part(parts, tubeGeo, metal, x, 0.216, z * 1.22, 0.102, 0.041, 0.102).rotation.x = Math.PI / 2;
    }
  }
  bevel(parts, metal, 1.302, 0.261, 0, 0.076, 0.141, 0.96);
  batchMeshes(parts, car);
  return car;
}
