import * as THREE from 'three';
import { HALF_DEPTH, HALF_WIDTH } from './simulation.ts';
import { ballGeo, batchMeshes, bevel, box, latheGeo, mat, part, tubeGeo } from './scene-parts.ts';

const floor = new THREE.MeshStandardMaterial({ color: '#754f48', roughness: .90 });
const wallBase = mat('#3b2a36', 0, .81);
const wallTiles = ['#764b50', '#714956', '#66414b', '#815452'].map(color => new THREE.MeshStandardMaterial({ color, roughness: .49 }));
const walnut = new THREE.MeshStandardMaterial({ color: '#735043', roughness: .63 });
const enamel = mat('#7b453b', 0, .40);
const lip = mat('#805045', 0, .44);
const brass = mat('#ae8056', 0, .34, .42);
const black = mat('#211a21', 0, .84);
const ember = new THREE.MeshStandardMaterial({ color: '#87523a', emissive: '#d5782b', emissiveIntensity: .24, roughness: .50 });
const element = mat('#f6a443', .44, .50);
const pastry = mat('#c9864e', 0, .56);
const dough = mat('#e5b980', 0, .60);
const stone = new THREE.MeshStandardMaterial({ color: '#d5b9a3', roughness: .56 });
const apronEnamel = mat('#4c3e59', 0, .46);
const apronInsert = mat('#675572', 0, .48);
const opal = mat('#ecc58d', .24, .56);
const sage = mat('#869485', 0, .44);

type Surface = 'terracotta' | 'glaze' | 'walnut' | 'stone';

// Low-resolution maps carry broad material detail at landscape phone scale.
function paintSurface(surface: Surface): THREE.CanvasTexture {
  const size = surface === 'terracotta' ? 256 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const pixels = context.createImageData(size, size);
  let seed = 14937563;
  const tiles = [234, 219, 235, 215, 225, 242, 220, 232, 212, 235, 225, 240, 232, 215, 240, 225];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      const noise = (seed / 0xffffffff - .5) * 9;
      const u = x / size;
      const v = y / size;
      let light;
      switch (surface) {
        case 'terracotta': {
          const edge = Math.min(x % 64, 63 - x % 64, y % 64, 63 - y % 64);
          const wear = 3 * Math.sin(u * 46 + Math.cos(v * 27)) + 4 * Math.sin(v * 34);
          light = edge === 0 ? 115 : edge === 1 ? 159 : tiles[(y >> 6) * 4 + (x >> 6)] + wear;
          break;
        }
        case 'glaze': {
          const rim = Math.exp(-Math.pow((v - .10) / .065, 2));
          light = 222 + rim * 20 + 8 * Math.sin(v * Math.PI) + 4 * Math.cos(u * 13 + v * 7);
          break;
        }
        case 'walnut': {
          const grain = v * 107 + Math.sin(u * 7.1 + v * 8.3) * .8;
          light = 222 + 12 * Math.sin(grain) + 7 * Math.cos(grain * .31);
          break;
        }
        case 'stone': {
          const ribbon = Math.sin(u * 4.1 + v * 9 + Math.cos(u * 6) * .35);
          light = 238 - 11 * Math.pow((1 + ribbon) * .5, 13) - (noise > 3.9 ? 12 : 0);
          break;
        }
      }
      const index = (y * size + x) * 4;
      pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = light + noise;
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function ovenWindow(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#231916';
  context.fillRect(0, 0, 128, 64);
  const light = context.createRadialGradient(64, 40, 2, 64, 37, 61);
  light.addColorStop(0, '#ffd098');
  light.addColorStop(.45, '#b56235');
  light.addColorStop(1, '#34221d');
  context.fillStyle = light;
  context.fillRect(0, 0, 128, 64);
  context.fillStyle = '#785033';
  context.fillRect(2, 51, 124, 2);
  context.fillStyle = '#433025';
  context.fillRect(2, 54, 124, 1);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function setSurfaceMaps(): void {
  if (floor.map) return;
  const clay = paintSurface('terracotta');
  clay.wrapS = clay.wrapT = THREE.RepeatWrapping;
  clay.repeat.set(12.5, 12.5);
  floor.map = clay;
  const glaze = paintSurface('glaze');
  for (const tile of wallTiles) tile.map = glaze;
  walnut.map = paintSurface('walnut');
  stone.map = paintSurface('stone');
  ember.map = ember.emissiveMap = ovenWindow();
}

function oven(set: THREE.Group, z: number): void {
  const front = HALF_WIDTH + .88;
  bevel(set, black, front + .90, -.85, z, 1.70, .28, 2.55);
  bevel(set, enamel, front + .78, .198, z, 1.62, 1.78, 2.60);
  bevel(set, lip, front + .76, 1.061, z, 1.68, .22, 2.67);
  bevel(set, brass, front + .73, 1.192, z, 1.60, .092, 2.53);
  bevel(set, walnut, front + .72, 1.246, z, 1.43, .084, 2.24);

  for (const vent of [-.20, .02, .24]) {
    bevel(set, black, front + .64 + vent, 1.294, z, .073, .022, 1.41);
  }

  const face = front - .03;
  bevel(set, brass, face, .154, z, .144, 1.09, 2.28);
  bevel(set, black, face - .084, .177, z, .054, .80, 2.04);
  box(set, ember, face - .116, .216, z, .022, .62, 1.82);
  box(set, black, face - .137, -.050, z, .034, .084, 1.85);
  box(set, brass, face - .142, .009, z, .028, .034, 1.80);
  box(set, element, face - .142, .484, z, .030, .036, 1.67);
  for (const zz of [z - .59, z, z + .59]) {
    part(set, latheGeo, pastry, face - .154, .098, zz, .14, .12, .191);
    part(set, ballGeo, dough, face - .181, .163, zz, .095, .059, .149);
  }
  for (const side of [-1, 1]) {
    bevel(set, black, face - .135, .718, z + side * .70, .16, .17, .15);
    bevel(set, lip, face - .149, .255, z + side * 1.131, .078, .69, .104);
  }
  bevel(set, brass, face - .210, .718, z, .154, .087, 1.72);
  for (const zz of [z - .71, z - .45, z - .19]) {
    const dial = part(set, tubeGeo, brass, face - .075, .941, zz, .075, .060, .075);
    dial.rotation.z = Math.PI / 2;
    box(set, black, face - .111, .978, zz, .01, .038, .015);
  }
  bevel(set, black, face - .07, .941, z + .61, .081, .145, .37);
  for (const offset of [-.045, .045]) box(set, opal, face - .117, .941, z + .61 + offset, .018, .047, .030);
}

function prepCounter(set: THREE.Group): void {
  const front = HALF_WIDTH + .72;
  bevel(set, black, front + .91, -.881, 0, 1.69, .22, 6.39);
  bevel(set, apronEnamel, front + .88, -.164, 0, 1.78, 1.30, 6.46);
  bevel(set, stone, front + .86, .554, 0, 1.93, .177, 6.57);
  bevel(set, brass, front - .11, .474, 0, .025, .037, 6.34);
  bevel(set, walnut, front - .101, .347, 0, .045, .095, 6.34);
  for (const z of [-2.41, -.80, .80, 2.41]) {
    bevel(set, walnut, front - .027, -.18, z, .073, 1.13, 1.48);
    bevel(set, apronInsert, front - .074, -.19, z, .082, .99, 1.38);
    bevel(set, brass, front - .137, .11, z, .08, .059, .43);
    bevel(set, black, front - .124, -.468, z, .042, .041, 1.17);
  }

  for (const [z, kind, h] of [[-2.62, sage, .30], [-2.18, dough, .22], [1.62, sage, .26], [2.02, dough, .34]] as const) {
    part(set, latheGeo, kind, front + .92, .642 + h / 2, z, .16, h, .16);
    part(set, latheGeo, brass, front + .92, .652 + h, z, .17, .04, .17);
  }

  bevel(set, walnut, front + .59, .690, .38, 1.09, .086, 1.43);
  bevel(set, lip, front + .59, .735, .38, .96, .035, 1.30);
  box(set, brass, front + .056, .733, .38, .024, .023, .40);
  const pin = part(set, tubeGeo, pastry, front + .63, .837, .47, .095, .88, .095);
  pin.rotation.x = Math.PI / 2;
  const pinAxle = part(set, tubeGeo, walnut, front + .63, .837, .47, .042, 1.20, .042);
  pinAxle.rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    bevel(set, i === 3 ? dough : stone, front + .72, .689 + i * .062, 2.14, .98, .047, .79);
  }
  bevel(set, sage, front + 1.26, .701, -.66, .38, .151, .68);
  box(set, stone, front + 1.27, .776, -.66, .33, .012, .369);
  part(set, latheGeo, walnut, front + 1.01, .688, -1.03, .235, .088, .235);
  part(set, ballGeo, dough, front + 1.01, .734, -1.03, .199, .071, .199);
  for (const [z, color] of [[-2.30, sage], [-1.65, lip]] as const) {
    part(set, latheGeo, color, front + .80, .785, z, .19, .29, .19);
    part(set, latheGeo, brass, front + .80, .952, z, .20, .048, .20);
    box(set, stone, front + .608, .798, z, .018, .11, .18);
  }
}

function utensilRail(set: THREE.Group, x: number): void {
  bevel(set, brass, x, 1.86, 0, .094, .090, 3.5);
  for (const z of [-1.61, 1.61]) bevel(set, walnut, x + .081, 1.86, z, .22, .20, .20);
  for (const [z, width] of [[-.63, .26], [0, .16], [.62, .21]]) {
    const handle = part(set, tubeGeo, brass, x - .044, 1.64, z, .028, .32, .028);
    handle.castShadow = false;
    bevel(set, stone, x - .044, 1.416, z, .070, .203, width);
  }
}

function pastryTunnel(set: THREE.Group, direction: number): void {
  const z = direction * (HALF_DEPTH + 1.37);
  for (const x of [-1.36, 1.36]) {
    bevel(set, walnut, x, -.29, z, .46, 1.48, .83);
    bevel(set, enamel, x, .85, z, .39, .86, .85);
    bevel(set, brass, x, 1.274, z, .47, .086, .94);
  }
  bevel(set, enamel, 0, 1.56, z, 3.13, .49, .95);
  bevel(set, lip, 0, 1.815, z, 3.24, .12, 1.01);
  bevel(set, brass, 0, 1.321, z - direction * .45, 3.06, .065, .13);
  bevel(set, black, 0, 1.57, z - direction * .489, 1.63, .215, .06);
  for (const x of [-1.36, 1.36]) {
    bevel(set, walnut, x, 1.885, z, .48, .04, .88);
    box(set, brass, x, .27, z - direction * .440, .21, .06, .04);
  }
  for (const x of [-.43, 0, .43]) {
    box(set, opal, x, 1.568, z - direction * .525, .17, .060, .026);
  }
}

// The play deck top sits at y = 0.04 while this set was modelled on a floor at y = -1.
// Lifting the whole set by 1.0 puts the bakery floor level with the arena.
const BASE_LIFT = 1.0;


function cornerStock(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  // The camera looks from -x, so only the far corners are on screen. Stock sits there,
  // tucked against the back wall beside the prep counter.
  for (const sx of [1]) {
    const x = sx * (HALF_WIDTH - .55);
    const z = -(HALF_DEPTH + 1.05);
    part(g, ballGeo, dough, x, .34, z, .42, .38, .42);
    part(g, ballGeo, dough, x, .57, z, .27, .23, .27);
    bevel(g, stone, x, .74, z, .14, .05, .14);
    const cx = x + sx * 1.05;
    bevel(g, walnut, cx, .29, z, .84, .56, .74);
    bevel(g, lip, cx, .58, z, .90, .06, .80);
    for (const dz of [-.19, .19]) {
      part(g, latheGeo, pastry, cx, .67, z + dz, .17, .14, .17);
      part(g, ballGeo, dough, cx, .75, z + dz, .12, .06, .12);
    }
  }
}

function wallShelf(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  const x = HALF_WIDTH + 2.56;
  for (const y of [1.16, 1.82]) {
    bevel(g, walnut, x, y, 0, .46, .07, 11.8);
    bevel(g, brass, x - .20, y - .05, 0, .07, .04, 11.6);
    for (let i = 0; i < 11; i++) {
      const z = -5.4 + i * 1.08;
      const jar = i % 3 === 0;
      part(g, latheGeo, jar ? sage : dough, x + .02, y + (jar ? .19 : .13), z, jar ? .12 : .15, jar ? .30 : .20, jar ? .12 : .15);
      part(g, latheGeo, brass, x + .02, y + (jar ? .35 : .24), z, jar ? .13 : .16, .04, jar ? .13 : .16);
    }
  }
}


function signTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 128;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#2a1a1f';
  context.fillRect(0, 0, 512, 128);
  context.strokeStyle = '#ae8056';
  context.lineWidth = 5;
  context.strokeRect(9, 9, 494, 110);
  context.fillStyle = '#e9c089';
  context.textAlign = 'center';
  context.font = 'bold 46px Georgia, serif';
  context.fillText('CREAM & BERRY', 256, 62);
  context.font = '20px Georgia, serif';
  context.fillStyle = '#c39a72';
  context.fillText('BAKERY  ·  EST. 84', 256, 96);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function floorLitter(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  let seed = 77123;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 0xffffffff;
  for (let i = 0; i < 46; i++) {
    const x = (rand() * 2 - 1) * 12.5;
    const z = (rand() * 2 - 1) * 10.5;
    if (Math.abs(x) < HALF_WIDTH + .9 && Math.abs(z) < HALF_DEPTH + .9) continue;
    const straw = i % 4 === 0 ? sage : dough;
    const bit = box(g, straw, x, .012, z, .16 + rand() * .22, .012, .035 + rand() * .03);
    bit.rotation.y = rand() * Math.PI;
  }
}

function marginProps(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  // Near side is negative x, so a bench there runs across the bottom of the frame
  // and reads as the near edge of the room.
  const bx = -(HALF_WIDTH + 3.35);
  bevel(g, walnut, bx, .30, 0, 1.30, .60, 13.2);
  bevel(g, lip, bx, .62, 0, 1.40, .07, 13.5);
  bevel(g, brass, bx, .665, 0, 1.30, .03, 13.2);
  for (const z of [-5.4, -2.7, 0, 2.7, 5.4]) {
    bevel(g, walnut, bx, .02, z, 1.10, .62, .26);
  }
  for (const [z, kind] of [[-3.9, 'sack'], [-.6, 'jug'], [2.9, 'cloth']] as const) {
    if (kind === 'sack') {
      part(g, ballGeo, dough, bx, .86, z, .40, .36, .40);
      part(g, ballGeo, dough, bx, 1.10, z, .26, .22, .26);
    } else if (kind === 'jug') {
      part(g, latheGeo, sage, bx, .86, z, .22, .44, .22);
      part(g, latheGeo, brass, bx, 1.10, z, .23, .05, .23);
    } else {
      bevel(g, lip, bx, .69, z, .46, .06, .70);
    }
  }
  // Matching bench on the other short edge so the floor is enclosed on both sides.
  const bz = HALF_DEPTH + 3.35;
  bevel(g, walnut, 0, .30, bz, 13.2, .60, 1.30);
  bevel(g, lip, 0, .62, bz, 13.5, .07, 1.40);
  bevel(g, brass, 0, .665, bz, 13.2, .03, 1.30);
  for (const x of [-5.4, -2.7, 0, 2.7, 5.4]) {
    bevel(g, walnut, x, .02, bz, .26, .62, 1.10);
  }
  for (const [x, kind] of [[-2.6, 'sack'], [1.4, 'jug']] as const) {
    if (kind === 'sack') {
      part(g, ballGeo, dough, x, .86, bz, .40, .36, .40);
      part(g, ballGeo, dough, x, 1.10, bz, .26, .22, .26);
    } else {
      part(g, latheGeo, sage, x, .86, bz, .22, .44, .22);
      part(g, latheGeo, brass, x, 1.10, bz, .23, .05, .23);
    }
  }

  // Stock bin on the far right, where the camera can see it.
  const sx = HALF_WIDTH + 2.15;
  bevel(g, walnut, sx, .40, 3.4, 1.15, .80, 1.15);
  bevel(g, brass, sx, .82, 3.4, 1.20, .06, 1.20);
  part(g, ballGeo, dough, sx, .92, 3.4, .46, .22, .46);
  bevel(g, stone, sx, 1.02, 3.4, .30, .06, .30);
}

function wallPans(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  const x = HALF_WIDTH + 2.60;
  const clock = part(g, latheGeo, brass, x, 2.12, 4.9, .34, .05, .34);
  clock.rotation.z = Math.PI / 2;
  const face = part(g, latheGeo, opal, x - .04, 2.12, 4.9, .28, .03, .28);
  face.rotation.z = Math.PI / 2;
  for (const [dz, len, tilt] of [[-.07, .20, .5], [.05, .13, 2.2]] as const) {
    const hand = box(g, black, x - .06, 2.12 + len * .3, 4.9 + dz, .02, len, .012);
    hand.rotation.x = tilt;
  }
}


function counterCat(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  const x = HALF_WIDTH + 1.62;
  const z = -2.25;
  part(g, ballGeo, black, x, .74, z, .30, .19, .19);
  part(g, ballGeo, black, x, .89, z + .23, .15, .14, .15);
  for (const dz of [-.06, .06]) {
    part(g, latheGeo, black, x + dz * .6, .99, z + .23 + dz, .045, .085, .045);
  }
  const tail = part(g, tubeGeo, black, x, .70, z - .26, .035, .34, .035);
  tail.rotation.x = Math.PI / 2.6;
  for (const dz of [-.07, .07]) {
    part(g, ballGeo, opal, x, .885, z + .30 + dz * .1, .028, .03, .028);
  }
}

function shopSign(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  // Mounted on the counter face: the wall band above it sits behind the scoreboard.
  const x = HALF_WIDTH + .56;
  bevel(g, brass, x, .90, 0, .05, .52, 2.72);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(2.58, .44),
    new THREE.MeshBasicMaterial({ map: signTexture() }),
  );
  board.position.set(x - .034, .90, 0);
  board.rotation.y = -Math.PI / 2;
  g.add(board);
}

function sideKitchen(set: THREE.Group): void {
  const g = new THREE.Group();
  g.position.y = -1;
  set.add(g);
  // The Cream court faces open floor. This wall and its ovens mirror the far kitchen
  // so both long edges of the arena read as the same room.
  const wallZ = -(HALF_DEPTH + 2.95);
  box(g, wallBase, 0, 1.62, wallZ, 18.4, 3.24, .28);
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 16; i++) {
      box(g, wallTiles[(i * 5 + row * 3) % wallTiles.length],
        (i - 7.5) * 1.07, .44 + row * .44, wallZ + .17, 1.044, .414, .042);
    }
  }
  bevel(g, walnut, 0, 3.20, wallZ + .05, 18.6, .16, .42);
  bevel(g, mat('#e6c79a', 0, .80), 0, 2.98, wallZ + .20, 17.8, .34, .06);
  bevel(g, brass, 0, 3.08, wallZ + .14, 18.4, .04, .10);
  bevel(g, walnut, 0, .10, wallZ + .10, 18.4, .14, .34);

  for (const x of [-4.3, 4.3]) {
    const z = wallZ + 1.05;
    bevel(g, black, x, -.85, z, 2.55, .28, 1.70);
    bevel(g, enamel, x, .20, z, 2.60, 1.78, 1.62);
    bevel(g, lip, x, 1.06, z, 2.67, .22, 1.68);
    bevel(g, brass, x, 1.19, z, 2.53, .09, 1.60);
    bevel(g, walnut, x, 1.25, z, 2.24, .08, 1.43);
    bevel(g, brass, x, .15, z + .78, 2.28, 1.09, .14);
    bevel(g, black, x, .18, z + .86, 2.04, .80, .05);
    box(g, ember, x, .22, z + .90, 1.82, .62, .02);
    for (const dx of [-.59, 0, .59]) {
      part(g, latheGeo, pastry, x + dx, .10, z + .92, .14, .12, .19);
    }
    for (const dx of [-.7, .7]) {
      bevel(g, black, x + dx, .72, z + .84, .15, .17, .16);
    }
  }
  for (const x of [-6.4, 6.4]) {
    part(g, latheGeo, walnut, x, .30, wallZ + 1.2, .40, .60, .40);
    part(g, ballGeo, dough, x, .66, wallZ + 1.2, .34, .18, .34);
  }
}


export function addBakerySet(scene: THREE.Scene): void {
  setSurfaceMaps();
  const staticSet = new THREE.Group();
  const tiles = part(staticSet, new THREE.PlaneGeometry(1, 1), floor, 0, -1, 0, 110, 110, 1);
  tiles.rotation.x = -Math.PI / 2;

  const back = HALF_WIDTH + 2.86;
  box(staticSet, wallBase, back, .62, 0, .28, 3.28, 30.4);
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 28; i++) {
      const z = (i - 13.5) * 1.07;
      box(staticSet, wallTiles[(i * 3 + row * 7 + Math.floor(i / 4)) % wallTiles.length],
        back - .174, .435 + row * .438, z, .042, .414, 1.044);
    }
  }
  bevel(staticSet, walnut, back - .101, 2.275, 0, .39, .16, 30.5);
  bevel(staticSet, mat('#9d76c4', 0, .80), back - .215, 2.05, 0, .06, .30, 30.2);
  bevel(staticSet, brass, back - .306, 2.154, 0, .038, .035, 30.4);
  bevel(staticSet, walnut, back - .235, .216, 0, .17, .088, 30.4);
  for (const z of [-4.78, 4.78]) {
    bevel(staticSet, black, back - .315, 1.642, z, .373, .29, 1.74);
    bevel(staticSet, brass, back - .540, 1.621, z, .128, .166, 1.59);
    bevel(staticSet, opal, back - .615, 1.620, z, .066, .103, 1.38);
    oven(staticSet, z);
  }
  prepCounter(staticSet);
  wallShelf(staticSet);
  shopSign(staticSet);
  counterCat(staticSet);
  sideKitchen(staticSet);
  floorLitter(staticSet);
  marginProps(staticSet);
  wallPans(staticSet);
  cornerStock(staticSet);
  utensilRail(staticSet, back - .285);
  // batchMeshes bakes geometry into this group's local space, so a group offset is discarded.
  // Lift the merged meshes instead, or the bakery stays a full unit below the deck.
  const before = new Set(scene.children);
  batchMeshes(staticSet, scene, [floor]);
  for (const child of scene.children) {
    if (!before.has(child)) child.position.y += BASE_LIFT;
  }
  tiles.geometry.dispose();
}

