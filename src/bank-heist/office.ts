import * as THREE from 'three';
import { ballGeo, batchMeshes, bevel, box, latheGeo, mat, part, ring, tubeGeo } from '../scene-parts.ts';
import type { Viber } from '../vibers.ts';
import skylinePreview from '../assets/closing-bell-skyline.webp?inline';
import { DESK, FILE_RADIUS, FOLDER, PICKUP_RADIUS, PRINTER, ROLLING_CHAIR } from './arena.ts';
import type { Block, Office } from './arena.ts';
import type { Rig } from '../scene-parts.ts';
import { sculptDesk, sculptPrinter } from './office-props.ts';
import { createOfficeSurfaces } from './office-surfaces.ts';
import type { OfficeSurfaces } from './office-surfaces.ts';

const walnut = mat('#633b2a', 0, 0.57);
const darkWood = mat('#37261f');
const woodEdge = mat('#a06b42', 0, 0.49);
const plaster = mat('#9c7858');
const cream = mat('#e8c89a', 0, 0.49);
const ivory = mat('#ffdeb1', 0, 0.54);
const paper = mat('#fff1ce', 0.22, 0.84);
const brass = mat('#d29e51', 0, 0.41, 0.38);
const nickel = mat('#b78045', 0, 0.43, 0.46);
const ink = mat('#221e1b');
const leather = mat('#513627');
const mint = mat('#62ad80', 0.09, 0.45);
const lampGlass = mat('#ffc47c', 1.45);
const textiles = [mat('#a24e35', 0, 0.92), mat('#516876', 0, 0.94)];
const books = [mat('#b96842'), mat('#4e7467'), mat('#d5a964'), mat('#5b3d32')];
const leaves = [mat('#426139'), mat('#73884b')];
const plane = new THREE.PlaneGeometry();
const lampShade = new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.52);

function painted(width: number, height: number, fill: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  fill(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function floorTexture(refined: boolean, polished: boolean): THREE.CanvasTexture {
  return painted(1024, 640, ctx => {
    ctx.fillStyle = refined ? '#46362b' : '#43291f';
    ctx.fillRect(0, 0, 1024, 640);
    const colors = polished ? ['#785a42', '#89694e', '#7e604b', '#85674e', '#745843', '#896c53']
      : refined ? ['#6c5241', '#725645', '#69503f', '#755949', '#705746', '#795e4e']
      : ['#67412d', '#744b33', '#67422f', '#7e5337', '#6e4731', '#815537'];
    const rowDepth = refined ? 32 : 20;
    for (let row = 0; row < 640 / rowDepth; row++) {
      const y = row * rowDepth;
      for (let left = -((row * 107) % 243), column = 0; left < 1024; left += 243, column++) {
        ctx.fillStyle = colors[(row * 11 + column * 7 + row * column) % colors.length];
        ctx.fillRect(left + 1, y + 1, 242, rowDepth - 1);
        ctx.fillStyle = refined ? '#f8ca941c' : '#f8ca9438';
        ctx.fillRect(left + 2, y + 1, 239, 1);
        for (let grain = 0; grain < 6; grain++) {
          const v = y + 2 + (grain * 7 + row) % (rowDepth - 4);
          const start = left + 2 + (row * 21 + grain * 31 + column * 17) % 88;
          ctx.strokeStyle = grain % 2 === 0 ? (refined ? '#2712091d' : '#27120935')
            : (refined ? '#fbd9a118' : '#fbd9a128');
          ctx.beginPath();
          ctx.moveTo(start, v);
          ctx.bezierCurveTo(start + 41, v - 1, left + 159, v + 1.7, left + 240 - grain * 9, v);
          ctx.stroke();
        }
      }
    }
    for (const x of [165, 396, 628, 859]) {
      for (const y of [91, 516]) {
        const pool = ctx.createRadialGradient(x, y, 4, x, y, 85);
        pool.addColorStop(0, refined ? '#ffc47822' : '#ffc47843');
        pool.addColorStop(1, '#ffc47800');
        ctx.fillStyle = pool;
        ctx.fillRect(x - 85, y - 85, 170, 170);
      }
    }
    if (polished) {
      // Broad dusk reflections taper out well before the filing area.
      ctx.save();
      ctx.filter = 'blur(5px)';
      for (let bay = 0; bay < 4; bay++) {
        const x = 85 + bay * 243;
        const reflection = ctx.createLinearGradient(x, 75, x + 235, 556);
        reflection.addColorStop(0, '#ffce8130');
        reflection.addColorStop(0.55, '#ffb7700c');
        reflection.addColorStop(1, '#ffad6b00');
        ctx.fillStyle = reflection;
        ctx.beginPath();
        ctx.moveTo(x - 30, 0);
        ctx.lineTo(x + 131, 0);
        ctx.lineTo(x + 306, 575);
        ctx.lineTo(x + 122, 575);
        ctx.fill();
      }
      ctx.restore();
      const edge = ctx.createLinearGradient(0, 0, 0, 640);
      edge.addColorStop(0, '#231b29aa');
      edge.addColorStop(0.25, '#231b2900');
      edge.addColorStop(0.8, '#231b2900');
      edge.addColorStop(1, '#261b2855');
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, 1024, 640);
    }
  });
}

function carpetTexture(refined: boolean, polished: boolean, near = false): THREE.CanvasTexture {
  return painted(1024, 96, ctx => {
    ctx.fillStyle = polished ? (near ? '#3c4d58' : '#754136') : refined ? '#79483d' : '#96452f';
    ctx.fillRect(0, 0, 1024, 96);
    for (let z = 0; z < 96; z += 2) {
      for (let x = 0; x < 1024; x += 2) {
        const stitch = (x * 19 + z * 11 + x * z) % 13;
        ctx.fillStyle = stitch < 4 ? (refined ? '#e1845c19' : '#e1845c30')
          : (refined ? '#54291d20' : '#54291d32');
        ctx.fillRect(x, z, 1, 1);
      }
    }
    ctx.strokeStyle = refined ? '#d2aa806d' : '#e8b780a3';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(6, 4, 1012, 88);
    ctx.strokeStyle = '#4f1f17';
    ctx.strokeRect(11, 8, 1002, 80);
    if (polished) {
      ctx.strokeStyle = near ? '#91ae9380' : '#d2ad8280';
      for (const z of [13, 83]) {
        for (let x = 15; x < 1008; x += 6) {
          ctx.beginPath();
          ctx.moveTo(x, z);
          ctx.lineTo(x + 2, z - 1.3);
          ctx.stroke();
        }
      }
    }
    if (!refined) {
      ctx.fillStyle = '#e6b7796d';
      for (let x = 25; x < 1000; x += 23) ctx.fillRect(x, 47, 10, 1);
    }
  });
}

function skylineTexture(): THREE.CanvasTexture {
  return painted(1024, 256, ctx => {
    const sky = ctx.createLinearGradient(0, 0, 0, 240);
    sky.addColorStop(0, '#63457f');
    sky.addColorStop(0.42, '#bf6691');
    sky.addColorStop(0.71, '#ee956e');
    sky.addColorStop(1, '#ffca83');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1024, 256);
    const dawn = ctx.createRadialGradient(723, 176, 1, 723, 176, 132);
    dawn.addColorStop(0, '#ffd996d9');
    dawn.addColorStop(1, '#ffb97400');
    ctx.fillStyle = dawn;
    ctx.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 17; i++) {
      ctx.fillStyle = i % 2 ? '#f5a37b40' : '#703c6540';
      const left = (i * 137) % 1030 - 50;
      const y = 35 + (i * 23) % 124;
      ctx.fillRect(left, y, 43 + (i * 39) % 115, 3 + i % 5);
    }
    for (let x = 0, tower = 0; x < 1024; tower++) {
      const width = 25 + (tower * 29) % 44;
      const height = 24 + (tower * 143) % 91;
      ctx.fillStyle = tower % 3 ? '#4a3249' : '#362a40';
      ctx.fillRect(x, 256 - height, width, height);
      if (tower % 3 === 0) ctx.fillRect(x + width * 0.29, 246 - height, width * 0.43, 13);
      for (let j = 9; j < width - 4; j += 8) {
        for (let y = 266 - height; y < 250; y += 11) {
          if ((j + y + tower) % 5 > 1) {
            ctx.fillStyle = (j + y) % 3 ? '#e2a65c' : '#c67564';
            ctx.fillRect(x + j, y, 3, 3);
          }
        }
      }
      x += width + 5 + tower % 8;
    }
  });
}

function displayTexture(page: 'chart' | 'filed' | 'inbox'): THREE.CanvasTexture {
  return painted(128, 72, ctx => {
    ctx.fillStyle = page === 'chart' ? '#153128' : '#204e3d';
    ctx.fillRect(0, 0, 128, 72);
    ctx.fillStyle = '#79e6a2';
    if (page === 'inbox') {
      ctx.fillStyle = '#a2fed5';
      ctx.fillRect(7, 8, 114, 56);
      ctx.fillStyle = '#163930';
      ctx.font = 'bold 31px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('INBOX', 64, 47);
    } else if (page === 'filed') {
      ctx.font = 'bold 25px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('FILED', 64, 45);
    } else {
      for (let i = 0; i < 7; i++) {
        const height = [9, 14, 10, 21, 19, 29, 38][i];
        ctx.fillRect(24 + i * 12, 52 - height, 5, height);
      }
      ctx.fillRect(22, 56, 86, 2);
    }
    ctx.fillStyle = '#071b192f';
    for (let line = 1; line < 72; line += 3) ctx.fillRect(0, line, 128, 1);
  });
}

export function makeFolder(gold = false): THREE.Group {
  const folder = new THREE.Group();
  const { width, thickness, depth } = FOLDER;
  const cover = gold ? mat('#ffb941', 0.21, 0.39, 0.29) : brass;
  const face = gold ? mat('#ffd56b', 0.30, 0.44) : paper;
  bevel(folder, cover, 0, -0.006, 0, width, thickness * 0.63, depth);
  bevel(folder, face, 0, 0.025, 0.005, width - 0.038, thickness * 0.43, depth - 0.034);
  box(folder, ivory, -0.185, 0.005, -0.216, 0.168, 0.028, 0.027);
  bevel(folder, gold ? leather : mint, 0, 0.059, -0.159, 0.19, 0.041, 0.095);
  box(folder, cream, 0, 0.05, 0.105, 0.35, 0.004, 0.009);
  box(folder, cream, -0.047, 0.049, 0.142, 0.25, 0.004, 0.007);
  return folder;
}

export function dressOfficeViber(rig: Rig): void {
  const accents = new THREE.Group();
  const stitching = mat('#89a38a', 0, 0.58);
  const glass = mat('#c9fff0', 0.15, 0.22);
  for (const side of [-1, 1]) {
    bevel(accents, glass, side * 0.203 - 0.072, 0.752, 0.457, 0.098, 0.021, 0.014);
    bevel(accents, stitching, side * 0.217, 0.119, 0.235, 0.115, 0.045, 0.021);
    box(accents, nickel, side * 0.289, 1.198, 0.369, 0.042, 0.029, 0.018);
  }
  bevel(accents, ink, 0.174, 0.279, 0.254, 0.126, 0.074, 0.033);
  bevel(accents, brass, 0.174, 0.283, 0.276, 0.079, 0.029, 0.018);
  batchMeshes(accents, rig.torso);
  for (const boot of rig.boots) for (const z of [-0.16, -0.066, 0.028, 0.122]) {
    box(boot, ink, 0, -0.119, z, 0.30, 0.022, 0.035);
  }
}

function lamp(target: THREE.Group, x: number, y: number, z: number, size = 1): void {
  part(target, latheGeo, nickel, x, y + 0.04 * size, z, 0.15 * size, 0.058 * size, 0.13 * size);
  part(target, tubeGeo, brass, x, y + 0.24 * size, z, 0.027 * size, 0.39 * size, 0.027 * size);
  part(target, lampShade, brass, x, y + 0.44 * size, z, 0.22 * size, 0.167 * size, 0.198 * size);
  part(target, latheGeo, lampGlass, x, y + 0.429 * size, z, 0.192 * size, 0.024 * size, 0.172 * size);
  part(target, ballGeo, brass, x, y + 0.618 * size, z, 0.039 * size, 0.039 * size, 0.039 * size);
}

function plant(target: THREE.Group, x: number, y: number, z: number): void {
  bevel(target, cream, x, y + 0.227, z, 0.58, 0.46, 0.58);
  bevel(target, woodEdge, x, y + 0.454, z, 0.60, 0.087, 0.61);
  box(target, darkWood, x, y + 0.503, z, 0.48, 0.02, 0.49);
  part(target, tubeGeo, leaves[0], x, y + 0.68, z, 0.032, 0.37, 0.032);
  for (let i = 0; i < 7; i++) {
    const angle = i * Math.PI * 2 / 7;
    const leaf = part(target, ballGeo, leaves[i % 2], x + 0.18 * Math.sin(angle), y + 0.80 + 0.067 * (i % 4),
      z + 0.18 * Math.cos(angle), 0.105, 0.049, 0.283);
    leaf.rotation.set(-0.67, angle, 0, 'YXZ');
  }
}

function bookStack(target: THREE.Group, x: number, y: number, z: number): void {
  for (const [index, color] of books.entries()) {
    const height = [0.38, 0.31, 0.36, 0.27][index];
    const at = x + (index - 1.5) * 0.105;
    bevel(target, color, at, y + height / 2, z, 0.099, height, 0.235);
    box(target, cream, at, y + height - 0.013, z + 0.01, 0.058, 0.011, 0.19);
    box(target, brass, at, y + 0.079, z + 0.12, 0.068, 0.016, 0.01);
  }
}

function printer(target: THREE.Group, scene: THREE.Scene, x: number, z: number, lowAngle: boolean, polished: boolean) {
  for (const dx of [-0.61, 0.61]) for (const dz of [-0.28, 0.28]) {
    part(target, tubeGeo, nickel, x + dx, 0.067, z + dz, 0.089, 0.13, 0.088);
  }
  bevel(target, darkWood, x, 0.16, z, 1.51, 0.155, 0.88);
  bevel(target, cream, x, 0.48, z - 0.02, PRINTER.width, 0.65, PRINTER.depth - 0.04);
  bevel(target, ivory, x, 0.788, z - 0.07, 1.56, 0.195, 0.79);
  bevel(target, cream, x, 0.928, z - 0.125, 1.24, 0.16, 0.61);
  box(target, leather, x, 0.875, z + 0.188, 0.86, 0.071, 0.022);
  bevel(target, ink, x, 0.511, z + 0.46, 1.00, 0.34, 0.037);
  bevel(target, leather, x, 0.378, z + 0.647, 0.98, 0.092, 0.47).rotation.x = 0.16;
  bevel(target, brass, x, 0.34, z + 0.877, 0.97, 0.075, 0.053);
  for (const dx of [-0.469, 0.469]) {
    bevel(target, woodEdge, x + dx, 0.432, z + 0.654, 0.07, 0.11, 0.455).rotation.x = 0.16;
  }
  for (let i = 0; i < 3; i++) box(target, leather, x - 0.802, 0.53 + 0.068 * i, z, 0.014, 0.024, 0.41);
  part(target, ballGeo, brass, x + 0.653, 0.649, z + 0.474, 0.063, 0.063, 0.043);
  const lamp = part(scene, ballGeo, mint.clone(), x + 0.653, 0.697, z + (lowAngle ? 0.461 : 0.404), 0.049, 0.04, 0.049);
  if (lowAngle) {
    bevel(target, nickel, x - 0.595, 0.688, z + 0.435, 0.245, 0.148, 0.045);
    for (const y of [0.653, 0.686, 0.719]) box(target, ink, x - 0.595, y, z + 0.461, 0.183, 0.012, 0.018);
    box(target, brass, x, 0.627, z + 0.473, 0.764, 0.019, 0.019);
  }
  if (polished) {
    const satin = mat('#bda789', 0, 0.42, 0.14);
    const control = mat('#394f47', 0, 0.53);
    bevel(target, satin, x, 0.881, z + 0.235, 1.36, 0.039, 0.068);
    bevel(target, satin, x, 1.013, z - 0.142, 1.11, 0.022, 0.443);
    bevel(target, paper, x, 1.032, z - 0.16, 0.81, 0.022, 0.326);
    for (const end of [-1, 1]) {
      bevel(target, ivory, x + end * 0.51, 1.034, z - 0.169, 0.062, 0.025, 0.352);
      for (const dx of [0.59, 0.66, 0.73]) box(target, leather, x + end * dx, 0.858, z - 0.15, 0.025, 0.012, 0.3);
    }
    bevel(target, control, x + 0.636, 0.756, z + 0.323, 0.224, 0.06, 0.228);
    bevel(target, mint, x + 0.635, 0.794, z + 0.297, 0.124, 0.022, 0.048);
    for (let key = 0; key < 3; key++) box(target, key ? cream : brass, x + 0.57 + key * 0.06, 0.794, z + 0.363,
      0.035, 0.022, 0.033);
    for (const nx of [-0.468, 0.468]) {
      box(target, satin, x + nx, 0.458, z + 0.631, 0.040, 0.019, 0.332).rotation.x = 0.16;
    }
    bevel(target, satin, x, 0.289, z + 0.447, 0.83, 0.062, 0.022);
  }

  const folder = makeFolder();
  folder.position.set(x, 0.453, z + 0.656);
  folder.rotation.x = 0.16;
  scene.add(folder);
  return { folder, lamp };
}

function desk(target: THREE.Group, x: number, z: number, color: string, screenMaterial: THREE.Material,
  lowAngle: boolean, movableAssignment: boolean, refined: boolean, polished: boolean) {
  const group = new THREE.Group();
  target.add(group);
  group.position.set(x, 0, z);
  group.rotation.y = Math.PI;
  const material = mat(color, 0, 0.52);
  const tray = movableAssignment ? material.clone() : material;
  bevel(group, walnut, 0, 0.5, -0.243, DESK.width, 0.14, 0.614);
  bevel(group, woodEdge, 0, 0.568, -0.243, DESK.width, 0.053, 0.614);
  for (const side of [-1, 1]) {
    bevel(group, walnut, side * 0.79, 0.5, 0.278, 0.62, 0.14, 0.544);
    bevel(group, woodEdge, side * 0.79, 0.568, 0.278, 0.62, 0.053, 0.544);
    bevel(group, walnut, side * 0.788, 0.239, -0.009, 0.578, 0.48, 1.06);
    for (const y of [0.156, 0.331]) {
      bevel(group, woodEdge, side * 0.788, y, 0.505, 0.491, 0.139, 0.048);
      part(group, ballGeo, brass, side * 0.788, y, 0.552, 0.044, 0.034, 0.043);
    }
  }
  bevel(group, darkWood, 0, 0.238, -0.381, 1.02, 0.46, 0.282);
  bevel(group, tray, 0, 0.35, 0.422, 0.96, 0.09, 0.632);
  for (const dx of [-0.454, 0.454]) bevel(group, tray, dx, 0.416, 0.422, 0.073, 0.15, 0.64);
  bevel(group, tray, 0, 0.397, 0.743, 0.96, 0.13, 0.07);
  box(group, mat('#44352b'), 0, 0.399, 0.437, 0.77, 0.008, 0.479);
  box(group, cream, 0, 0.46, 0.784, 0.38, 0.025, 0.023);
  bevel(group, cream, 0.786, 0.612, 0.21, 0.49, 0.069, 0.257);
  for (let row = 0; row < 3; row++) for (let key = 0; key < 6; key++) {
    box(group, row === 2 && key % 3 === 1 ? brass : ivory, 0.786 + (key - 2.5) * 0.068,
      0.648, 0.149 + 0.061 * row, 0.055, 0.024, 0.047);
  }
  const monitorX = lowAngle ? -0.49 : 0;
  const monitorZ = refined ? -0.25 : -0.157;
  bevel(group, cream, monitorX, lowAngle ? 0.636 : 0.668, refined ? monitorZ : -0.155, 0.54, 0.15, 0.432);
  const monitor = new THREE.Group();
  monitor.position.set(monitorX, lowAngle ? 0.854 : 0.963, monitorZ);
  if (lowAngle) monitor.rotation.set(refined ? -0.27 : -0.22, refined ? 3.23 : 2.93, 0, 'YXZ');
  else monitor.rotation.x = -0.88;
  group.add(monitor);
  bevel(monitor, cream, 0, 0, -0.029, 0.724, 0.585, 0.49);
  bevel(monitor, ivory, 0, 0.003, 0.185, 0.696, 0.536, 0.17);
  bevel(monitor, ink, 0, 0.029, 0.271, 0.535, 0.362, 0.04);
  const screen = part(monitor, plane, screenMaterial, 0, 0.031, 0.295, 0.487, 0.315, 1);
  screen.castShadow = screen.receiveShadow = false;
  part(monitor, ballGeo, mint, 0.22, -0.204, 0.271, 0.023, 0.02, 0.015);
  lamp(group, lowAngle ? 0.75 : -0.785, 0.586, refined ? -0.396 : lowAngle ? -0.30 : -0.106, refined ? 0.84 : 1);
  if (refined) {
    bevel(group, leather, 0.18, 0.605, -0.23, 0.36, 0.034, 0.38);
    box(group, brass, 0.18, 0.632, -0.32, 0.24, 0.028, 0.027);
  } else bookStack(group, lowAngle ? 0.12 : 0.744, 0.588, -0.19);
  if (lowAngle) {
    for (const side of [-1, 1]) {
      for (const y of [0.147, 0.329]) {
        bevel(group, woodEdge, side * 0.788, y, -0.548, 0.478, 0.143, 0.058);
        bevel(group, brass, side * 0.788, y + 0.01, -0.583, 0.216, 0.038, 0.036);
      }
    }
    bevel(group, tray, 0, 0.492, -0.562, 0.86, 0.115, 0.06);
    box(group, brass, 0, 0.498, -0.596, 0.37, 0.033, 0.016);
  }
  if (polished) {
    const pin = mat('#d0a96f', 0, 0.43, 0.21);
    const stitched = mat('#704a37', 0, 0.78);
    for (const side of [-1, 1]) {
      bevel(group, pin, side * 0.466, 0.481, 0.555, 0.052, 0.031, 0.328);
      box(group, leather, side * 0.534, 0.584, -0.335, 0.014, 0.029, 0.288);
      box(monitor, nickel, side * 0.296, -0.161, 0.277, 0.035, 0.031, 0.016);
    }
    bevel(group, stitched, 0.154, 0.603, -0.215, 0.37, 0.019, 0.34);
    bevel(group, cream, 0.148, 0.621, -0.221, 0.287, 0.021, 0.215);
    for (let row = 0; row < 3; row++) box(group, leather, 0.152, 0.633, -0.165 - row * 0.029,
      0.19 + (row % 2) * 0.024, 0.004, 0.009);
    bevel(group, ink, 0.315, 0.64, -0.235, 0.029, 0.025, 0.213).rotation.y = -0.21;
    for (let vent = 0; vent < 6; vent++) box(monitor, leather, -0.176 + vent * 0.068, 0.285, 0.008,
      0.022, 0.019, 0.12);
  }
  return { screen, tray };
}

function chairBell(scene: THREE.Scene, station: Block) {
  const model = new THREE.Group();
  model.position.set(station.x, 0, station.z);
  bevel(model, darkWood, 0, 0.31, 0, 0.58, 0.61, 0.58);
  bevel(model, walnut, 0, 0.58, 0, 0.63, 0.11, 0.63);
  bevel(model, woodEdge, 0, 0.65, 0, 0.66, 0.08, 0.64);
  part(model, latheGeo, ink, 0, 0.702, 0, 0.287, 0.046, 0.287);
  part(model, latheGeo, brass, 0, 0.748, 0, 0.265, 0.048, 0.265);
  part(model, lampShade, brass, 0, 0.758, 0, 0.246, 0.15, 0.246);
  const knob = part(model, ballGeo, lampGlass.clone(), 0, 0.935, 0, 0.056, 0.035, 0.056);
  const marker = ring('#ffd084', 0.50, 0.052);
  marker.position.y = 0.047;
  model.add(marker);
  scene.add(model);
  return { knob, marker };
}

function angledWalls(model: THREE.Group, sky: THREE.Material): void {
  const backWall = -6.01;
  box(model, walnut, 0, 0.563, backWall, 19.52, 1.13, 0.23);
  box(model, plaster, 0, 1.92, backWall - 0.07, 19.52, 1.65, 0.17);
  part(model, plane, sky, 0, 1.875, backWall + 0.06, 18.45, 1.52, 1);
  for (const y of [0.14, 1.063, 2.67]) bevel(model, darkWood, 0, y, backWall + 0.12, 19.52, 0.147, 0.26);
  bevel(model, woodEdge, 0, 1.168, backWall + 0.12, 19.52, 0.06, 0.37);
  for (let i = 0; i <= 12; i++) {
    const x = (i - 6) * 1.537;
    const post = i % 3 === 0;
    bevel(model, post ? walnut : darkWood, x, 1.897, backWall + 0.104, post ? 0.25 : 0.075, 1.57, post ? 0.27 : 0.13);
    if (post && i && i !== 12) lamp(model, x, 1.185, backWall + 0.3, 0.98);
  }
  for (let i = 0; i < 32; i++) {
    box(model, i % 5 ? walnut : woodEdge, (i - 15.5) * 0.602, 0.569, backWall + 0.132, 0.54, 0.69, 0.045);
  }
  for (const side of [-1, 1]) {
    for (const z of [-4.42, 4.48]) plant(model, side * 9.27, 0.016, z);
    for (const z of [-4.19, 4.14]) {
      bevel(model, darkWood, side * 9.56, 0.29, z, 0.25, 0.58, 2.74);
      bevel(model, woodEdge, side * 9.57, 0.62, z, 0.31, 0.1, 2.76);
    }
    bevel(model, walnut, side * 8.42, 0.35, -5.12, 0.92, 0.69, 0.75);
    bevel(model, woodEdge, side * 8.42, 0.72, -5.12, 0.98, 0.085, 0.82);
    for (const y of [0.23, 0.47]) {
      bevel(model, woodEdge, side * 8.42, y, -4.732, 0.79, 0.179, 0.053);
      part(model, ballGeo, brass, side * 8.42, y, -4.688, 0.047, 0.044, 0.038);
    }
    bookStack(model, side * 8.42, 0.763, -5.11);
  }
}

function overheadWalls(model: THREE.Group, arena: Office, wall: Block): void {
  const end = arena.width / 2;
  const edge = arena.depth / 2;
  const laneOpening = 2.08;
  const casing = mat('#24332b', 0, 0.65);
  const divider = mat('#685647', 0, 0.56);
  const channel = mat('#422d28', 0, 0.88);
  const sill = mat('#d5ab70', 0, 0.58, 0.14);

  box(model, channel, 0, 0.022, 0, arena.width + 1.14, 0.034, laneOpening * 2);
  for (const side of [-1, 1]) {
    // The inside edges of the rails align with the player bounds.
    bevel(model, casing, 0, 0.16, side * (edge + 0.15), arena.width + 0.7, 0.32, 0.3);
    box(model, sill, 0, 0.323, side * (edge + 0.08), arena.width + 0.68, 0.035, 0.07);
    for (const bank of [-1, 1]) {
      const z = bank * (edge + laneOpening) / 2;
      bevel(model, casing, side * (end + 0.14), 0.16, z, 0.28, 0.32, edge - laneOpening + 0.20);
      box(model, sill, side * (end + 0.06), 0.323, z, 0.075, 0.035, edge - laneOpening + 0.14);
      bevel(model, woodEdge, side * (end + 0.145), 0.22, bank * (laneOpening + 0.02), 0.35, 0.45, 0.29);
    }
    box(model, brass, side * end, 0.05, 0, 0.06, 0.035, laneOpening * 2 - 0.08);
    plant(model, side * (end + 0.30), 0.18, -edge - 0.06);
  }
  for (let i = -6; i <= 6; i++) box(model, sill, i * 0.68, 0.047, 0, 0.30, 0.013, 0.038);

  bevel(model, casing, wall.x, 0.31, wall.z, wall.width, 0.62, wall.depth);
  box(model, woodEdge, wall.x, 0.638, wall.z + wall.depth / 2 - 0.04, wall.width, 0.052, 0.09);
  for (const station of arena.printers) {
    bevel(model, divider, station.x, 0.658, wall.z, 1.46, 0.084, 0.72);
    box(model, brass, station.x, 0.705, wall.z + 0.22, 0.65, 0.028, 0.055);
  }
}

function lowAngleWalls(model: THREE.Group, arena: Office, wall: Block, sky: THREE.Material, surfaces?: OfficeSurfaces): THREE.Vector3 {
  const refined = Boolean(arena.visualTest);
  const depthPass = arena.depthPass;
  const side = arena.width / 2;
  const edge = arena.depth / 2;
  const windowFront = wall.z + wall.depth / 2;
  const roomWidth = arena.width + 0.86;
  const windowHeight = depthPass ? 2.02 : refined ? 1.47 : arena.chaos ? 1.38 : 2.22;
  const windowCenter = 0.92 + windowHeight / 2;
  const headerY = 0.98 + windowHeight;
  const casing = mat(refined ? '#2c4240' : '#283d35', 0, 0.60);
  const frame = mat(refined ? '#4e3b31' : '#463126', 0, 0.48);
  const sill = mat(refined ? '#b8956c' : '#be8d54', 0, 0.44, 0.22);
  const trackOpening = Math.max(...arena.lanes.map(lane => Math.abs(lane.z))) + 1;
  const [far, near] = arena.lanes;
  const gap = near.z - far.z;
  const midpoint = (far.z + near.z) / 2;
  // Keep a stand point inside the strip clear even when the folder turns diagonally.
  const cargoReach = Math.hypot(FOLDER.reach + FOLDER.depth / 2, FOLDER.width / 2);
  const waitingDepth = gap - 2 * (arena.traffic.halfWidth + cargoReach) - 0.04;

  bevel(model, casing, wall.x, 0.426, wall.z, roomWidth, 0.85, wall.depth);
  bevel(model, frame, wall.x, 0.894, windowFront - 0.04, roomWidth, 0.212, 0.34);
  box(model, sill, wall.x, 0.974, windowFront + 0.13, roomWidth, 0.054, 0.15);
  part(model, plane, sky, wall.x, windowCenter, windowFront - (depthPass ? 0.28 : refined ? 0.11 : 0.04),
    roomWidth, windowHeight, 1);
  bevel(model, walnut, wall.x, headerY, windowFront + 0.09, roomWidth + 0.15, refined ? 0.14 : 0.20, 0.38);
  box(model, sill, wall.x, headerY + 0.025, windowFront + 0.289, roomWidth, 0.049, 0.027);
  for (let i = 0; i <= 6; i++) {
    const x = (i - 3) * (roomWidth - 0.22) / 6;
    const upright = i % 3 ? 0.081 : 0.22;
    bevel(model, frame, x, windowCenter + 0.02, windowFront + (depthPass ? -0.065 : 0.04), upright,
      windowHeight - 0.01, depthPass ? 0.45 : 0.24);
    box(model, sill, x - upright * 0.29, windowCenter + 0.022, windowFront + 0.168, 0.023, windowHeight - 0.13, 0.018);
  }
  const panelWidth = 1.028;
  const panelSpacing = 1.11;
  const panelsPerSide = Math.floor((roomWidth - panelWidth) / (2 * panelSpacing));
  for (let i = -panelsPerSide; i <= panelsPerSide; i++) {
    const x = i * panelSpacing;
    bevel(model, casing, x, 0.458, windowFront + 0.022, panelWidth, 0.58, 0.075);
    box(model, sill, x, 0.733, windowFront + 0.069, 0.94, 0.024, 0.053);
  }
  for (const { x, z, width, depth } of arena.printerSideWalls ?? []) {
    const face = z + depth / 2;
    bevel(model, casing, x, depthPass ? 0.427 : 0.37, z, width, depthPass ? 0.854 : 0.74, depth);
    bevel(model, walnut, x, depthPass ? 0.924 : 0.785, z, width, 0.14, depth);
    box(model, sill, x, depthPass ? 0.973 : 0.806, face - 0.014, width - 0.12, 0.025, 0.028);
    for (const side of [-1, 1]) {
      const panel = x + side * width / 4;
      bevel(model, frame, panel, depthPass ? 0.48 : 0.393, face - 0.015, width / 2 - 0.14,
        depthPass ? 0.55 : 0.42, 0.045);
      box(model, brass, panel, depthPass ? 0.605 : 0.468, face + 0.016, 0.23, 0.026, 0.042);
    }
    if (refined) {
      const end = Math.sign(x);
      plant(model, x + end * width * 0.28, depthPass ? 0.994 : 0.855, z + 0.05);
      bookStack(model, x - end * width * 0.22, depthPass ? 0.997 : 0.858, z + 0.05);
    }
  }

  // The near rail is a low cutaway. The two chair lanes meet flush crossbars at the side bounds.
  bevel(model, casing, 0, refined ? 0.047 : 0.112, edge + 0.14, roomWidth, refined ? 0.09 : 0.224, 0.28);
  box(model, sill, 0, refined ? 0.097 : 0.233, edge + 0.067, roomWidth, refined ? 0.022 : 0.04, 0.09);
  if (waitingDepth > 0) {
    const waiting = surfaces ? new THREE.MeshStandardMaterial({ map: surfaces.cloth, color: '#45756b', roughness: 0.96 })
      : mat(refined ? '#39675e' : '#426756');
    box(model, waiting, 0, 0.024, midpoint, arena.width, 0.018, waitingDepth);
    for (const bank of [-1, 1]) {
      box(model, sill, 0, 0.034, midpoint + bank * (waitingDepth / 2 - 0.027), arena.width, 0.008, 0.054);
    }
  }
  for (const sign of [-1, 1]) {
    const railHeight = refined ? 0.13 : 0.233;
    const railCenter = refined ? 0.065 : 0.117;
    const x = sign * (side + 0.14);
    for (const bank of [-1, 1]) {
      const center = bank * (edge + trackOpening) / 2;
      const length = edge - trackOpening + 0.2;
      bevel(model, casing, x, railCenter, center, 0.28, railHeight, length);
      box(model, sill, x - sign * 0.073, railHeight + 0.012, center, 0.085, 0.049, length - 0.08);
    }
    for (const lane of arena.lanes) {
      bevel(model, frame, x, 0.052, lane.z, 0.32, 0.077, 1.80);
      box(model, sill, sign * side, 0.092, lane.z, 0.082, 0.031, 1.76);
    }
    if (waitingDepth > 0) {
      bevel(model, casing, x, railCenter, midpoint, 0.28, railHeight, gap - 1.75);
      box(model, sill, x - sign * 0.073, railHeight + 0.012, midpoint, 0.085, 0.049, gap - 1.85);
    }
    const pilaster = sign * (side - 0.24);
    bevel(model, frame, pilaster, windowCenter - 0.04, windowFront + 0.24, 0.42, windowHeight - 0.03, 0.37);
    lamp(model, sign * (side - 0.68), 0.986, windowFront + 0.295, 0.72);
  }
  return new THREE.Vector3(wall.x, headerY + 0.10, windowFront - 0.10);
}

function officeInterior(model: THREE.Group, scene: THREE.Scene, arena: Office, wall: Block, ground: THREE.Material[]) {
  const tile = mat(arena.depthPass ? '#393e3e' : '#3e443e', 0, 0.86);
  const joint = mat('#252b29', 0, 0.82);
  const casing = mat('#303f3b', 0, 0.52);
  const panel = mat('#465047', 0, 0.78);
  const reveal = mat('#747569', 0, 0.60);
  const steel = mat('#555956', 0, 0.53, 0.27);
  const surrounds = 42;
  const side = arena.width / 2;
  const front = arena.depth / 2 + 0.30;
  const windowRear = wall.z - 0.28;
  ground.push(tile, joint);

  // Extend the architecture beyond the gameplay bounds and the camera crop.
  part(model, plane, tile, 0, -0.008, 2.5, surrounds, 40, 1).rotation.x = -Math.PI / 2;
  for (let column = -10; column <= 10; column++) {
    box(model, joint, column * 1.85, -0.003, front + 5.3, 0.019, 0.008, 10.6);
  }
  for (let row = 1; row <= 7; row++) {
    box(model, joint, 0, -0.003, front + row * 1.42, surrounds, 0.008, 0.019);
  }
  box(model, panel, 0, 4.18, windowRear, surrounds, 8.36, 0.20);
  box(model, casing, 0, 0.5, windowRear + 0.11, surrounds, 1, 0.05);
  box(model, casing, 0, 2.57, windowRear + 0.13, surrounds, 0.22, 0.063);
  box(model, reveal, 0, 2.70, windowRear + 0.15, surrounds, 0.042, 0.075);
  box(model, casing, 0, 3.77, windowRear + 0.12, surrounds, 0.082, 0.052);
  for (let column = -6; column <= 6; column++) {
    box(model, casing, column * 2.49, 3.24, windowRear + 0.119, 0.048, 1.01, 0.047);
  }
  for (const sign of [-1, 1]) {
    const edge = sign * (side + 0.39);
    const height = arena.depthPass ? 3.17 : 2.66;
    bevel(model, casing, edge, height / 2, wall.z + 0.09, 0.49, height, 0.55);
    bevel(model, walnut, edge, height - 0.06, wall.z + 0.1, 0.60, 0.19, 0.66);
    if (arena.depthPass) {
      // Set back the hall partitions and cabinets so the gate mouths stay open.
      const outer = sign * (side + 0.61);
      for (const [z, length, height] of [[-4.49, 2.77, 1.05], [0, 1.52, 0.64], [4.59, 3.49, 0.39]]) {
        bevel(model, casing, outer, height / 2, z, 0.47, height, length);
        bevel(model, walnut, outer, height, z, 0.53, 0.081, length + 0.06);
        for (const end of [-1, 1]) {
          bevel(model, reveal, outer, height / 2, z + end * (length / 2 - 0.08), 0.486, height, 0.068);
        }
      }
      const annex = sign * (side + 2.6);
      bevel(model, casing, annex, 0.444, -5.29, 2.89, 0.83, 1.18);
      bevel(model, walnut, annex, 0.898, -5.29, 2.94, 0.09, 1.22);
      for (const dx of [-0.96, 0, 0.96]) {
        bevel(model, panel, annex + dx, 0.444, -4.678, 0.891, 0.621, 0.053);
        bevel(model, brass, annex + dx + 0.17, 0.61, -4.645, 0.18, 0.042, 0.049);
        box(model, reveal, annex + dx, 1.85, windowRear + 0.15, 0.051, 1.87, 0.08);
      }
      bookStack(model, annex - 0.64, 0.947, -5.39);
      plant(model, annex + 0.66, 0.947, -5.31);
    }
  }

  return arena.lanes.map(lane => {
    const enamel = mat(lane.direction < 0 ? '#a05843' : '#4b776b', 0, 0.44, 0.13);
    for (const sign of [-1, 1]) {
      const x = sign * (side + 0.45);
      const z = lane.z;
      const bay = sign * (side + 2.51);
      box(model, arena.depthPass ? joint : casing, bay, 0.012, z, 4.82, 0.027, 1.76);
      for (const stile of [-1, 1]) {
        const offset = z + stile * 0.94;
        bevel(model, casing, x, 0.566, offset, 0.59, 1.14, 0.29);
        bevel(model, reveal, x, 0.136, offset, 0.66, 0.264, 0.345);
        bevel(model, steel, x, 0.71, offset + 0.143, 0.35, 0.37, 0.056);
        box(model, reveal, x + sign * 0.114, 0.71, offset + 0.177, 0.037, 0.28, 0.027);
        box(model, steel, bay, 0.032, z + stile * 0.83, 4.8, 0.035, 0.105);
      }
      bevel(model, casing, x, 1.158, z, 0.64, 0.107, 2.18);
      bevel(model, enamel, x, 1.282, z, 0.69, 0.18, 2.18);
      box(model, brass, x - sign * 0.259, 1.373, z, 0.056, 0.021, 2.04);
      for (const slat of [-0.60, 0, 0.60]) {
        bevel(model, casing, x + sign * 0.056, 1.37, z + slat, 0.34, 0.044, 0.21);
        box(model, reveal, x + sign * 0.063, 1.398, z + slat, 0.27, 0.014, 0.047);
      }
      box(model, steel, x, 1.277, z + 1.075, 0.44, 0.134, 0.065);
    }
    const entry = -lane.direction * (side + 0.45);
    return bevel(scene, lampGlass.clone(), entry, 1.277, lane.z + 1.118, 0.32, 0.082, 0.039);
  });
}

function officeFinishes(model: THREE.Group, textures: THREE.Texture[]): void {
  const grain = painted(256, 128, ctx => {
    const image = ctx.createImageData(256, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
      const sample = (y * 256 + x) * 4;
      const fiber = Math.sin(y * 1.7 + Math.sin(x * 0.039) * 1.25) * 23;
      const knot = (Math.imul(x + 73, y * 3487 + 1313) >>> 14) % 29;
      image.data[sample] = image.data[sample + 1] = image.data[sample + 2] = 114 + fiber + knot;
      image.data[sample + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  });
  grain.colorSpace = THREE.NoColorSpace;
  textures.push(grain);
  const finishes = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  for (const [base, depth] of [[walnut, 0.043], [woodEdge, 0.036], [leather, 0.027], [cream, 0.013], [brass, 0.009]] as const) {
    const finish = base.clone();
    finish.bumpMap = grain;
    finish.bumpScale = depth;
    finishes.set(base, finish);
  }
  model.traverse(item => {
    if (!(item instanceof THREE.Mesh) || Array.isArray(item.material)) return;
    const finish = finishes.get(item.material);
    if (finish) item.material = finish;
  });
}

function makeTrafficPlates(scene: THREE.Scene, signals: THREE.Mesh[], textures: THREE.Texture[]) {
  function face(chair: boolean): THREE.MeshBasicMaterial {
    const texture = painted(96, 56, ctx => {
      ctx.fillStyle = '#182522';
      ctx.fillRect(0, 0, 96, 56);
      ctx.fillStyle = chair ? '#bce9f3' : '#ffcf91';
      if (chair) {
        ctx.fillRect(27, 7, 10, 25);
        ctx.fillRect(27, 27, 37, 8);
        ctx.fillRect(43, 35, 7, 9);
        ctx.fillRect(33, 43, 28, 4);
      } else {
        ctx.fillRect(15, 19, 66, 16);
        ctx.fillRect(23, 11, 20, 8);
        ctx.fillRect(46, 11, 20, 8);
        for (const x of [28, 68]) {
          ctx.beginPath();
          ctx.arc(x, 41, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    textures.push(texture);
    return new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
  }
  const table = face(false);
  const chair = face(true);
  return signals.map(signal => {
    const { x, y, z } = signal.position;
    box(scene, ink, x, y + 0.287, z - 0.052, 0.64, 0.38, 0.14);
    box(scene, brass, x, y + 0.458, z + 0.012, 0.61, 0.023, 0.045);
    const glyph = part(scene, plane, table, x, y + 0.287, z + 0.027, 0.585, 0.305, 1);
    glyph.castShadow = glyph.receiveShadow = false;
    glyph.visible = false;
    return { glyph, table, chair };
  });
}

export function makeOffice(scene: THREE.Scene, arena: Office, cast: readonly Viber[], fullLighting: boolean) {
  const model = new THREE.Group();
  const refined = Boolean(arena.visualTest);
  const polished = Boolean(arena.polished);
  const depthPass = arena.depthPass;
  const interiorWall = arena.visualTest === 'office' ? arena.serviceWall : undefined;
  const textures: THREE.Texture[] = [];
  const surfaces = arena.cameraStudy ? createOfficeSurfaces(fullLighting, textures) : undefined;
  const floor = surfaces?.floor ?? floorTexture(refined, polished);
  if (depthPass && !surfaces) {
    floor.center.set(0.5, 0.5);
    floor.rotation = Math.PI / 2;
  }
  const rug = surfaces?.lanes[0] ?? carpetTexture(refined, polished);
  const chart = displayTexture('chart');
  const filed = displayTexture('filed');
  if (!surfaces) textures.push(floor, rug);
  textures.push(chart, filed);
  const flooring = new THREE.MeshStandardMaterial({ map: floor, roughness: surfaces ? 0.56 : polished ? 0.49 : 0.63 });
  const carpet = new THREE.MeshStandardMaterial({ map: rug, roughness: 1 });
  const carpets = [carpet, carpet];
  if (polished) {
    const teal = surfaces?.lanes[1] ?? carpetTexture(refined, true, true);
    if (!surfaces) textures.push(teal);
    carpets[1] = new THREE.MeshStandardMaterial({ map: teal, roughness: 1 });
    if (fullLighting) {
      flooring.bumpMap = floor;
      flooring.bumpScale = surfaces ? 0.012 : 0.032;
      carpet.bumpMap = rug;
      carpet.bumpScale = surfaces ? 0.01 : 0.02;
      carpets[1].bumpMap = teal;
      carpets[1].bumpScale = surfaces ? 0.01 : 0.02;
    }
  }
  const idleScreen = new THREE.MeshBasicMaterial({ map: chart, toneMapped: !polished });
  const filedScreen = new THREE.MeshBasicMaterial({ map: filed, toneMapped: !polished });
  const inbox = arena.chaos ? displayTexture('inbox') : undefined;
  if (inbox) textures.push(inbox);
  const inboxScreen = inbox ? new THREE.MeshBasicMaterial({ map: inbox, toneMapped: !polished }) : idleScreen;
  const ground: THREE.Material[] = [flooring, ...carpets];

  const overhead = arena.camera === 'overhead';
  const lowAngle = arena.camera === 'low-angle';
  let windowTop: THREE.Vector3 | undefined;
  const center = arena.camera ? 0 : -0.158;
  if (!interiorWall) {
    bevel(model, darkWood, 0, -0.224, arena.camera ? 0 : -0.2, arena.width + 1.2, 0.44, arena.depth + 0.75);
    box(model, woodEdge, 0, -0.057, arena.camera ? 0 : -0.16, arena.width + 1.17, 0.13, arena.depth + 0.59);
  }
  part(model, plane, flooring, 0, 0.012, center, arena.width + 1.16, arena.depth + 0.58, 1).rotation.x = -Math.PI / 2;
  if (depthPass) {
    const rearDesk = arena.desks[0].z;
    const felt = surfaces ? new THREE.MeshStandardMaterial({ map: surfaces.felt, roughness: 0.98 })
      : mat('#303e39', 0, 0.94);
    const binding = mat('#9a7752', 0, 0.66);
    ground.push(felt, binding);
    bevel(model, felt, 0, 0.017, rearDesk - 0.897, arena.width - 0.15, 0.015, 2.86);
    for (const z of [rearDesk - 2.275, rearDesk + 0.483]) {
      box(model, binding, 0, 0.024, z, arena.width - 0.275, 0.01, 0.035);
    }
  }
  const entrances = interiorWall ? officeInterior(model, scene, arena, interiorWall, ground) : undefined;
  if (overhead && arena.serviceWall) overheadWalls(model, arena, arena.serviceWall);
  else {
    const skyline = refined ? new THREE.TextureLoader().load(skylinePreview) : skylineTexture();
    if (refined) {
      skyline.colorSpace = THREE.SRGBColorSpace;
      skyline.repeat.y = 0.44;
      skyline.offset.y = 0.15;
    }
    textures.push(skyline);
    const sky = new THREE.MeshBasicMaterial({ map: skyline });
    ground.push(sky);
    if (lowAngle && arena.serviceWall) windowTop = lowAngleWalls(model, arena, arena.serviceWall, sky, surfaces);
    else angledWalls(model, sky);
  }

  const chevron = new THREE.BufferGeometry();
  chevron.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.22, 0, -0.19, 0.19, 0, 0, 0.035, 0, 0,
    -0.22, 0, -0.19, 0.035, 0, 0, -0.22, 0, -0.107,
    -0.22, 0, 0.19, 0.035, 0, 0, 0.19, 0, 0,
    -0.22, 0, 0.19, -0.22, 0, 0.107, 0.035, 0, 0,
  ], 3));
  chevron.computeVertexNormals();
  const lanePaint = new THREE.MeshBasicMaterial({ color: surfaces ? '#d1ae83' : refined ? '#b99475' : '#d9a46e',
    side: THREE.DoubleSide });
  ground.push(lanePaint);
  const laneHeight = overhead ? 0.047 : 0.027;
  let marks = overhead ? [-3.58, -1.8, 0, 1.8, 3.58] : [-8.67, -4.4, 0, 4.4, 8.67];
  if (lowAngle) marks = [-0.94, -0.48, 0, 0.48, 0.94].map(offset => offset * arena.width / 2);
  if (refined) marks = [-0.83, 0, 0.83].map(offset => offset * arena.width / 2);
  const signals = arena.lanes.map((lane, index) => {
    part(model, plane, carpets[index], 0, laneHeight, lane.z, arena.width + 1.14, 1.75, 1).rotation.x = -Math.PI / 2;
    for (const x of marks) {
      part(model, chevron, lanePaint, x, laneHeight + 0.006, lane.z, 1, 1, 1).rotation.y = lane.direction > 0 ? 0 : Math.PI;
    }
    if (entrances) return entrances[index];
    const entry = -lane.direction * (arena.width / 2 - 0.05);
    const edge = lane.z + (arena.camera ? Math.sign(lane.z) : -lane.direction) * 0.806;
    if (refined) {
      const inset = entry + lane.direction * 0.16;
      bevel(model, ink, inset, 0.106, edge, 0.39, 0.20, 0.29);
      bevel(model, brass, inset, 0.222, edge, 0.41, 0.055, 0.31);
      return part(scene, ballGeo, lampGlass.clone(), inset, 0.262, edge, 0.146, 0.035, 0.086);
    }
    bevel(model, walnut, entry, 0.216, edge, 0.209, 0.42, 0.2);
    bevel(model, brass, entry, 0.413, edge, 0.244, 0.113, 0.235);
    return part(scene, ballGeo, lampGlass.clone(), entry, 0.497, edge, 0.091, 0.071, 0.083);
  });
  const printers = arena.printers.map((station, index) => {
    const { x, z } = arena.supplies[index];
    let stock;
    if (depthPass) {
      const { lamp } = sculptPrinter(model, scene, station.x, station.z, surfaces);
      const folder = makeFolder();
      folder.position.set(station.x, 0.71, station.z + 0.641);
      scene.add(folder);
      stock = { folder, lamp };
    } else {
      stock = printer(model, scene, station.x, station.z, lowAngle, polished);
    }
    const marker = ring('#9ae9bd', PICKUP_RADIUS, 0.045);
    marker.position.set(x, 0.042, z);
    scene.add(marker);
    return { ...stock, marker: marker.material as THREE.MeshBasicMaterial, trayZ: stock.folder.position.z };
  });
  // Keep the screen meshes outside the furniture batches so their state can change.
  const desks = arena.desks.map(({ x, z }, seat) => {
    const station = depthPass ? sculptDesk(model, x, z, cast[seat].color, idleScreen, surfaces)
      : desk(model, x, z, cast[seat].color, idleScreen, lowAngle, Boolean(arena.chaos), refined, polished);
    scene.attach(station.screen);
    return station;
  });
  const contact = refined ? painted(64, 64, ctx => {
    const falloff = ctx.createRadialGradient(32, 32, 6, 32, 32, 32);
    falloff.addColorStop(0, '#181719be');
    falloff.addColorStop(0.48, '#18171971');
    falloff.addColorStop(1, '#18171900');
    ctx.fillStyle = falloff;
    ctx.fillRect(0, 0, 64, 64);
  }) : undefined;
  if (contact) {
    textures.push(contact);
    const shade = new THREE.MeshBasicMaterial({ map: contact, opacity: depthPass ? 0.87 : 0.64,
      transparent: true, depthWrite: false });
    for (const { x, z, width, depth } of [...arena.printers, ...arena.desks]) {
      const shadow = part(scene, plane, shade, x + 0.12, 0.037, z + 0.13, width + 0.91, depth + 0.85, 1);
      shadow.rotation.x = -Math.PI / 2;
      shadow.castShadow = shadow.receiveShadow = false;
    }
  }
  const pads = arena.homes.map(({ x, z }, seat) => {
    const halo = ring(cast[seat].color, FILE_RADIUS, refined ? 0.036 : 0.061);
    halo.position.set(x, 0.042, z);
    scene.add(halo);
    return halo.material as THREE.MeshBasicMaterial;
  });

  if (surfaces) {
    surfaces.apply(model, [[walnut, 'wood'], [woodEdge, 'wood'], [brass, 'metal']]);
  } else if (polished && fullLighting) {
    officeFinishes(model, textures);
    for (const x of [-2.95, 2.36]) {
      const deskLight = new THREE.PointLight('#ffd18b', 4.5, 4, 2);
      deskLight.position.set(x, 1.85, arena.depth / 2 - 0.38);
      scene.add(deskLight);
    }
  }

  batchMeshes(model, scene, ground);
  chevron.dispose();
  const bells = arena.chaos?.bells.map(station => chairBell(scene, station)) ?? [];
  const trafficPlates = arena.mixedTraffic ? makeTrafficPlates(scene, signals, textures) : undefined;
  return {
    signals, trafficPlates, pads, printers, desks, bells, idleScreen, filedScreen, inboxScreen, textures, windowTop, contact, surfaces,
  };
}

export function makeChair(lane: number): THREE.Group {
  const parts = new THREE.Group();
  const chair = new THREE.Group();
  const fabric = textiles[lane];
  // Floor-center pivot. The seat leads along local +Z with the backrest trailing.
  part(parts, tubeGeo, ink, 0, 0.3, 0, 0.105, 0.48, 0.105);
  part(parts, latheGeo, brass, 0, 0.19, 0, 0.16, 0.096, 0.16);
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    const reach = i === 0 ? 0.743 : 0.53;
    bevel(parts, nickel, x * reach / 2, 0.195, z * reach / 2, 0.152, 0.093, reach).rotation.y = angle;
    const caster = part(parts, tubeGeo, ink, x * reach, 0.108, z * reach, 0.097, 0.14, 0.097);
    caster.rotation.set(0, angle, Math.PI / 2, 'YXZ');
  }
  bevel(parts, leather, 0, 0.435, 0.089, 0.98, 0.118, 0.91);
  bevel(parts, fabric, 0, 0.515, 0.098, 0.995, 0.181, 0.98);
  bevel(parts, nickel, 0, 0.665, -0.475, 0.22, 0.53, 0.151).rotation.x = -0.17;
  bevel(parts, fabric, 0, 0.952, -0.55, 1.071, 0.65, 0.286).rotation.x = -0.19;
  bevel(parts, fabric, 0, 1.146, -0.636, 1.025, 0.229, 0.237).rotation.x = -0.19;
  bevel(parts, woodEdge, 0, 0.764, 0.186, 0.68, 0.398, 0.686);
  bevel(parts, cream, 0, 0.96, 0.186, 0.74, 0.172, 0.74);
  box(parts, leather, 0, 1.05, 0.186, 0.148, 0.023, 0.74);
  box(parts, leather, 0, 0.827, 0.546, 0.148, 0.449, 0.029);
  bevel(parts, brass, 0, 0.836, 0.581, 0.168, 0.145, 0.06);
  box(parts, leather, 0, 0.836, 0.613, 0.109, 0.085, 0.01);
  box(parts, ivory, 0.222, 0.798, 0.547, 0.178, 0.091, 0.023);
  batchMeshes(parts, chair);
  return chair;
}

export const CHAIR_WHEEL_RADIUS = 0.083;

export function makeRollingChair(contact?: THREE.Texture): THREE.Group {
  const parts = new THREE.Group();
  const chair = new THREE.Group();
  const upholstery = mat('#946444', 0, 0.67);
  const piping = mat('#c79a64', 0, 0.52);
  const metal = mat('#a09a89', 0, 0.38, 0.45);
  const { halfLength, halfWidth } = ROLLING_CHAIR;
  part(parts, tubeGeo, metal, 0, 0.283, 0.015, 0.105, 0.35, 0.105);
  part(parts, latheGeo, ink, 0, 0.201, 0.015, 0.146, 0.10, 0.146);
  // The tallest part of the backrest fits below the gate. Casters define the leading footprint.
  for (const [index, [x, z]] of [[0, halfLength - CHAIR_WHEEL_RADIUS],
    [-0.41, 0.23], [0.41, 0.23], [-0.27, -0.56], [0.27, -0.56]].entries()) {
    const span = Math.hypot(x, z);
    bevel(parts, metal, x / 2, 0.152, z / 2, 0.133, 0.07, span).rotation.y = Math.atan2(x, z);
    bevel(parts, ink, x, 0.125, z, 0.13, 0.1, 0.126);
    const wheel = new THREE.Group();
    wheel.name = 'chair-wheel';
    wheel.position.set(x, CHAIR_WHEEL_RADIUS, z);
    chair.add(wheel);
    part(wheel, latheGeo, ink, 0, 0, 0, CHAIR_WHEEL_RADIUS, 0.113, CHAIR_WHEEL_RADIUS).rotation.z = Math.PI / 2;
    const side = index % 2 ? -1 : 1;
    box(wheel, metal, 0.058 * side, 0.032, 0.012, 0.024, 0.047, 0.035);
  }
  bevel(parts, ink, 0, 0.404, 0.083, halfWidth * 1.74, 0.114, 0.83);
  bevel(parts, upholstery, 0, 0.473, 0.098, halfWidth * 1.71, 0.113, 0.85);
  bevel(parts, metal, 0, 0.618, -0.437, 0.19, 0.37, 0.106);
  bevel(parts, piping, 0, 0.833, -0.50, 0.815, 0.444, 0.143).rotation.x = -0.13;
  bevel(parts, upholstery, 0, 0.833, -0.421, 0.735, 0.378, 0.123).rotation.x = -0.13;
  for (const sign of [-1, 1]) {
    const arm = sign * (halfWidth - 0.059);
    bevel(parts, metal, arm, 0.562, 0.002, 0.067, 0.248, 0.083);
    bevel(parts, ink, arm, 0.677, 0.049, 0.113, 0.064, 0.441);
    box(parts, piping, sign * 0.218, 0.942, -0.432, 0.011, 0.079, 0.035);
  }
  batchMeshes(parts, chair);
  if (contact) {
    const material = new THREE.MeshBasicMaterial({ map: contact, transparent: true, depthWrite: false, opacity: 0.83 });
    const shadow = part(chair, plane, material, 0, 0.031, 0, 1.65, 2.01, 1);
    shadow.rotation.x = -Math.PI / 2;
    shadow.castShadow = shadow.receiveShadow = false;
  }
  return chair;
}

export const TROLLEY_WHEEL_RADIUS = 0.198;

function refinedFileTrolley(lane: number, halfLength: number, halfWidth: number, contact: THREE.Texture,
  polished: boolean): THREE.Group {
  const parts = new THREE.Group();
  const trolley = new THREE.Group();
  const body = mat(lane === 0 ? '#954b3d' : '#357278', 0, 0.35, 0.18);
  const tire = mat('#28262a', 0, 0.83);
  const hub = mat('#9f8a77', 0, 0.34, 0.45);
  const trim = mat('#ddc29e', 0, 0.38, 0.28);
  const width = halfWidth * 2;
  const length = halfLength * 2;
  // The outer bumper remains aligned to the existing trolley collision rectangle.
  bevel(parts, ink, 0, 0.287, 0, width, 0.15, length);
  bevel(parts, body, 0, 0.407, 0, width - 0.06, 0.18, length - 0.10);
  bevel(parts, trim, 0, 0.501, 0, width - 0.13, 0.036, length - 0.16);
  bevel(parts, walnut, 0, 0.535, 0, width - 0.16, 0.047, length - 0.22);
  for (const side of [-1, 1]) {
    const edge = side * (halfWidth - 0.021);
    box(parts, trim, edge, 0.443, 0, 0.042, 0.039, length - 0.28);
    for (const end of [-1, 1]) {
      const axle = end * (halfLength - 0.40);
      const centerX = side * (halfWidth - 0.104);
      const rolling = polished ? new THREE.Group() : parts;
      const dx = polished ? centerX : 0;
      const y = polished ? 0 : 0.205;
      const z = polished ? 0 : axle;
      const wheel = part(rolling, latheGeo, tire, centerX - dx, y, z, TROLLEY_WHEEL_RADIUS, 0.166, TROLLEY_WHEEL_RADIUS);
      wheel.rotation.z = Math.PI / 2;
      const cap = part(rolling, latheGeo, hub, edge - dx, y, z, 0.108, 0.033, 0.108);
      cap.rotation.z = Math.PI / 2;
      const bolt = part(rolling, tubeGeo, ink, side * (halfWidth - 0.005) - dx, y, z, 0.040, 0.031, 0.040);
      bolt.rotation.z = Math.PI / 2;
      if (polished) {
        for (let stud = 0; stud < 3; stud++) {
          const angle = stud * Math.PI * 2 / 3;
          part(rolling, ballGeo, trim, side * 0.103, Math.cos(angle) * 0.075, Math.sin(angle) * 0.075,
            0.024, 0.021, 0.021);
        }
        bevel(parts, body, side * (halfWidth - 0.062), 0.392, axle, 0.115, 0.14, 0.50);
        const assembly = new THREE.Group();
        assembly.name = 'trolley-wheel';
        assembly.position.set(centerX, 0.205, axle);
        batchMeshes(rolling, assembly);
        trolley.add(assembly);
      }
    }
    bevel(parts, ink, side * (halfWidth - 0.165), 0.369, halfLength - 0.061, 0.23, 0.14, 0.11);
    bevel(parts, lampGlass, side * (halfWidth - 0.165), 0.374, halfLength - 0.013, 0.164, 0.051, 0.022);
    bevel(parts, trim, side * (halfWidth - 0.18), 0.67, -halfLength + 0.18, 0.057, 0.32, 0.062);
  }
  bevel(parts, leather, 0, 0.824, -halfLength + 0.18, width - 0.31, 0.065, 0.072);
  if (polished) {
    bevel(parts, trim, 0, 0.286, halfLength - 0.03, width - 0.31, 0.092, 0.051);
    bevel(parts, ink, 0, 0.304, halfLength - 0.009, width - 0.45, 0.056, 0.016);
    for (const side of [-1, 1]) {
      const x = side * (halfWidth - 0.024);
      bevel(parts, ink, x, 0.416, -0.015, 0.026, 0.123, 0.88);
      for (let slit = 0; slit < 6; slit++) box(parts, trim, x + side * 0.014, 0.42, (slit - 2.5) * 0.118,
        0.011, 0.044, 0.053);
    }
  }
  for (const [index, [z, span, h]] of [[-0.93, 1.13, 0.34], [0.29, 1.12, 0.27], [1.29, 0.66, 0.19]].entries()) {
    const top = 0.56 + h;
    bevel(parts, index === 1 ? woodEdge : mat('#89664f', 0, 0.63), 0, 0.56 + h / 2, z, width - 0.32, h, span);
    bevel(parts, trim, 0, top, z, width - 0.28, 0.065, span + 0.042);
    box(parts, leather, 0, top + 0.036, z, 0.088, 0.012, span + 0.055);
    if (polished) {
      const tab = lane === 0 ? mat('#bc7257') : mat('#79aa9d');
      bevel(parts, tab, 0.20, top + 0.034, z - span * 0.29, 0.177, 0.015, 0.114);
      bevel(parts, trim, 0, top + 0.043, z + span * 0.22, 0.12, 0.015, 0.079);
    }
    for (const side of [-1, 1]) {
      const face = side * (width / 2 - 0.16);
      box(parts, leather, face, top - 0.094, z, 0.024, 0.081, span * 0.38);
      box(parts, trim, face + side * 0.018, top - 0.091, z, 0.016, 0.043, span * 0.26);
    }
  }
  batchMeshes(parts, trolley);
  const shadow = part(trolley, plane, new THREE.MeshBasicMaterial({
    map: contact, transparent: true, depthWrite: false, opacity: 0.82,
  }), 0, 0.035, 0, width + 0.66, length + 0.77, 1);
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = shadow.receiveShadow = false;
  return trolley;
}

export function makeFileTrolley(lane: number, halfLength: number, halfWidth: number, contact?: THREE.Texture,
  polished = false): THREE.Group {
  if (contact) return refinedFileTrolley(lane, halfLength, halfWidth, contact, polished);
  const parts = new THREE.Group();
  const trolley = new THREE.Group();
  const body = textiles[lane];
  const length = halfLength * 2;
  const width = halfWidth * 2;
  // Front bumper and side trim sit against the swept traffic footprint.
  bevel(parts, ink, 0, 0.265, 0, width, 0.22, length);
  bevel(parts, body, 0, 0.47, 0, width - 0.10, 0.29, length - 0.22);
  for (const side of [-1, 1]) {
    const outside = side * (halfWidth - 0.034);
    box(parts, brass, outside, 0.454, 0, 0.065, 0.05, length - 0.19);
    for (const end of [-1, 1]) {
      const wheel = part(parts, tubeGeo, ink, side * (halfWidth - 0.12), 0.19,
        end * (halfLength - 0.37), 0.37, 0.17, 0.37);
      wheel.rotation.z = Math.PI / 2;
      const hub = part(parts, tubeGeo, nickel, side * (halfWidth - 0.027), 0.19,
        end * (halfLength - 0.37), 0.155, 0.035, 0.155);
      hub.rotation.z = Math.PI / 2;
    }
    bevel(parts, lampGlass, side * (halfWidth - 0.19), 0.424, halfLength - 0.062, 0.19, 0.13, 0.105);
  }
  const boxes = [
    { z: -length * 0.239, depth: length * 0.28, height: 0.47 },
    { z: length * 0.073, depth: length * 0.27, height: 0.38 },
    { z: length * 0.327, depth: length * 0.17, height: 0.26 },
  ];
  for (const { z, depth, height } of boxes) {
    const top = 0.61 + height;
    bevel(parts, woodEdge, 0, 0.61 + height / 2, z, width - 0.30, height, depth);
    bevel(parts, cream, 0, top, z, width - 0.25, 0.093, depth + 0.045);
    box(parts, leather, 0, top + 0.048, z, 0.13, 0.024, depth + 0.04);
    for (const side of [-1, 1]) {
      box(parts, ivory, side * (halfWidth - 0.148), top - 0.165, z, 0.027, 0.112, depth * 0.42);
    }
  }
  for (const side of [-1, 1]) {
    bevel(parts, nickel, side * (halfWidth - 0.23), 0.80, -halfLength + 0.173, 0.078, 0.46, 0.081);
  }
  bevel(parts, leather, 0, 1.026, -halfLength + 0.173, width - 0.37, 0.085, 0.09);
  batchMeshes(parts, trolley);
  return trolley;
}

export function makePaperBurst(scene: THREE.Scene): THREE.Mesh[] {
  return Array.from({ length: 6 }, () => {
    const piece = box(scene, paper, 0, 0, 0, 0.16, 0.019, 0.22);
    piece.castShadow = false;
    piece.visible = false;
    return piece;
  });
}
