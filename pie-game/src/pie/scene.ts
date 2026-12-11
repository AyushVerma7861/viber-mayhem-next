import * as THREE from 'three';
import {
  BELT_TOP_Y, CRATE_DEPTH, CRATE_HEIGHT, CRATE_WIDTH, FLOOR_Y, HALF_DEPTH, HALF_WIDTH,
  HIT_STUN_TICKS, HZ, PIE_REFILL_TICKS, RAIL_HALF_WIDTH, STEP, TEAMS,
  LAUNCH_Y, MOVE_SPEED, SHOT_RADIUS,
} from './simulation.ts';
import type { ConveyorCrate, PieEvent, PieMatch, Team, Vec } from './simulation.ts';
import type { TeamCamera } from './team-camera.ts';
import { VIBERS } from './vibers.ts';
import { makeViber } from './viber-model.ts';
import { addBakerySet, addKitchen } from './bakery-set.ts';
import { ceramicGlaze, softContact, whippedCreamStamp } from './finish-textures.ts';
import { PieSpray } from './pie-spray.ts';
import { ballGeo, batchMeshes, bevel, box, boxGeo, latheGeo, mat, part, ring, tubeGeo } from './scene-parts.ts';

// Warm, Delicious Bakery Color Palette
const creamMat = mat('#fffbee', 0.05, 0.35); // Rich white whipped cream
const crustMat = mat('#e49a51', .035, .52);
const toastedRim = mat('#b76937', .018, .53);
const sugarMat = mat('#fff0ca', .025, .48);
const steamMat = new THREE.MeshBasicMaterial({ color: '#fff0df', transparent: true, opacity: .32, depthWrite: false });
const panMat = mat('#a55b41', 0.02, 0.40, 0.25); // Copper pie tin
const jamMats = [mat('#ff9e42', 0.08, 0.38), mat('#bf82f4', 0.12, 0.40)]; // Apricot & Blackberry
const cherryMat = mat('#e8254b', 0.15, 0.35); // Glossy red glazed cherry
const woodDark = mat('#462922', 0, 0.70); // Polished walnut counters & borders
const woodLight = mat('#b1845b', 0, .66);
const ironMat = mat('#352e39', 0, 0.55, 0.35); // Cast iron frame & brackets
const brassMat = mat('#e0a552', 0.08, 0.30, 0.55); // Brushed brass rollers & trims
const goldGlow = mat('#ffc666', 0.75, 0.30); // Warm glowing indicators
const trayWell = mat('#51414a', 0, .64);
const trayInlay = mat('#30242d', 0, .59);
const trayRim = mat('#70534a', 0, .61);
const readyLight = [mat('#ffc374', .32, .43), mat('#e0b6ff', .32, .43)];
const beltRubberMat = mat('#312d38', 0, 0.85); // Moving conveyor tread
const rollerMat = mat('#d9a25b', 0.05, 0.32, 0.60); // Spinning brass rollers

// Cheerful Checkered Bakery Tiles
const tileA = mat('#e7dac7', 0, .62);

const tileTeamA = mat('#e0bb98', 0, .63);
const tileTeamB = mat('#cfb4e0', 0, .63);
const teamTrim = [mat('#cd7950', 0, .50), mat('#805884', 0, .50)];

const aimDistances = [1.25, 2.05, 2.85, 3.65, 4.45, 5.25];
const VIBER_SCALE_Y = 1.28;
const BELT_TREAD_SPACING = 0.5;
const BELT_TREAD_COUNT = Math.ceil((HALF_DEPTH * 2 + 1.45) / BELT_TREAD_SPACING);
const flightMaterials = [mat('#ffd78a', 0.46, 0.48), mat('#e5bdff', 0.46, 0.48)];

// Create a high-detail 3D pie with fluffy cream swirl and cherry
function newPie(flavor?: Team): THREE.Group {
  const model = new THREE.Group();
  const pie = new THREE.Group();
  const toppingMat = flavor === undefined ? cherryMat : jamMats[flavor];

  // Pie Tin
  part(model, latheGeo, panMat, 0, 0.015, 0, 0.38, 0.07, 0.38);
  // Baked Crust Body
  part(model, latheGeo, toastedRim, 0, .067, 0, .352, .072, .352);
  part(model, latheGeo, crustMat, 0, .102, 0, .351, .077, .351);
  // Crimped Crust Rim (12 crimps)
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    part(model, ballGeo, crustMat, Math.cos(angle) * 0.32, 0.14, Math.sin(angle) * 0.32, 0.065, 0.05, 0.065);
  }
  // Whipped Cream Swirl Mound
  part(model, ballGeo, creamMat, 0, 0.16, 0, 0.30, 0.12, 0.30);
  for (const [x, y, z, r] of [
    [0, 0.22, 0, 0.14],
    [-0.08, 0.25, -0.02, 0.09],
    [0.03, 0.30, -0.04, 0.08],
    [0.04, 0.35, -0.05, 0.06],
  ]) {
    part(model, ballGeo, creamMat, x, y, z, r, r * 0.75, r);
  }
  for (const [x, z] of [[-.17, .11], [.14, .11], [.09, -.17], [-.13, -.12]]) {
    part(model, ballGeo, sugarMat, x, .232, z, .025, .018, .025);
  }
  // Glazed cherry or team jam pearl
  part(model, ballGeo, toppingMat, 0.05, 0.385, -0.05, 0.045, 0.045, 0.045);

  batchMeshes(model, pie);
  return pie;
}

// 3D Bakery Crate with moving baked goods
type CrateItem = {
  object: THREE.Object3D; baseY: number; y: number; vy: number;
  rz: number; rzv: number; phase: number;
};

const frostingMat = mat('#ffa8b8', .12, .42);
const croissantMat = mat('#c1802f', 0, .48);
const croissantLight = mat('#e0a75c', 0, .52);
const baguetteMat = mat('#cf9450', 0, .58);
const scoreMat = mat('#a46c36', 0, .60);
const cupcakeCaseMat = mat('#f2e6d4', 0, .72);
const bouleMat = mat('#8f5327', 0, .60);
const flourMat = mat('#eed9b4', 0, .82);
const lavenderMat = mat('#8f89dd', 0, .55);
const creamEnamelMat = mat('#f7e8d1', 0, .62);
const berryFlagMat = mat('#8e5bb5', 0, .72);
const jamMat = mat('#7b3fa0', .1, .34);
const glazeMat = mat('#ff6fa0', .14, .38);
const sprinkleMat = mat('#fff0f6', 0, .5);
const bottleCreamMat = mat('#fff6e6', 0, .34);
const bottlePinkMat = mat('#f295b4', 0, .34);
const cherryRedMat = mat('#c91c3e', .08, .34);
const sleeveMat = mat('#fbf0dd', 0, .74);
const parchmentMat = mat('#e8d7b4', 0, .86);
const chocolateMat = mat('#4a2a1c', .05, .48);
const woodMid = mat('#9a6b42', 0, .66);
const woodPale = mat('#c79a6d', 0, .64);
const berryPaintMat = mat('#8c3b4a', 0, .58);
const sleevePaperMat = new THREE.MeshStandardMaterial({ map: stripedPaper(), roughness: .74 });
const crumbMat = mat('#d9a05f', 0, .58);

let stripeTexture: THREE.CanvasTexture | undefined;
function stripedPaper(): THREE.CanvasTexture {
  if (stripeTexture) return stripeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f7ecd6';
  context.fillRect(0, 0, 64, 64);
  context.fillStyle = '#d8b374';
  for (let i = 0; i < 4; i++) context.fillRect(i * 16 + 8, 0, 9, 64);
  stripeTexture = new THREE.CanvasTexture(canvas);
  stripeTexture.wrapS = stripeTexture.wrapT = THREE.RepeatWrapping;
  stripeTexture.repeat.set(3, 1);
  stripeTexture.colorSpace = THREE.SRGBColorSpace;
  return stripeTexture;
}

let swirlTop: THREE.CanvasTexture | undefined;
let swirlSide: THREE.CanvasTexture | undefined;
let swirlBump: THREE.CanvasTexture | undefined;
let swirlRough: THREE.CanvasTexture | undefined;

function swirlTopTexture(): THREE.CanvasTexture {
  if (swirlTop) return swirlTop;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const grad = c.createRadialGradient(128, 128, 8, 128, 128, 128);
  grad.addColorStop(0, '#f8dcab');
  grad.addColorStop(.28, '#efc184');
  grad.addColorStop(.52, '#d99450');
  grad.addColorStop(.78, '#b76c31');
  grad.addColorStop(.94, '#8e4a20');
  grad.addColorStop(1, '#703715');
  c.fillStyle = grad;
  c.fillRect(0, 0, 256, 256);

  // Uneven bake patches, so the surface isn't a perfect gradient.
  for (let i = 0; i < 34; i++) {
    const a = i * 2.399;
    const r = 18 + (i % 11) * 9.5;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r;
    const radius = 9 + (i % 5) * 4;
    const patch = c.createRadialGradient(x, y, 0, x, y, radius);
    patch.addColorStop(0, i % 3 === 0 ? 'rgba(255,236,190,.22)' : 'rgba(91,43,16,.16)');
    patch.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = patch;
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // Cinnamon spiral: caramelised groove, warm dough ridge, thin sugar glint.
  c.lineCap = 'round';
  for (const [color, width, inset] of [
    ['#5f2c11', 17, 0], ['#8c4a20', 11, 3], ['#d99a58', 6, 6], ['#f7e2b4', 2, 9],
  ] as const) {
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = width;
    for (let i = 0; i <= 150; i++) {
      const t = i / 150;
      const angle = t * Math.PI * 5.4;
      const r = 9 + t * 96 - inset;
      const x = 128 + Math.cos(angle) * r;
      const y = 128 + Math.sin(angle) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  }

  // Toasted freckles and irregular sugar crystals with tiny highlights.
  for (let i = 0; i < 150; i++) {
    const a = i * 2.399;
    const r = 10 + (i % 23) * 5.1;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r;
    c.fillStyle = i % 4 === 0 ? 'rgba(255,248,222,.9)' : 'rgba(112,55,20,.45)';
    c.fillRect(x, y, i % 4 === 0 ? 3 : 2, i % 4 === 0 ? 3 : 2);
  }

  swirlTop = new THREE.CanvasTexture(canvas);
  swirlTop.colorSpace = THREE.SRGBColorSpace;
  swirlTop.anisotropy = 8;
  return swirlTop;
}

function swirlSideTexture(): THREE.CanvasTexture {
  if (swirlSide) return swirlSide;
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const grad = c.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ebbb79');
  grad.addColorStop(.28, '#d59a55');
  grad.addColorStop(.62, '#b87337');
  grad.addColorStop(.86, '#965124');
  grad.addColorStop(1, '#71401c');
  c.fillStyle = grad;
  c.fillRect(0, 0, 256, 128);
  // Laminated layers with slightly wavy, uneven edges.
  for (let i = 0; i < 13; i++) {
    c.fillStyle = i % 2 === 0 ? 'rgba(255,231,183,.26)' : 'rgba(80,36,12,.20)';
    c.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const y = 6 + i * 9 + Math.sin(x * .07 + i) * 1.8;
      if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    for (let x = 256; x >= 0; x -= 8) {
      const y = 12 + i * 9 + Math.sin(x * .07 + i) * 1.8;
      c.lineTo(x, y);
    }
    c.closePath();
    c.fill();
  }
  swirlSide = new THREE.CanvasTexture(canvas);
  swirlSide.colorSpace = THREE.SRGBColorSpace;
  swirlSide.anisotropy = 8;
  return swirlSide;
}

function swirlBumpTexture(): THREE.CanvasTexture {
  if (swirlBump) return swirlBump;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#808080';
  c.fillRect(0, 0, 256, 256);
  c.lineCap = 'round';
  for (const [shade, width, inset] of [['#3a3a3a', 14, 0], ['#c8c8c8', 6, 5]] as const) {
    c.beginPath();
    c.strokeStyle = shade;
    c.lineWidth = width;
    for (let i = 0; i <= 150; i++) {
      const t = i / 150;
      const angle = t * Math.PI * 5.4;
      const r = 9 + t * 96 - inset;
      const x = 128 + Math.cos(angle) * r;
      const y = 128 + Math.sin(angle) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  }
  for (let i = 0; i < 300; i++) {
    const a = i * 2.399;
    const r = 8 + (i % 29) * 4.2;
    c.fillStyle = i % 2 ? '#9a9a9a' : '#6a6a6a';
    c.fillRect(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2, 2);
  }
  swirlBump = new THREE.CanvasTexture(canvas);
  return swirlBump;
}

function swirlRoughTexture(): THREE.CanvasTexture {
  if (swirlRough) return swirlRough;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#9a9a9a';
  c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 500; i++) {
    const a = i * 2.399;
    const r = (i % 60) * 1.9;
    c.fillStyle = i % 3 === 0 ? '#d8d8d8' : '#6e6e6e';
    c.fillRect(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 2, 2);
  }
  swirlRough = new THREE.CanvasTexture(canvas);
  return swirlRough;
}

let stakeTexture: THREE.CanvasTexture | undefined;
function stakeBoard(): THREE.CanvasTexture {
  if (stakeTexture) return stakeTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 96;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#8a5a34';
  context.fillRect(0, 0, 128, 96);
  context.fillStyle = '#f0dcb8';
  context.textAlign = 'center';
  context.font = 'bold 22px Georgia, serif';
  context.fillText('SPECIAL', 64, 40);
  context.fillText('BATCH', 64, 68);
  stakeTexture = new THREE.CanvasTexture(canvas);
  stakeTexture.colorSpace = THREE.SRGBColorSpace;
  return stakeTexture;
}

function pennant(color: THREE.Material, w: number, h: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-w, h * .42);
  shape.lineTo(-w * .72, 0);
  shape.lineTo(-w, -h * .42);
  shape.closePath();
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), color);
  mesh.material = color;
  return mesh;
}

const CRATE_TOP = (h: number) => h + .05;   // goods sit on the crate's top tray

const TRAY_LIP = .075;   // raised edge of the tray that holds the goods

function crateBody(w: number, d: number, h: number, foodType: number): THREE.Group {
  const body = new THREE.Group();
  // Solid cart body. An open frame read as a void at this camera distance.
  bevel(body, lavenderMat, 0, .045, 0, w + .04, .075, d + .04);
  box(body, ironMat, 0, .105, 0, w, .07, d);
  bevel(body, woodLight, 0, .105 + (h - .14) / 2, 0, w, h - .14, d);
  // Slat grooves and alternating plank tones on the face the camera sees.
  for (const [i, y] of [.24, .40, .56].entries()) {
    box(body, woodDark, -w / 2 - .004, y, 0, .012, .026, d - .12);
    bevel(body, i % 2 === 0 ? woodMid : woodPale, -w / 2 - .003, y + .08, 0, .014, .13, d - .14);
  }
  // Painted team band with brass studs, so the cart reads as bakery livery.
  bevel(body, berryPaintMat, -w / 2 - .007, .315, 0, .014, .085, d - .16);
  for (const z of [-.52, -.26, 0, .26, .52]) {
    part(body, ballGeo, brassMat, -w / 2 - .012, .315, z, .028, .028, .028);
  }
  // Corner posts with brass caps, top and bottom.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * (w / 2 - .045);
      const pz = sz * (d / 2 - .045);
      box(body, woodDark, px, h * .52, pz, .10, h - .12, .10);
      bevel(body, brassMat, px, h - .06, pz, .118, .07, .118);
      bevel(body, brassMat, px, .16, pz, .118, .06, .118);
    }
  }
  // Brass band around the waist, and the tray the goods sit in.
  bevel(body, brassMat, 0, h - .13, 0, w + .012, .026, d + .012);
  bevel(body, woodDark, 0, h - .02, 0, w + .03, .05, d + .03);
  bevel(body, woodLight, 0, h + .028, 0, w - .02, .055, d - .02);
  for (const sx of [-1, 1]) bevel(body, woodLight, sx * (w / 2 - .035), h + .075, 0, .07, TRAY_LIP, d - .02);
  for (const sz of [-1, 1]) bevel(body, woodLight, 0, h + .075, sz * (d / 2 - .035), w - .02, TRAY_LIP, .07);
  bevel(body, brassMat, 0, h + .108, 0, w + .02, .012, d + .02);
  // Carry handles and roller wheels.
  for (const sz of [-1, 1]) {
    box(body, ironMat, 0, h * .66, sz * (d / 2 + .006), .30, .10, .03);
    bevel(body, brassMat, 0, h * .66, sz * (d / 2 + .018), .34, .042, .012);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wheel = part(body, tubeGeo, ironMat, sx * (w / 2 - .17), .032, sz * (d / 2 - .19), .06, .05, .06);
      wheel.rotation.z = Math.PI / 2;
    }
  }
  if (foodType === 0) {
    part(body, tubeGeo, woodDark, -w * .38, h + .40, d * .34, .026, .70, .026);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(.36, .26),
      new THREE.MeshBasicMaterial({ map: stakeBoard() }));
    board.position.set(-w * .38, h + .70, d * .34 + .020);
    board.rotation.y = -Math.PI / 2;
    body.add(board);
  }
  if (foodType === 1 || foodType === 3) {
    const cream = foodType === 1;
    const px = cream ? w * .38 : -w * .38;
    const pz = -d * .38;
    part(body, tubeGeo, woodDark, px, h + .52, pz, .020, .95, .020);
    const flag = pennant(cream ? creamEnamelMat : berryFlagMat, .32, .20);
    flag.position.set(px, h + .88, pz);
    flag.rotation.y = -Math.PI / 2;
    body.add(flag);
    part(body, ballGeo, brassMat, px, h + 1.02, pz, .030, .030, .030);
  }
  return body;
}

function crateGoods(w: number, d: number, h: number, foodType: number): CrateItem[] {
  const items: CrateItem[] = [];
  const trayY = h + .054;   // just inside the tray surface, so contacts stay tight
  const bake = (group: THREE.Group): THREE.Group => {
    const merged = new THREE.Group();
    batchMeshes(group, merged);
    group.clear();
    for (const child of [...merged.children]) group.add(child);
    return group;
  };
  // Every item's geometry has its lowest point at local y = 0. Nothing is lifted:
  // a raised object casts a detached shadow and reads as floating.
  const place = (object: THREE.Object3D, x: number, z: number, phase: number) => {
    object.position.set(x, trayY, z);
    items.push({ object, baseY: trayY, y: 0, vy: 0, rz: 0, rzv: 0, phase });
  };
  // Two rows offset along z, both resting on the tray lid. From the west camera
  // z runs across the screen, so the offset rows stay visible beside each other.
  const NEAR = [-.40, 0, .40] as const;
  const FAR = [-.20, .20, -.60] as const;

  if (foodType === 0) {
    // Pain au chocolat: laminated block with two chocolate batons.
    for (const [i, [x, z]] of [...NEAR.map(z => [.30, z] as const), ...FAR.map(z => [-.30, z] as const)].entries()) {
      const g = new THREE.Group();
      bevel(g, croissantMat, 0, .085, 0, .34, .17, .235);
      bevel(g, croissantLight, 0, .172, 0, .30, .028, .195);
      for (const dz of [-.062, .062]) bevel(g, chocolateMat, 0, .186, dz, .28, .040, .058);
      bake(g);
      g.rotation.y = ((i % 3) - 1) * .08;
      place(g, x, z, i * 1.7);
    }
  } else if (foodType === 1) {
    // Baguettes: four loaves standing in striped sleeves, staggered so all read.
    const spots = [[.30, -.40], [.30, .30], [-.30, -.20], [-.30, .46]] as const;
    for (const [i, [x, z]] of spots.entries()) {
      const g = new THREE.Group();
      part(g, latheGeo, sleevePaperMat, 0, .13, 0, .125, .26, .125);
      bevel(g, brassMat, 0, .26, 0, .129, .020, .129);
      part(g, tubeGeo, baguetteMat, 0, .50, 0, .098, .42, .098);
      part(g, ballGeo, baguetteMat, 0, .715, 0, .098, .066, .098);
      for (const dy of [-.12, 0, .12]) {
        const score = box(g, scoreMat, -.088, .52 + dy, 0, .038, .096, .050);
        score.rotation.x = .55;
      }
      bake(g);
      g.rotation.z = (i % 2 ? 1 : -1) * .05;
      place(g, x, z, i * 2.1);
    }
  } else if (foodType === 2) {
    // Bottles: six in two offset rows, all seated on the tray.
    const spots = [
      [.30, -.42], [.30, 0], [.30, .42],
      [-.30, -.21], [-.30, .21], [-.30, .62],
    ] as const;
    for (const [i, [x, z]] of spots.entries()) {
      const g = new THREE.Group();
      const pink = i % 2 === 0;
      const bodyMat = pink ? bottlePinkMat : bottleCreamMat;
      const dripMat = pink ? bottleCreamMat : bottlePinkMat;
      part(g, tubeGeo, bodyMat, 0, .19, 0, .118, .38, .118);
      part(g, latheGeo, bodyMat, 0, .375, 0, .102, .05, .102);
      part(g, tubeGeo, dripMat, 0, .412, 0, .146, .055, .146);
      part(g, tubeGeo, dripMat, 0, .388, 0, .132, .030, .132);
      part(g, ballGeo, bottleCreamMat, 0, .452, 0, .086, .060, .086);
      part(g, ballGeo, cherryRedMat, 0, .512, 0, .040, .040, .040);
      part(g, tubeGeo, pink ? lavenderMat : bottlePinkMat, 0, .21, 0, .122, .090, .122);
      part(g, tubeGeo, bottleCreamMat, 0, .128, 0, .120, .032, .120);
      bake(g);
      place(g, x, z, i * 2.1);
    }
  } else {
    // Cinnamon swirls: textured laminated sides, a drawn spiral on top, sugar crystals.
    const sideMat = new THREE.MeshPhysicalMaterial({
      map: swirlSideTexture(), bumpMap: swirlBumpTexture(), bumpScale: .010,
      roughness: .78, roughnessMap: swirlRoughTexture(), clearcoat: .10, clearcoatRoughness: .62,
    });
    const topMat = new THREE.MeshPhysicalMaterial({
      map: swirlTopTexture(), bumpMap: swirlBumpTexture(), bumpScale: .022,
      roughness: .66, roughnessMap: swirlRoughTexture(), clearcoat: .22, clearcoatRoughness: .38,
    });
    const spots = [
      [.30, -.42], [.30, 0], [.30, .42],
      [-.30, -.21], [-.30, .21], [-.30, .62],
    ] as const;
    for (const [i, [x, z]] of spots.entries()) {
      const g = new THREE.Group();
      const side = new THREE.Mesh(new THREE.CylinderGeometry(.170, .152, .13, 20, 1, true), sideMat);
      side.position.y = .065;
      g.add(side);
      const top = new THREE.Mesh(new THREE.CircleGeometry(.170, 20), topMat);
      top.rotation.x = -Math.PI / 2;
      top.position.y = .131;
      g.add(top);
      for (let k = 0; k < 5; k++) {
        const a = i * 1.9 + k * 1.26;
        const r = .04 + k * .024;
        const sugar = box(g, sprinkleMat, Math.cos(a) * r, .134, Math.sin(a) * r, .018, .008, .018);
        sugar.rotation.y = a;
      }
      bake(g);
      place(g, x, z, i * 1.9);
    }
  }
  return items;
}

function createCrate(spec: ConveyorCrate): { group: THREE.Group; items: CrateItem[] } {
  const { w, d, h, foodType } = spec;
  const group = new THREE.Group();
  batchMeshes(crateBody(w, d, h, foodType), group);
  const items = crateGoods(w, d, h, foodType);
  for (const item of items) group.add(item.object);
  return { group, items };
}

let emblemTexture: THREE.CanvasTexture | undefined;
function pieEmblem(): THREE.CanvasTexture {
  if (emblemTexture) return emblemTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d')!;
  context.strokeStyle = 'rgba(255,255,255,.9)';
  context.lineWidth = 7;
  context.beginPath();
  context.arc(128, 128, 104, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 3;
  context.beginPath();
  context.arc(128, 128, 74, 0, Math.PI * 2);
  context.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    context.beginPath();
    context.moveTo(128 + Math.cos(a) * 76, 128 + Math.sin(a) * 76);
    context.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
    context.stroke();
  }
  emblemTexture = new THREE.CanvasTexture(canvas);
  return emblemTexture;
}

let blobTexture: THREE.CanvasTexture | undefined;
function softBlob(): THREE.CanvasTexture {
  if (blobTexture) return blobTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 3, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(255,255,255,.95)');
  gradient.addColorStop(.5, 'rgba(255,255,255,.32)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  blobTexture = new THREE.CanvasTexture(canvas);
  return blobTexture;
}

export class BakeryView {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly spray = new PieSpray(this.scene);
  private readonly splatTex = whippedCreamStamp();
  private readonly contact = new THREE.MeshBasicMaterial({
    map: softContact(), transparent: true, opacity: .56, depthWrite: false,
  });
  private readonly splatMat = new THREE.MeshBasicMaterial({
    map: this.splatTex, transparent: true, depthWrite: false, opacity: 0.95, side: THREE.DoubleSide,
  });

  private readonly splatPlane = new THREE.PlaneGeometry(1, 1);
  private readonly glaze = ceramicGlaze();

  // Actors & Rig Visuals
  private readonly rigs: {
    root: THREE.Group; turn: THREE.Group; torso: THREE.Group;
    boots: THREE.Object3D[]; arms: THREE.Object3D[]; shadow: THREE.Mesh; halo: THREE.Mesh;
    labelHeight: number; handPie: THREE.Group; faceCream: THREE.Group;
    gait: number; pace: number; pickupTick: number;
  }[] = [];

  // 8 Wall-mounted Pie Plates (4 Left, 4 Right)
  private readonly piePlates: {
    pie: THREE.Group; arc: THREE.Mesh; steam: THREE.Group; ready: THREE.Mesh;
  }[] = [];

  // Center Conveyor Belts & Moving Crates
  private readonly conveyorBelts: THREE.InstancedMesh[] = [];
  private readonly crateMeshes: {
    mesh: THREE.Group; items: CrateItem[]; crateId: number; stamp: THREE.Mesh; rimStamp: THREE.Mesh; stampTick: number; shakeTick: number; z: number;
    tilt: number; tiltVel: number; goodsY: number; goodsVel: number; lastZ: number;
  }[] = [];

  // Projectiles & Guide Arc
  private readonly guideDots: THREE.Mesh[] = [];
  private readonly piePool: { mesh: THREE.Group; pie: THREE.Group; streaks: THREE.Mesh[]; id: number }[] = [];
  private crateBursts = 0;
  private readonly splatDecals: { mesh: THREE.Mesh; born: number }[] = [];

  private lastRenderTime = 0;
  private readonly cameraLook = new THREE.Vector3(0, 0.88, 0);
  private readonly embers: THREE.PointLight[] = [];
  private readonly baseCameraPos = new THREE.Vector3();
  private shakeAmount = 0;
  private readonly pools: THREE.Mesh[] = [];
  private readonly kitchens: THREE.Object3D[][] = [];
  private readonly crests: THREE.Mesh[] = [];
  private readonly aimRay = new THREE.Raycaster();
  private readonly deckPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LAUNCH_Y);
  private readonly deckCorners: THREE.Vector3[] = [];
  private readonly framePoints: THREE.Vector3[] = [];
  private frameRadius = 10;

  constructor(private readonly canvas: HTMLCanvasElement, match: PieMatch, private angle: TeamCamera) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = new THREE.Color('#35282e');
    const pitch = this.angle.pitch * Math.PI / 180;
    const yaw = this.angle.yaw * Math.PI / 180;
    const reach = this.angle.dist ?? 32;
    const lateral = reach * Math.cos(pitch);
    this.camera.position.set(-lateral * Math.cos(yaw), this.cameraLook.y + reach * Math.sin(pitch), lateral * Math.sin(yaw));
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld();
    this.baseCameraPos.copy(this.camera.position);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.deckCorners.push(new THREE.Vector3(sx * (HALF_WIDTH + .42), FLOOR_Y, sz * (HALF_DEPTH + .42)));
        this.framePoints.push(new THREE.Vector3(sx * (HALF_WIDTH - .52), 2.20, sz * (HALF_DEPTH - .52)));
      }
    }
    this.framePoints.push(...this.deckCorners);
    this.frameRadius = this.framePoints.reduce((max, point) => Math.max(max, Math.hypot(point.x, point.z)), 0);

    for (const tile of [tileA, tileTeamA, tileTeamB]) {
      tile.map = this.glaze;
    }
    this.setupLighting();
    addBakerySet(this.scene);
    this.kitchens.push(addKitchen(this.scene, false), addKitchen(this.scene, true));
    this.hideNearKitchen();
    this.setupArenaEnvironment();
    this.setupCenterConveyors(match);
    this.setupWallPieCounters(match);
    this.setupFloorDressing(match);
    this.setupCharacters(match);
    this.setupGuideTrajectory();

    this.resize();
    window.addEventListener('resize', this.onResize);
  }

  private setupLighting(): void {
    // Warm Golden Bakery Lighting
    const ambient = new THREE.AmbientLight('#f7e6d6', .36);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight('#fff0d6', 2.6);
    sun.position.set(-7, 24, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 45;
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    sun.shadow.normalBias = .018;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);

    const hemi = new THREE.HemisphereLight('#fff0d8', '#9c7f96', .72);
    const fill = new THREE.DirectionalLight('#d7e2ff', .38);
    fill.position.set(5, 5, -8);
    this.scene.add(hemi, fill);

    // Warm accent point lights on outer pie counters
    for (const sx of [-HALF_WIDTH, HALF_WIDTH]) {
      const warmLight = new THREE.PointLight('#ffaa44', 1.2, 8);
      warmLight.position.set(sx, 2.5, 0);
      this.scene.add(warmLight);
      this.embers.push(warmLight);
    }

    // Cool rim from the far side lifts the runners off the floor without brightening the deck.
    const rim = new THREE.DirectionalLight('#cddfff', .85);
    rim.position.set(13, 7, -11);
    this.scene.add(rim);

    // Warm bounce off the deck fills the shadow side so characters don't go muddy.
    const bounce = new THREE.DirectionalLight('#ffb87c', .3);
    bounce.position.set(-11, 2.5, 9);
    this.scene.add(bounce);
  }



  private setupArenaEnvironment(): void {
    const arena = new THREE.Group();
    const w = HALF_WIDTH * 2;
    const d = HALF_DEPTH * 2;

    // The deck keeps its low edges so the racks stay visible from the team camera.
    bevel(arena, mat('#3b2330'), 0, -.55, 0, w + 1.12, .82, d + 1.12);
    bevel(arena, woodDark, 0, -.23, 0, w + .96, .4, d + .96);

    const cols = 14;
    const rows = 12;
    const cellW = w / cols;
    const cellD = d / rows;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const x = (c - cols / 2 + .5) * cellW;
        const z = (r - rows / 2 + .5) * cellD;
        const alternate = (c + r) % 2 === 0;
        const color = x < 0 ? (alternate ? tileTeamA : tileA) : (alternate ? tileTeamB : tileA);
        box(arena, color, x, .005, z, cellW - .025, .07, cellD - .025);
      }
    }

    for (const [team, sx] of [-1, 1].entries()) {
      const edgeX = sx * (HALF_WIDTH + .23);
      bevel(arena, teamTrim[team], edgeX, .075, 0, .42, .23, d + .56);
      bevel(arena, brassMat, sx * (HALF_WIDTH + .06), .155, 0, .07, .045, d + .62);
      bevel(arena, teamTrim[team], sx * (HALF_WIDTH + .57), -.57, 0, .055, .14, d + .93);
      for (const z of [-5.7, -3.4, 0, 3.4, 5.7]) {
        const fastener = part(arena, tubeGeo, brassMat, sx * (HALF_WIDTH + .576), -.52, z, .073, .045, .073);
        fastener.rotation.z = Math.PI / 2;
      }
    }
    for (const sz of [-1, 1]) {
      const z = sz * (HALF_DEPTH + .20);
      for (const [team, sx] of [-1, 1].entries()) {
        const length = HALF_WIDTH - RAIL_HALF_WIDTH;
        bevel(arena, teamTrim[team], sx * (HALF_WIDTH + RAIL_HALF_WIDTH) / 2, .07, z, length, .23, .42);
        bevel(arena, brassMat, sx * (HALF_WIDTH + RAIL_HALF_WIDTH) / 2, .184, z, length, .035, .06);
      }
      // Heavy docking blocks frame the belts without hiding the opening.
      for (const sx of [-1, 1]) {
        bevel(arena, ironMat, sx * 1.26, .24, sz * (HALF_DEPTH + .36), .35, .57, .67);
        bevel(arena, brassMat, sx * 1.26, .54, sz * (HALF_DEPTH + .36), .40, .075, .70);
        bevel(arena, goldGlow, sx * 1.26, .584, sz * (HALF_DEPTH + .36), .17, .029, .28);
      }
    }

    batchMeshes(arena, this.scene, [tileA, tileTeamA, tileTeamB]);
  }

  private setupFloorDressing(match: PieMatch): void {
    const blob = softBlob();
    const geometry = new THREE.PlaneGeometry(1, 1);
    const flour = new THREE.MeshBasicMaterial({ map: blob, color: '#fff4e2', transparent: true, opacity: .30, depthWrite: false });
    const crumb = new THREE.MeshBasicMaterial({ map: blob, color: '#b48057', transparent: true, opacity: .34, depthWrite: false });
    let seed = 20241207;
    const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 0xffffffff;
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const mesh = new THREE.Mesh(geometry, i % 3 === 0 ? crumb : flour);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = rand() * Math.PI;
      const size = .55 + rand() * 1.15;
      mesh.scale.set(size, size * (.55 + rand() * .5), 1);
      mesh.position.set(side * (1.95 + rand() * 4.55), FLOOR_Y + .004, -6.0 + rand() * 12.0);
      mesh.renderOrder = 1;
      this.scene.add(mesh);
    }
    // Each side gets its own crest pressed into the floor.
    for (const [team, sx] of [-1, 1].entries()) {
      const crest = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        map: pieEmblem(), color: team === 0 ? '#f3c07a' : '#c79bff',
        transparent: true, opacity: .16, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      crest.rotation.x = -Math.PI / 2;
      crest.position.set(sx * 4.35, FLOOR_Y + .003, 0);
      crest.scale.set(4.2, 4.2, 1);
      crest.renderOrder = 1;
      this.scene.add(crest);
      this.crests.push(crest);
    }

    // Warm pools make the four pie stations read as destinations.
    for (const oven of match.ovens) {
      const pool = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        map: blob, color: oven.team === 0 ? '#ffb765' : '#c79bff',
        transparent: true, opacity: .34, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(oven.pos.x, FLOOR_Y + .006, oven.pos.z);
      pool.scale.set(2.6, 2.6, 1);
      pool.renderOrder = 1;
      this.scene.add(pool);
      this.pools.push(pool);
    }
  }

  private setupCenterConveyors(match: PieMatch): void {
    const center = new THREE.Group();
    const d = HALF_DEPTH * 2;

    // Tread motion uses the same offset as the moving cover.
    bevel(center, ironMat, 0, .14, 0, RAIL_HALF_WIDTH * 2 + .20, .30, d + 1.55);
    for (const x of [-RAIL_HALF_WIDTH, 0, RAIL_HALF_WIDTH]) {
      bevel(center, brassMat, x, .34, 0, .08, .13, d + 1.45);
    }
    // Sheet 07: lavender team accent panel along both outer faces, brass ball finials
    // capping the guard rails, and a wooden base molding under the frame.
    for (const sx of [-1, 1]) {
      bevel(center, lavenderMat, sx * (RAIL_HALF_WIDTH + .11), .19, 0, .05, .13, d + 1.30);
      bevel(center, woodDark, sx * (RAIL_HALF_WIDTH + .11), .10, 0, .09, .10, d + 1.38);
      for (const sz of [-1, 1]) {
        const finial = part(center, ballGeo, brassMat, sx * (RAIL_HALF_WIDTH + .02), .43, sz * (d / 2 + .66), .065, .065, .065);
        finial.castShadow = true;
        part(center, tubeGeo, brassMat, sx * (RAIL_HALF_WIDTH + .02), .38, sz * (d / 2 + .66), .03, .12, .03);
      }
    }
    for (const [lane, x] of [-.70, .70].entries()) {
      box(center, beltRubberMat, x, .3, 0, 1.30, .08, d + 1.43);
      const treads = new THREE.InstancedMesh(boxGeo, rollerMat, BELT_TREAD_COUNT);
      treads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      treads.receiveShadow = true;
      treads.frustumCulled = false;
      treads.position.x = x;
      this.scene.add(treads);
      this.conveyorBelts[lane] = treads;
      for (const sz of [-1, 1]) {
        const roller = part(center, tubeGeo, brassMat, x, .30, sz * (HALF_DEPTH + .71), .12, 1.01, .12);
        roller.rotation.z = Math.PI / 2;
      }
    }
    batchMeshes(center, this.scene);

    for (const crate of match.crates) {
      const built = createCrate(crate);
      const mesh = built.group;
      mesh.position.set(crate.x, BELT_TOP_Y, crate.z);
      const stamp = new THREE.Mesh(this.splatPlane, this.splatMat);
      stamp.scale.set(.63, .54, 1);
      stamp.visible = false;
      const rimStamp = new THREE.Mesh(this.splatPlane, this.splatMat);
      rimStamp.rotation.x = -Math.PI / 2;
      rimStamp.scale.set(.48, .63, 1);
      rimStamp.visible = false;
      mesh.add(stamp, rimStamp);
      this.scene.add(mesh);
      this.crateMeshes.push({
        mesh, items: built.items, crateId: crate.id, stamp, rimStamp,
        stampTick: -HZ, shakeTick: -HZ, z: crate.z, tilt: 0, tiltVel: 0, goodsY: 0, goodsVel: 0, lastZ: crate.z,
      });
    }
  }

  private setupWallPieCounters(match: PieMatch): void {
    const counters = new THREE.Group();
    for (const oven of match.ovens) {
      const { x, z } = oven.pos;
      const outward = Math.sign(x);
      bevel(counters, teamTrim[oven.team], x + outward * .38, .143, z, .99, .28, 1.44);
      bevel(counters, woodDark, x + outward * .24, .291, z, 1.23, .10, 1.36);
      bevel(counters, brassMat, x + outward * .24, .320, z, 1.16, .052, 1.27);
      bevel(counters, trayInlay, x + outward * .24, .354, z, 1.14, .049, 1.23);
      part(counters, latheGeo, trayRim, x, .389, z, .51, .055, .51);
      part(counters, latheGeo, trayWell, x, .420, z, .42, .028, .42);

      const root = new THREE.Group();
      root.position.set(x, .424, z);
      const arc = ring(TEAMS[oven.team].color, .497, .071);
      arc.geometry.rotateY(Math.PI / 2 - outward * Math.PI / 2);
      arc.position.y = .009;
      root.add(arc);
      const ready = bevel(root, readyLight[oven.team], -outward * .389, -.143, 0, .062, .078, .48);
      const steam = new THREE.Group();
      for (let s = 0; s < 3; s++) {
        const puff = part(steam, ballGeo, steamMat, (s - 1) * .105, .38 + s * .10, 0, .045, .065, .045);
        puff.castShadow = false;
      }
      root.add(steam);
      const pie = newPie(oven.team);
      root.add(pie);
      this.scene.add(root);
      this.piePlates.push({ pie, arc, steam, ready });
    }
    batchMeshes(counters, this.scene);
  }

  private setupCharacters(match: PieMatch): void {
    for (const [i, player] of match.players.entries()) {
      const viber = VIBERS[i % VIBERS.length];
      const rig = makeViber(viber, player.team);

      const handPie = newPie(player.team);
      handPie.scale.setScalar(1.10);
      handPie.visible = false;
      rig.torso.add(handPie);

      const faceCream = new THREE.Group();
      const face = new THREE.Mesh(this.splatPlane, this.splatMat);
      face.scale.set(.82, .72, 1);
      face.position.set(.02, .758, .538);
      faceCream.add(face);
      for (const side of [-1, 1]) {
        const cheek = new THREE.Mesh(this.splatPlane, this.splatMat);
        cheek.scale.set(.72, side < 0 ? .60 : .50, 1);
        cheek.position.set(side * .436, .78, .092);
        cheek.rotation.y = side * Math.PI / 2;
        faceCream.add(cheek);
      }
      const rim = new THREE.Mesh(this.splatPlane, this.splatMat);
      rim.scale.set(.47, .44, 1);
      rim.position.set(-.225, .811, -.365);
      rim.rotation.y = Math.PI;
      faceCream.add(rim);
      faceCream.visible = false;
      rig.torso.add(faceCream);

      // Position rig
      rig.root.position.set(player.pos.x, FLOOR_Y, player.pos.z);
      rig.turn.scale.set(1.22, VIBER_SCALE_Y, 1.22);
      rig.turn.rotation.y = player.team === 0 ? Math.PI / 2 : -Math.PI / 2;

      this.scene.add(rig.root);
      rig.shadow.geometry = this.splatPlane;
      rig.shadow.material = this.contact;
      rig.shadow.scale.set(1.44, 1.14, 1);
      this.rigs.push({ ...rig, handPie, faceCream, gait: i * 1.57, pace: 0, pickupTick: -HZ });
    }
  }

  private setupGuideTrajectory(): void {
    const color = new THREE.MeshBasicMaterial({ color: '#a74b26' });
    for (const distance of aimDistances) {
      const radius = distance < 4 ? .088 : .072;
      const dot = new THREE.Mesh(ballGeo, color);
      dot.scale.setScalar(radius);
      dot.visible = false;
      this.scene.add(dot);
      this.guideDots.push(dot);
    }
  }

  private onResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const aspect = width / height;
    const bounds = new THREE.Box3().setFromPoints(this.framePoints.map(point =>
      point.clone().applyMatrix4(this.camera.matrixWorldInverse)));
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    // Fit the arena's true radius, not its projected box: the box changes with yaw,
    // which made each camera preset zoom differently.
    // Clamp the aspect so going fullscreen on a wide monitor adds side margin
    // instead of zooming the arena in.
    // One camera now, so fit the actual projected arena for a tight frame.
    // The aspect cap still stops fullscreen on a wide monitor from zooming in.
    const fitAspect = Math.min(aspect, 1.6);
    const halfHeight = Math.max(size.y / (2 * .74), size.x / (2 * fitAspect * .80));
    this.camera.left = center.x - halfHeight * aspect;
    this.camera.right = center.x + halfHeight * aspect;
    this.camera.top = center.y + halfHeight * 1.05;
    this.camera.bottom = center.y - halfHeight * .95;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  reset(): void {
    for (const decal of this.splatDecals) this.scene.remove(decal.mesh);
    this.splatDecals.length = 0;
    this.spray.clear();
    this.rigs.forEach((rig, index) => {
      rig.pace = 0;
      rig.gait = index * 1.57;
      rig.pickupTick = -HZ;
      rig.handPie.visible = false;
      rig.faceCream.visible = false;
    });
    for (const dot of this.guideDots) dot.visible = false;
    for (const crate of this.crateMeshes) {
      crate.stamp.visible = false;
      crate.rimStamp.visible = false;
      crate.stampTick = -HZ;
      crate.shakeTick = -HZ;
    }
    for (const visual of this.piePool) {
      visual.mesh.visible = false;
      visual.id = -1;
    }
    this.crateBursts = 0;
  }

  impact(event: PieEvent, tick: number, struck?: Vec): void {
    if (event.type !== 'splat' && event.type !== 'miss' && event.type !== 'crate-hit') return;

    const onCrate = event.type === 'crate-hit';
    const atFloor = event.type === 'miss';
    const y = atFloor ? FLOOR_Y + .01 : onCrate ? event.y : 1.35;
    if (onCrate) {
      const hit = this.crateMeshes.find(crate => crate.crateId === event.crateId);
      if (hit) {
        hit.shakeTick = tick;
        hit.tiltVel += 7.4;
        hit.items.forEach((item, index) => {
          const kick = .85 + (index % 3) * .30;
          item.vy += kick;
          item.rzv += (index % 2 === 0 ? 1 : -1) * kick * .7;
        });
        const { x, z } = event.pos;
        const dx = x - event.center.x;
        const dz = z - event.center.z;
        const wideFace = Math.abs(dx) / (CRATE_WIDTH / 2 + SHOT_RADIUS) >= Math.abs(dz) / (CRATE_DEPTH / 2 + SHOT_RADIUS);
        hit.stamp.position.set(
          wideFace ? Math.sign(dx) * (CRATE_WIDTH / 2 + .008) : THREE.MathUtils.clamp(dx, -.21, .21),
          CRATE_HEIGHT * .64,
          wideFace ? THREE.MathUtils.clamp(dz, -.42, .42) : Math.sign(dz) * (CRATE_DEPTH / 2 + .008),
        );
        hit.stamp.rotation.y = wideFace ? Math.PI / 2 : 0;
        hit.rimStamp.position.set(THREE.MathUtils.clamp(dx, -.34, .34), CRATE_HEIGHT * 1.015, THREE.MathUtils.clamp(dz, -.56, .56));
        hit.stampTick = tick;
        this.crateBursts++;
      }
    } else {
      const spot = new THREE.Mesh(this.splatPlane, this.splatMat);
      spot.rotation.x = -Math.PI / 2;
      spot.rotation.z = (tick * 2.39997) % (Math.PI * 2);
      spot.scale.setScalar(atFloor ? .56 : 1.07);
      spot.position.set(event.pos.x, FLOOR_Y + .013, event.pos.z);
      this.scene.add(spot);
      this.splatDecals.push({ mesh: spot, born: tick });
      if (this.splatDecals.length > 18) this.scene.remove(this.splatDecals.shift()!.mesh);
    }

    const spread = onCrate ? Math.atan2(event.pos.z - event.center.z, event.pos.x - event.center.x) : 0;
    this.spray.add(struck ?? event.pos, y, tick, onCrate ? 'crate' : atFloor ? 'floor' : 'face', spread);
  }

  impactState(): { crateBursts: number; puffs: number; markedCrates: number } {
    return {
      crateBursts: this.crateBursts, puffs: this.spray.size,
      markedCrates: this.crateMeshes.filter(crate => crate.stamp.visible).length,
    };
  }

  /** Converts a pointer position into the point on the deck it hovers, for mouse aiming. */
  deckPoint(clientX: number, clientY: number): Vec | undefined {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1);
    this.aimRay.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return this.aimRay.ray.intersectPlane(this.deckPlane, hit) ? { x: hit.x, z: hit.z } : undefined;
  }

  /** Swaps the camera preset in place, without rebuilding the renderer. */
  setAngle(angle: TeamCamera): void {
    this.angle = angle;
    const pitch = angle.pitch * Math.PI / 180;
    const yaw = angle.yaw * Math.PI / 180;
    const reach = angle.dist ?? 32;
    const lateral = reach * Math.cos(pitch);
    this.camera.position.set(
      -lateral * Math.cos(yaw),
      this.cameraLook.y + reach * Math.sin(pitch),
      lateral * Math.sin(yaw),
    );
    this.camera.lookAt(this.cameraLook);
    this.camera.updateMatrixWorld();
    this.baseCameraPos.copy(this.camera.position);
    this.hideNearKitchen();
    this.resize();
  }

  /** The kitchen on the camera's side hides the near trays, so it steps out of the shot. */
  private hideNearKitchen(): void {
    const side = this.camera.position.x;
    const hidden = Math.abs(side) < 1 ? -1 : side < 0 ? 1 : 0;
    this.kitchens.forEach((meshes, index) => {
      for (const mesh of meshes) mesh.visible = hidden === -1 || index !== hidden;
    });
  }

  /** Adds a decaying camera kick, used for impact feedback. */
  shake(strength: number): void {
    this.shakeAmount = Math.min(.34, this.shakeAmount + strength);
  }

  aimOrigin(position: Vec): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const projected = new THREE.Vector3(position.x, LAUNCH_Y, position.z).project(this.camera);
    return {
      x: rect.left + (projected.x + 1) * rect.width / 2,
      y: rect.top + (1 - projected.y) * rect.height / 2,
    };
  }

  project(id: number, label: HTMLElement): void {
    const rig = this.rigs[id];
    if (!rig) return;
    const v = new THREE.Vector3(rig.root.position.x, rig.labelHeight * VIBER_SCALE_Y + .05, rig.root.position.z);
    v.project(this.camera);
    const x = (v.x * 0.5 + 0.5) * this.canvas.clientWidth;
    const y = (-v.y * 0.5 + 0.5) * this.canvas.clientHeight;
    label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }

  framing() {
    return {
      ...this.angle,
      position: this.camera.position.toArray(),
      corners: this.deckCorners.map(corner => {
        const projected = corner.clone().project(this.camera);
        return { x: (projected.x + 1) / 2, y: (1 - projected.y) / 2 };
      }),
      target: this.cameraLook.toArray(),
    };
  }

  render(match: PieMatch, now: number, interpolation: number, isPaused: boolean): void {
    const dt = this.lastRenderTime ? Math.min(0.1, (now - this.lastRenderTime) / 1000) : STEP;
    this.lastRenderTime = now;
    const clock = match.phase === 'lobby' ? now * .001 : (match.tick + interpolation) * STEP;

    // Camera kick: decays quickly so it reads as impact, not wobble.
    if (this.shakeAmount > .0008) {
      this.shakeAmount *= Math.pow(.02, dt);
      const phase = clock * 47;
      this.camera.position.set(
        this.baseCameraPos.x + Math.sin(phase * 1.7) * this.shakeAmount,
        this.baseCameraPos.y + Math.cos(phase * 2.3) * this.shakeAmount * .7,
        this.baseCameraPos.z + Math.sin(phase * 1.1) * this.shakeAmount * .5,
      );
      this.camera.lookAt(this.cameraLook);
    } else if (this.shakeAmount !== 0) {
      this.shakeAmount = 0;
      this.camera.position.copy(this.baseCameraPos);
      this.camera.lookAt(this.cameraLook);
    }

    // Floor light breathes and the crests drift, so the room is never perfectly still.
    if (!isPaused) {
      for (const [index, pool] of this.pools.entries()) {
        (pool.material as THREE.MeshBasicMaterial).opacity = .30 + Math.sin(clock * 1.7 + index * 1.4) * .07;
      }
      for (const [index, crest] of this.crests.entries()) {
        crest.rotation.z = Math.sin(clock * .22 + index * 2.1) * .05;
      }
    }

    // Oven embers breathe so the room never sits perfectly still.
    if (!isPaused) {
      for (const [index, ember] of this.embers.entries()) {
        ember.intensity = 1.2 + Math.sin(clock * 6.3 + index * 2.1) * .14 + Math.sin(clock * 15.7 + index) * .06;
      }
    }

    const tread = new THREE.Matrix4();
    const beltEnd = HALF_DEPTH + .71;
    for (const [lane, belt] of this.conveyorBelts.entries()) {
      const scroll = ((lane === 0 ? -1 : 1) * match.conveyorOffset) % BELT_TREAD_SPACING;
      for (let i = 0; i < BELT_TREAD_COUNT; i++) {
        const z = -beltEnd + i * BELT_TREAD_SPACING + scroll;
        const scale = Math.abs(z) <= beltEnd ? 1 : 0;
        tread.makeScale(.99 * scale, .024 * scale, .042 * scale).setPosition(0, BELT_TOP_Y, z);
        belt.setMatrixAt(i, tread);
      }
      belt.instanceMatrix.needsUpdate = true;
    }

    for (const crate of match.crates) {
      const visual = this.crateMeshes[crate.id];
      if (Math.abs(visual.z - crate.z) > 2) visual.stampTick = -HZ;
      visual.z = crate.z;
      // A hit crate and everything stacked on it jolt, then settle.
      const age = match.tick - visual.shakeTick;
      const jolt = age >= 0 && age < 16 ? Math.cos(age * 1.85) * .07 * (1 - age / 16) : 0;

      // A cart rides upright. Only impacts should tip it, so the rest target stays flat:
      // tying lean to belt speed left every cart permanently tilted while the belt ran.
      const beltSpeed = (crate.z - visual.lastZ) / Math.max(dt, .0001);
      visual.lastZ = crate.z;
      const lean = Math.sin((crate.z + match.conveyorOffset) * 1.1) * .004;
      const stiffness = 92;
      const damping = 6.2;
      visual.tiltVel += (-stiffness * (visual.tilt - lean) - damping * visual.tiltVel) * dt;
      visual.tilt += visual.tiltVel * dt;
      visual.tilt = THREE.MathUtils.clamp(visual.tilt, -.42, .42);

      // Every item rides its own spring, so the load scatters and settles unevenly.
      for (const item of visual.items) {
        item.vy += (-72 * item.y - 4.0 * item.vy) * dt;
        item.y += item.vy * dt;
        item.y = THREE.MathUtils.clamp(item.y, -.035, .09);
        item.rzv += (-64 * item.rz - 3.2 * item.rzv) * dt;
        item.rz += item.rzv * dt;
        item.rz = THREE.MathUtils.clamp(item.rz, -.5, .5);
        const idle = Math.sin(clock * 1.9 + item.phase) * .0035;
        item.object.position.y = item.baseY + item.y + idle;
        item.object.rotation.z = item.rz - visual.tilt * 1.35;
        item.object.rotation.x = visual.tilt * .3;
      }

      // Seat the base into the treads so no light shows underneath, and keep the ride flat.
      visual.mesh.position.set(crate.x + jolt, BELT_TOP_Y - .006 + Math.abs(jolt) * .4, crate.z + jolt * .3);
      visual.mesh.rotation.z = visual.tilt + jolt * 1.2;
      visual.mesh.rotation.x = visual.tilt * .35;
      visual.stamp.visible = match.tick - visual.stampTick < 52;
      visual.rimStamp.visible = visual.stamp.visible;
    }

    // 2. Update Wall Pie Plates (Steaming pies & bake refill rings)
    for (const [i, plate] of this.piePlates.entries()) {
      const oven = match.ovens[i];
      const isAvailable = match.phase === 'lobby' || match.phase === 'ready' || match.tick >= oven.refillAt;

      const progress = isAvailable ? 1 : 1 - (oven.refillAt - match.tick) / PIE_REFILL_TICKS;
      const arcIndices = plate.arc.geometry.index!.count;
      plate.arc.geometry.setDrawRange(0, 6 * Math.floor(progress * arcIndices / 6));
      (plate.arc.material as THREE.MeshBasicMaterial).opacity = isAvailable ? .98 : .91;
      plate.ready.material = isAvailable ? readyLight[oven.team] : trayWell;
      plate.pie.visible = isAvailable;
      plate.steam.visible = isAvailable;
      plate.pie.position.y = .026 + Math.sin(clock * 4 + i) * .011;
      for (const [j, wisp] of plate.steam.children.entries()) {
        const rise = (clock * .71 + i * .18 + j / 3) % 1;
        const taper = .025 + Math.sin(rise * Math.PI) * .048;
        wisp.position.set((j - 1) * .075 + Math.sin(rise * Math.PI * 2) * .059, .36 + rise * .28, .015 * j);
        wisp.scale.set(taper, taper * 1.40, taper);
      }
    }

    // 3. Update Character Rigs & Dynamic Animations
    for (const [i, player] of match.players.entries()) {
      const rig = this.rigs[i];
      if (!rig) continue;

      // Position interpolation
      const posX = THREE.MathUtils.lerp(player.prev.x, player.pos.x, interpolation);
      const posZ = THREE.MathUtils.lerp(player.prev.z, player.pos.z, interpolation);
      rig.root.position.set(posX, FLOOR_Y, posZ);

      // Facing Rotation
      const targetAngle = Math.atan2(player.facing.x, player.facing.z);
      const diff = Math.atan2(Math.sin(targetAngle - rig.turn.rotation.y), Math.cos(targetAngle - rig.turn.rotation.y));
      if (!isPaused) rig.turn.rotation.y += diff * Math.min(1, (player.id === 0 ? 12 : 14) * dt);

      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      const isStunned = match.tick < player.stunnedUntil;
      const motionTime = isPaused ? 0 : dt;
      const speedFraction = Math.min(1, speed / MOVE_SPEED);
      rig.pace = THREE.MathUtils.damp(rig.pace, isStunned ? 0 : speedFraction, 17, motionTime);
      rig.gait += rig.pace * 17.9 * motionTime;
      const forward = Math.sin(rig.gait);
      const stride = forward * rig.pace;
      const hop = Math.abs(forward) * rig.pace;
      const breath = Math.sin(clock * 3.4 + i) * (1 - rig.pace) * .016;
      const sinceThrow = (match.tick - player.throwAt + interpolation) * STEP;
      const followThrough = sinceThrow < .31 ? (1 - THREE.MathUtils.smoothstep(sinceThrow, .055, .31)) : 0;
      const sinceHit = (match.tick - player.hitAt + interpolation) * STEP;
      const hitSnap = isStunned ? Math.exp(-sinceHit * 10) : 0;
      const stumble = isStunned ? Math.sin(sinceHit * 21) * Math.exp(-sinceHit * 3.5) : 0;
      const runTilt = .23 * rig.pace;

      rig.torso.position.y = .34 + breath + hop * .055 - .115 * hitSnap;
      rig.torso.rotation.set(
        isStunned ? -.185 - hitSnap * .67 + stumble * .22 : runTilt + .33 * followThrough,
        isStunned ? stumble * .18 : .055 * stride - .23 * followThrough,
        isStunned ? -.20 * hitSnap + stumble * .47 : .075 * stride - .12 * followThrough,
      );
      for (const [side, boot] of rig.boots.entries()) {
        const foot = stride * (side ? -1 : 1);
        boot.position.y = .126 + Math.max(0, foot) * .082;
        boot.position.z = .055 + foot * .075;
        boot.rotation.x = foot * .58;
      }
      rig.shadow.scale.set(1.44 + hop * .09, 1.14 + hop * .065, 1);

      if (player.loaded && !rig.handPie.visible) rig.pickupTick = match.tick;
      rig.handPie.visible = player.loaded;
      rig.faceCream.visible = isStunned;
      if (isStunned) {
        rig.arms[0].rotation.set(-.17 - hitSnap * 1.31 + stumble * .19, -.20 * hitSnap, -.29 - .47 * hitSnap);
        rig.arms[1].rotation.set(-.23 - hitSnap * .91 - stumble * .17, .17 * hitSnap, .34 + .49 * hitSnap);
      } else if (player.loaded) {
        const timeHeld = (match.tick - rig.pickupTick + interpolation) * STEP;
        const lift = THREE.MathUtils.smoothstep(timeHeld, 0, .135);
        const carryingArm = rig.arms[0];
        carryingArm.rotation.set(-.91 - lift * .22 - stride * .07, -.08, -.62 - hop * .065);
        rig.arms[1].rotation.set(stride * .42, 0, .14);
        rig.handPie.position.set(-.093, -.251, .040).applyQuaternion(carryingArm.quaternion).add(carryingArm.position);
        rig.handPie.position.y += .058;
        rig.handPie.scale.setScalar(1.04 + .06 * lift);
        rig.handPie.rotation.set(.07 * stride - runTilt * .66, 0, .055 * stride);
      } else {
        rig.arms[0].rotation.set(-stride * .72 - 1.78 * followThrough, .21 * followThrough, -.10 - .36 * followThrough);
        rig.arms[1].rotation.set(stride * .72 + .68 * followThrough, 0, .09 + .26 * followThrough);
      }
    }

    while (this.piePool.length < match.shots.length) {
      const mesh = new THREE.Group();
      const pie = newPie();
      pie.position.y = -.12;
      pie.scale.setScalar(.99);
      mesh.add(pie);
      const streaks = Array.from({ length: 3 }, (_, i) => {
        const streak = part(mesh, ballGeo, flightMaterials[0], (i - 1) * .17, .035 - i * .04,
          -.62 - i * .34, .075 - .013 * i, .040 - .006 * i, .32 - i * .040);
        streak.castShadow = false;
        return streak;
      });
      this.scene.add(mesh);
      this.piePool.push({ mesh, pie, streaks, id: -1 });
    }
    for (const [i, visual] of this.piePool.entries()) {
      const shot = match.shots[i];
      const { mesh, pie, streaks } = visual;
      mesh.visible = !!shot;
      if (!shot) continue;
      if (visual.id !== shot.id) {
        visual.id = shot.id;
        for (const streak of streaks) streak.material = flightMaterials[shot.team];
      }
      const back = (1 - interpolation) * shot.speed * STEP;
      mesh.position.set(shot.pos.x - shot.direction.x * back, LAUNCH_Y, shot.pos.z - shot.direction.z * back);
      mesh.rotation.y = Math.atan2(shot.direction.x, shot.direction.z);
      pie.rotation.set(-.19 + .085 * Math.sin(shot.age * .40), shot.age * .31, .12 * Math.sin(shot.age * .46));
      for (const [j, streak] of streaks.entries()) streak.visible = shot.age >= 1.5 + j * .55;
    }

    const human = match.players[0];
    const showAim = !isPaused && match.canToss(human);
    const aim = match.aimFor(human);
    const reach = showAim ? match.guideDistance(human.pos, aim) : 0;
    for (const [i, dot] of this.guideDots.entries()) {
      const dist = aimDistances[i];
      dot.visible = showAim && dist <= reach;
      if (dot.visible) dot.position.set(human.pos.x + aim.x * dist, LAUNCH_Y, human.pos.z + aim.z * dist);
    }

    for (let i = this.splatDecals.length - 1; i >= 0; i--) {
      const mark = this.splatDecals[i];
      if (match.tick - mark.born > 155) {
        this.scene.remove(mark.mesh);
        this.splatDecals.splice(i, 1);
      }
    }
    this.spray.render(match.tick, interpolation);

    this.renderer.render(this.scene, this.camera);
  }
}
