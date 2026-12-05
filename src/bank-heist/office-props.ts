import * as THREE from 'three';
import { batchMeshes, bevel, box, latheGeo, mat, part, round, tubeGeo } from '../scene-parts.ts';
import { DESK, PRINTER, ROLLING_CHAIR } from './arena.ts';
import type { OfficeSurfaces } from './office-surfaces.ts';

const rubber = mat('#272b2d', 0, 0.88);
const steel = mat('#748784', 0, 0.43, 0.42);
const enamel = mat('#354b48', 0, 0.48, 0.12);
const cream = mat('#d2cbb7', 0, 0.4);
const ivory = mat('#ede3cb', 0, 0.35);
const brass = mat('#c29a5c', 0, 0.39, 0.32);
const walnut = mat('#633b2a', 0, 0.57);
const edge = mat('#a06b42', 0, 0.49);
const lining = mat('#49352d', 0, 0.84);
const litGreen = mat('#80bb93', 0.4, 0.33);
const litAmber = mat('#f0bc6e', 0.55, 0.42);
const greenShade = mat('#457863', 0, 0.32);
const plane = new THREE.PlaneGeometry();

export function sculptPrinter(target: THREE.Group, indicators: THREE.Object3D, x: number, z: number,
  surfaces?: OfficeSurfaces) {
  const base = new THREE.Group();
  base.position.set(x, 0, z);
  target.add(base);
  bevel(base, enamel, 0, 0.464, -0.182, PRINTER.width - 0.19, 0.59, 0.571);
  bevel(base, steel, 0, 0.133, -0.06, PRINTER.width - 0.20, 0.09, 0.73);
  bevel(base, rubber, 0, 0.461, 0.217, 1.05, 0.33, 0.22);
  for (const side of [-1, 1]) {
    const outer = side * 0.67;
    for (const depth of [-0.34, 0.31]) {
      bevel(base, rubber, outer, 0.07, depth, 0.155, 0.13, 0.17);
    }
    round(base, cream, outer, 0.389, -0.024, 0.26, 0.552, 0.896);
    bevel(base, steel, outer, 0.371, 0.438, 0.15, 0.33, 0.03);
    for (let vent = 0; vent < 5; vent++) {
      const y = 0.27 + vent * 0.045;
      box(base, rubber, outer, y, 0.457, 0.083, 0.012, 0.018);
      box(base, rubber, side * 0.801, y, 0.104, 0.012, 0.018, 0.37);
    }
    round(base, steel, side * 0.45, 0.696, 0.501, 0.067, 0.118, 0.646);
  }
  // Leave the output throat open so the live folder can visibly feed into the tray.
  bevel(base, enamel, 0, 0.612, 0.524, 0.976, 0.091, 0.664);
  bevel(base, lining, 0, 0.664, 0.524, 0.837, 0.013, 0.58);
  bevel(base, brass, 0, 0.651, 0.857, 0.96, 0.035, 0.039);
  const roller = part(base, tubeGeo, rubber, 0, 0.796, 0.262, 0.037, 0.806, 0.037);
  roller.rotation.z = Math.PI / 2;
  round(base, cream, 0, 0.971, -0.099, 1.60, 0.299, 0.746);
  round(base, ivory, 0, 1.122, -0.14, 1.59, 0.106, 0.662);
  bevel(base, steel, 0, 0.878, 0.292, 1.22, 0.033, 0.041);
  const hopper = new THREE.Group();
  hopper.position.set(-0.18, 1.166, -0.205);
  hopper.rotation.x = 0.31;
  base.add(hopper);
  round(hopper, enamel, 0, 0.04, -0.027, 0.97, 0.111, 0.397);
  bevel(hopper, ivory, 0, 0.111, -0.03, 0.786, 0.061, 0.285);
  for (const side of [-1, 1]) {
    round(hopper, steel, side * 0.421, 0.119, -0.018, 0.076, 0.081, 0.315);
  }
  box(base, lining, 0, 0.961, 0.277, 0.83, 0.016, 0.014);
  const console = new THREE.Group();
  console.position.set(0.552, 1.107, 0.143);
  console.rotation.x = 0.38;
  base.add(console);
  round(console, enamel, 0, 0.027, 0, 0.317, 0.103, 0.281);
  bevel(console, rubber, 0, 0.08, -0.044, 0.237, 0.025, 0.091);
  box(console, litGreen, 0, 0.096, -0.044, 0.188, 0.012, 0.044);
  for (const dx of [-0.079, 0, 0.079]) {
    round(console, dx ? ivory : brass, dx, 0.084, 0.059, 0.046, 0.039, 0.041);
  }
  const lamp = round(indicators, litGreen.clone(), x + 0.629, 0.955, z + 0.294, 0.09, 0.044, 0.043);
  surfaces?.apply(base, [[enamel, 'paint'], [cream, 'paint'], [ivory, 'paint'], [steel, 'metal'],
    [brass, 'metal'], [lining, 'cloth']]);
  return { lamp };
}

export function sculptDesk(target: THREE.Group, x: number, z: number, color: string, screenMaterial: THREE.Material,
  surfaces?: OfficeSurfaces) {
  const desk = new THREE.Group();
  desk.position.set(x, 0, z);
  target.add(desk);
  const tray = mat(color, 0, 0.51).clone();

  for (const side of [-1, 1]) {
    const frameX = side * (DESK.width / 2 - 0.10);
    for (const dz of [-0.452, 0.451]) {
      round(desk, enamel, frameX, 0.327, dz, 0.117, 0.629, 0.113);
      bevel(desk, brass, frameX, 0.058, dz, 0.128, 0.074, 0.128);
    }
    bevel(desk, enamel, frameX, 0.125, 0, 0.091, 0.066, 0.923);
    round(desk, walnut, side * 0.792, 0.646, 0, 0.616, 0.133, DESK.depth);
    bevel(desk, edge, side * 0.792, 0.722, 0, 0.61, 0.042, DESK.depth - 0.01);
  }
  round(desk, walnut, 0, 0.645, 0.359, 1.03, 0.134, 0.38);
  bevel(desk, edge, 0, 0.722, 0.360, 1.035, 0.042, 0.372);
  bevel(desk, enamel, 0, 0.323, 0.431, 1.92, 0.085, 0.09);
  round(desk, enamel, -0.734, 0.343, 0.001, 0.484, 0.496, 0.81);
  for (const y of [0.229, 0.447]) {
    bevel(desk, walnut, -0.738, y, 0.426, 0.443, 0.178, 0.069);
    bevel(desk, brass, -0.734, y + 0.016, 0.479, 0.19, 0.039, 0.052);
  }
  // Filing remains at z - 0.43 and y = 0.45, inside the open tray.
  round(desk, tray, 0, 0.369, -0.348, 0.917, 0.093, 0.440);
  bevel(desk, lining, 0, 0.422, -0.353, 0.756, 0.012, 0.357);
  for (const side of [-1, 1]) {
    round(desk, tray, side * 0.432, 0.45, -0.338, 0.066, 0.153, 0.464);
    bevel(desk, brass, side * 0.431, 0.529, -0.330, 0.044, 0.022, 0.371);
  }
  round(desk, tray, 0, 0.431, -0.556, 0.92, 0.093, 0.070);
  bevel(desk, brass, 0, 0.476, -0.570, 0.40, 0.022, 0.041);
  bevel(desk, tray, 0, 0.637, 0.554, 0.90, 0.075, 0.035);
  bevel(desk, brass, 0, 0.64, 0.577, 0.32, 0.032, 0.023);

  round(desk, enamel, 0.633, 0.77, 0.028, 0.499, 0.08, 0.456);
  const crt = new THREE.Group();
  crt.position.set(0.632, 1.096, 0.033);
  crt.rotation.set(-0.10, 0.10, 0, 'YXZ');
  desk.add(crt);
  round(crt, cream, 0, 0.014, -0.084, 0.744, 0.568, 0.629);
  round(crt, ivory, 0, 0, 0.225, 0.759, 0.59, 0.197);
  round(crt, rubber, 0, 0.026, 0.323, 0.59, 0.393, 0.057);
  const screen = part(crt, plane, screenMaterial, 0, 0.026, 0.353, 0.532, 0.343, 1);
  screen.castShadow = screen.receiveShadow = false;
  for (let vent = 0; vent < 6; vent++) {
    box(crt, enamel, (vent - 2.5) * 0.072, 0.297, -0.107, 0.044, 0.014, 0.21);
  }
  round(crt, litGreen, 0.239, -0.224, 0.325, 0.047, 0.026, 0.016);

  round(desk, steel, -0.76, 0.775, 0.197, 0.324, 0.067, 0.27);
  part(desk, latheGeo, brass, -0.76, 0.936, 0.197, 0.028, 0.31, 0.028);
  round(desk, litAmber, -0.76, 1.078, 0.196, 0.311, 0.039, 0.182);
  round(desk, greenShade, -0.76, 1.139, 0.186, 0.354, 0.127, 0.229);
  for (const offset of [-0.173, 0.173]) {
    round(desk, brass, -0.76 + offset, 1.107, 0.189, 0.034, 0.096, 0.208);
  }
  bevel(desk, lining, -0.783, 0.765, -0.241, 0.415, 0.036, 0.422);
  bevel(desk, ivory, -0.783, 0.797, -0.221, 0.34, 0.038, 0.322);
  round(desk, cream, 0.761, 0.769, -0.351, 0.421, 0.056, 0.241);
  for (let row = 0; row < 3; row++) for (let key = 0; key < 5; key++) {
    bevel(desk, key === 4 && row === 2 ? brass : ivory, 0.761 + (key - 2) * 0.074,
      0.808, -0.418 + row * 0.066, 0.058, 0.031, 0.051);
  }
  surfaces?.apply(desk, [[enamel, 'paint'], [cream, 'paint'], [ivory, 'paint'], [steel, 'metal'],
    [brass, 'metal'], [lining, 'cloth'], [edge, 'wood'], [walnut, 'wood'], [greenShade, 'paint']]);
  return { screen, tray };
}

function wheel(target: THREE.Group, name: string, x: number, z: number, radius: number, width: number) {
  const axle = new THREE.Group();
  axle.name = name;
  axle.position.set(x, radius, z);
  target.add(axle);
  const parts = new THREE.Group();
  part(parts, tubeGeo, rubber, 0, 0, 0, radius, width, radius).rotation.z = Math.PI / 2;
  part(parts, tubeGeo, steel, 0, 0, 0, radius * 0.70, width + 0.014, radius * 0.70).rotation.z = Math.PI / 2;
  part(parts, tubeGeo, enamel, 0, 0, 0, radius * 0.28, width + 0.024, radius * 0.28).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) for (let lug = 0; lug < 3; lug++) {
    const angle = lug * Math.PI * 2 / 3;
    box(parts, brass, side * (width / 2 + 0.01), Math.cos(angle) * radius * 0.48,
      Math.sin(angle) * radius * 0.48, 0.008, radius * 0.16, radius * 0.16);
  }
  batchMeshes(parts, axle);
}

function vehicleShadow(target: THREE.Group, contact: THREE.Texture, width: number, length: number) {
  const shade = new THREE.MeshBasicMaterial({ map: contact, transparent: true, depthWrite: false, opacity: 0.88 });
  const shadow = part(target, plane, shade, 0, 0.035, 0, width, length, 1);
  shadow.rotation.x = -Math.PI / 2;
  shadow.castShadow = shadow.receiveShadow = false;
}

export function sculptChair(contact: THREE.Texture, radius: number, surfaces?: OfficeSurfaces) {
  const parts = new THREE.Group();
  const chair = new THREE.Group();
  const fabric = mat('#8e4d3c', 0, 0.84);
  const welt = mat('#cfad82', 0, 0.63);
  const { halfWidth, halfLength } = ROLLING_CHAIR;
  part(parts, latheGeo, rubber, 0, 0.26, 0.011, 0.109, 0.30, 0.109);
  part(parts, tubeGeo, steel, 0, 0.381, 0.011, 0.061, 0.148, 0.061);
  for (const [x, z] of [[0, halfLength - radius], [-0.431, 0.201], [0.431, 0.201], [-0.268, -0.617], [0.268, -0.617]]) {
    const span = Math.hypot(x, z);
    round(parts, steel, x / 2, 0.135, z / 2, 0.104, 0.072, span + 0.045).rotation.y = Math.atan2(x, z);
    round(parts, rubber, x, 0.117, z, 0.109, 0.087, 0.139);
    wheel(chair, 'chair-wheel', x, z, radius, 0.108);
  }
  round(parts, rubber, 0, 0.44, 0.063, 0.955, 0.092, 0.84);
  round(parts, welt, 0, 0.486, 0.076, 0.946, 0.082, 0.822);
  round(parts, fabric, 0, 0.524, 0.074, 0.925, 0.107, 0.805);
  const back = new THREE.Group();
  back.position.set(0, 0.806, -0.458);
  back.rotation.x = -0.16;
  parts.add(back);
  round(back, rubber, 0, 0.02, -0.028, 0.99, 0.486, 0.159);
  round(back, welt, 0, 0.023, 0.033, 0.95, 0.463, 0.146);
  round(back, fabric, 0, 0.092, 0.091, 0.898, 0.285, 0.124);
  round(back, fabric, 0, -0.100, 0.103, 0.886, 0.13, 0.123);
  bevel(back, steel, 0, -0.105, -0.114, 0.36, 0.064, 0.029);
  for (const side of [-1, 1]) {
    const arm = side * (halfWidth - 0.065);
    bevel(parts, steel, arm, 0.609, -0.097, 0.063, 0.283, 0.083).rotation.x = 0.23;
    round(parts, rubber, arm, 0.738, 0.019, 0.126, 0.073, 0.42);
    bevel(back, rubber, side * 0.396, 0.01, -0.122, 0.057, 0.325, 0.048);
    part(parts, tubeGeo, steel, side * 0.281, 0.394, 0.025, 0.048, 0.102, 0.048).rotation.z = Math.PI / 2;
  }
  surfaces?.apply(parts, [[steel, 'metal'], [fabric, 'cloth'], [welt, 'cloth']]);
  batchMeshes(parts, chair);
  vehicleShadow(chair, contact, 1.63, 2.05);
  return chair;
}

export function sculptTrolley(lane: number, halfLength: number, halfWidth: number, contact: THREE.Texture, radius: number,
  surfaces?: OfficeSurfaces) {
  const cart = new THREE.Group();
  const parts = new THREE.Group();
  const paint = mat(lane === 0 ? '#92492f' : '#387a76', 0, 0.34, 0.19);
  const width = 2 * halfWidth;
  const length = 2 * halfLength;
  // Keep the bumper on the swept collision rectangle, with the deck raised above it.
  bevel(parts, rubber, 0, 0.356, 0, width, 0.143, length);
  bevel(parts, paint, 0, 0.423, 0, width - 0.11, 0.114, length - 0.14);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const z = end * (halfLength - 0.324);
      const x = side * (halfWidth - 0.115);
      round(parts, steel, x, 0.327, z, 0.166, 0.196, 0.255);
      wheel(cart, 'trolley-wheel', x, z, radius, 0.174);
      bevel(parts, paint, x, 0.504, z - end * 0.14, 0.143, 0.216, 0.15);
    }
    bevel(parts, brass, side * (halfWidth - 0.044), 0.422, 0, 0.026, 0.044, length - 0.32);
    round(parts, steel, side * (halfWidth - 0.159), 0.797, -halfLength + 0.24, 0.066, 0.446, 0.065);
    bevel(parts, litAmber, side * (halfWidth - 0.118), 0.409, halfLength - 0.043, 0.132, 0.05, 0.06);
  }
  round(parts, rubber, 0, 1.012, -halfLength + 0.24, width - 0.25, 0.077, 0.082);
  round(parts, walnut, 0, 0.602, 0.002, width - 0.13, 0.092, length - 0.31);
  bevel(parts, edge, 0, 0.652, 0.002, width - 0.19, 0.036, length - 0.39);
  for (const [index, [z, size, height]] of [[-0.91, 0.98, 0.328], [0.115, 0.883, 0.212], [1.106, 0.85, 0.27]].entries()) {
    const x = index === 1 ? 0.075 : -0.038;
    const top = 0.669 + height;
    const crate = index === 1 ? enamel : cream;
    round(parts, crate, x, top - height / 2, z, width - 0.39, height, size);
    round(parts, index === 1 ? paint : ivory, x, top, z, width - 0.33, 0.063, size + 0.041);
    bevel(parts, index === 1 ? steel : lining, x + 0.22, top + 0.033, z, 0.059, 0.024, size + 0.038);
    for (const side of [-1, 1]) {
      const face = x + side * (width - 0.39) / 2;
      bevel(parts, rubber, face, top - 0.102, z, 0.033, 0.077, size * 0.41);
      bevel(parts, steel, face + side * 0.022, top - 0.085, z, 0.021, 0.037, size * 0.33);
    }
    bevel(parts, brass, x, top + 0.035, z - 0.145, 0.21, 0.019, 0.134);
  }
  surfaces?.apply(parts, [[paint, 'paint'], [cream, 'paint'], [ivory, 'paint'], [steel, 'metal'],
    [brass, 'metal'], [lining, 'cloth'], [edge, 'wood'], [walnut, 'wood']]);
  batchMeshes(parts, cart);
  vehicleShadow(cart, contact, width + 0.75, length + 0.84);
  return cart;
}
