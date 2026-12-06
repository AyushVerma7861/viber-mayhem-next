import * as THREE from 'three';
import {
  CRATE_DEPTH, CRATE_HEIGHT, CRATE_WIDTH, FLOOR_Y, HALF_DEPTH, HALF_WIDTH,
  HIT_STUN_TICKS, HZ, PIE_REFILL_TICKS, RAIL_HALF_WIDTH, SHOT_SPEED, STEP, TEAMS,
  guideHeight, shotHeight,
} from './simulation.ts';
import type { ConveyorCrate, PieEvent, PieMatch, Team, Vec } from './simulation.ts';
import { VIBERS } from './vibers.ts';
import { makeViber } from './viber-model.ts';
import { ballGeo, batchMeshes, bevel, box, boxGeo, latheGeo, mat, part, ring, tubeGeo } from './scene-parts.ts';

// Warm, Delicious Bakery Color Palette
const creamMat = mat('#fffbee', 0.05, 0.35); // Rich white whipped cream
const crustMat = mat('#e59344', 0.04, 0.52); // Golden baked pastry crust
const panMat = mat('#a55b41', 0.02, 0.40, 0.25); // Copper pie tin
const jamMats = [mat('#ff9e42', 0.08, 0.38), mat('#bf82f4', 0.12, 0.40)]; // Apricot & Blackberry
const cherryMat = mat('#e8254b', 0.15, 0.35); // Glossy red glazed cherry
const woodDark = mat('#462922', 0, 0.70); // Polished walnut counters & borders
const woodLight = mat('#c78a54', 0, 0.65); // Warm maple crate slats
const ironMat = mat('#352e39', 0, 0.55, 0.35); // Cast iron frame & brackets
const brassMat = mat('#e0a552', 0.08, 0.30, 0.55); // Brushed brass rollers & trims
const goldGlow = mat('#ffc666', 0.75, 0.30); // Warm glowing indicators
const emptyPlateMat = mat('#f6ede2', 0, 0.40, 0.05); // White ceramic plate
const beltRubberMat = mat('#312d38', 0, 0.85); // Moving conveyor tread
const rollerMat = mat('#d9a25b', 0.05, 0.32, 0.60); // Spinning brass rollers

// Cheerful Checkered Bakery Tiles
const tileA = mat('#fbf1e6', 0, 0.42, 0.03); // Soft warm ivory
const tileB = mat('#f3d3b7', 0, 0.45, 0.03); // Warm baked peach
const tileTeamA = mat('#fae7ce', 0, 0.45, 0.03); // Cream side highlight
const tileTeamB = mat('#edd8f7', 0, 0.45, 0.03); // Berry side highlight

const aimDots = 16;
const CAMERA_HEIGHT = 20.8;
const CAMERA_DIST_Z = 14.8;
const MAX_TWIST = 1.75; // ~100 degrees of torso rotation before the legs have to follow

// Create a high-detail 3D pie with fluffy cream swirl and cherry
function newPie(flavor?: Team): THREE.Group {
  const model = new THREE.Group();
  const pie = new THREE.Group();
  const toppingMat = flavor === undefined ? cherryMat : jamMats[flavor];

  // Pie Tin
  part(model, latheGeo, panMat, 0, 0.015, 0, 0.38, 0.07, 0.38);
  // Baked Crust Body
  part(model, latheGeo, crustMat, 0, 0.09, 0, 0.34, 0.10, 0.34);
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
  // Glazed Cherry on top
  part(model, ballGeo, toppingMat, 0.05, 0.385, -0.05, 0.045, 0.045, 0.045);

  batchMeshes(model, pie);
  return pie;
}

// 3D Bakery Crate with moving baked goods
function createCrateMesh(foodType: number): THREE.Group {
  const crate = new THREE.Group();
  const w = CRATE_WIDTH;
  const d = CRATE_DEPTH;
  const h = CRATE_HEIGHT;

  // Outer slatted wooden crate box
  bevel(crate, woodLight, 0, h * 0.5, 0, w, h * 0.95, d);
  // Corner iron brackets
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(crate, ironMat, (sx * (w - 0.06)) / 2, h * 0.5, (sz * (d - 0.06)) / 2, 0.08, h * 0.96, 0.08);
      bevel(crate, brassMat, (sx * (w - 0.06)) / 2, h * 0.85, (sz * (d - 0.06)) / 2, 0.09, 0.14, 0.09);
    }
  }
  // Metal side handles
  for (const sx of [-1, 1]) {
    bevel(crate, ironMat, (sx * w) / 2, h * 0.65, 0, 0.04, 0.12, 0.38);
  }

  // Baked Goods sitting inside the crate
  const goods = new THREE.Group();
  if (foodType === 0) {
    // Golden Croissants
    for (const [x, z, rot] of [
      [-0.18, -0.4, 0.3], [0.18, -0.2, -0.4],
      [-0.15, 0.2, 0.5], [0.16, 0.45, -0.2],
    ]) {
      const c = part(goods, latheGeo, crustMat, x, h * 0.98, z, 0.22, 0.08, 0.14);
      c.rotation.y = rot;
    }
  } else if (foodType === 1) {
    // French Baguettes
    for (const [x, rot] of [[-0.2, 0.15], [0, -0.1], [0.2, 0.2]]) {
      const b = part(goods, tubeGeo, crustMat, x, h * 1.02, 0, 0.11, d * 0.75, 0.11);
      b.rotation.x = Math.PI / 2;
      b.rotation.z = rot;
    }
  } else if (foodType === 2) {
    // Frosted Pink Cupcakes
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col += 2) {
        part(goods, tubeGeo, crustMat, col * 0.2, h * 0.95, row * 0.45, 0.13, 0.12, 0.13);
        part(goods, ballGeo, mat('#ff8fa3', 0.1, 0.4), col * 0.2, h * 1.05, row * 0.45, 0.12, 0.10, 0.12);
      }
    }
  } else {
    // Sourdough Bread Boules
    for (const [x, z] of [[-0.18, -0.35], [0.18, -0.3], [-0.15, 0.35], [0.18, 0.32]]) {
      part(goods, ballGeo, mat('#df934e', 0, 0.65), x, h * 0.98, z, 0.20, 0.14, 0.20);
    }
  }
  crate.add(goods);

  return crate;
}

function creamStamp(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff9e8';
  ctx.beginPath();
  // Central splat blob
  ctx.arc(64, 64, 34, 0, Math.PI * 2);
  ctx.fill();
  // Splattered droplets
  for (const [x, y, r] of [
    [32, 45, 14], [94, 40, 16], [98, 86, 15], [42, 92, 13],
    [64, 18, 11], [64, 110, 12], [18, 72, 9], [112, 60, 10],
    [24, 28, 6], [104, 104, 7], [22, 106, 6],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const result = new THREE.CanvasTexture(canvas);
  result.colorSpace = THREE.SRGBColorSpace;
  return result;
}

function softShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(45, 25, 20, 0.65)');
  grad.addColorStop(0.55, 'rgba(45, 25, 20, 0.28)');
  grad.addColorStop(1, 'rgba(45, 25, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BakeryView {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly shadowTex = softShadowTexture();
  private readonly shadowMat = new THREE.MeshBasicMaterial({
    map: this.shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  private readonly splatTex = creamStamp();
  private readonly splatMat = new THREE.MeshBasicMaterial({
    map: this.splatTex, transparent: true, depthWrite: false, opacity: 0.95, side: THREE.DoubleSide,
  });

  // Actors & Rig Visuals
  private readonly rigs: {
    root: THREE.Group; turn: THREE.Group; torso: THREE.Group;
    boots: THREE.Object3D[]; arms: THREE.Object3D[]; shadow: THREE.Mesh; halo: THREE.Mesh;
    labelHeight: number; handPie: THREE.Group; faceCream: THREE.Mesh; moveYaw: number;
  }[] = [];

  // 8 Wall-mounted Pie Plates (4 Left, 4 Right)
  private readonly piePlates: {
    root: THREE.Group; pie: THREE.Group; plate: THREE.Mesh; ring: THREE.Mesh;
    steam: THREE.Group; pos: Vec;
  }[] = [];

  // Center Conveyor Belts & Moving Crates
  private readonly conveyorBelts: THREE.Mesh[] = [];
  private readonly crateMeshes: { mesh: THREE.Group; crateId: number }[] = [];
  private readonly rollers: THREE.Mesh[] = [];

  // Projectiles & Guide Arc
  private readonly guideDots: THREE.Mesh[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y);
  private readonly piePool: THREE.Group[] = [];
  private readonly splatDecals: { mesh: THREE.Mesh; born: number }[] = [];
  private readonly floatingPuffs: { mesh: THREE.Mesh; vel: THREE.Vector3; born: number }[] = [];

  private lastRenderTime = 0;
  private cameraOffset = new THREE.Vector3(0, CAMERA_HEIGHT, CAMERA_DIST_Z);
  private cameraLook = new THREE.Vector3(0, 0, -0.2);

  constructor(private readonly stage: HTMLElement, private readonly canvas: HTMLCanvasElement, match: PieMatch) {
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color('#2e1d24');

    this.setupLighting();
    this.setupArenaEnvironment();
    this.setupCenterConveyors(match);
    this.setupWallPieCounters(match);
    this.setupCharacters(match);
    this.setupGuideTrajectory();

    this.resize();
    window.addEventListener('resize', this.onResize);
  }

  private setupLighting(): void {
    // Warm Golden Bakery Lighting
    const ambient = new THREE.AmbientLight('#fff3e4', 1.45);
    this.scene.add(ambient);

    const sun = new THREE.DirectionalLight('#fff1d2', 2.2);
    sun.position.set(-7, 24, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 45;
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 8;
    sun.shadow.camera.bottom = -8;
    sun.shadow.bias = -0.001;
    this.scene.add(sun);

    const hemi = new THREE.HemisphereLight('#fff5e6', '#cc8f6b', 0.7);
    this.scene.add(hemi);

    // Warm accent point lights on outer pie counters
    for (const sx of [-8.0, 8.0]) {
      const warmLight = new THREE.PointLight('#ffaa44', 1.2, 8);
      warmLight.position.set(sx, 2.5, 0);
      this.scene.add(warmLight);
    }
  }

  private setupArenaEnvironment(): void {
    const arena = new THREE.Group();
    const w = HALF_WIDTH * 2;
    const d = HALF_DEPTH * 2;

    // Ground platform shadow
    bevel(arena, woodDark, 0, -0.65, 0, w + 3.2, 0.8, d + 2.8);
    // Outer polished walnut border trim — four strips, so the tiled floor stays visible
    for (const sz of [-1, 1]) {
      bevel(arena, woodDark, 0, -0.08, sz * (d / 2 + 0.6), w + 2.4, 0.35, 1.2);
    }
    for (const sx of [-1, 1]) {
      bevel(arena, woodDark, sx * (w / 2 + 0.6), -0.08, 0, 1.2, 0.35, d);
    }
    // Clean checkered kitchen floor tiles
    const cols = 14;
    const rows = 8;
    const cellW = w / cols;
    const cellD = d / rows;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const x = (c - cols / 2 + 0.5) * cellW;
        const z = (r - rows / 2 + 0.5) * cellD;
        const isTeamCream = x < 0;
        const isAlt = (c + r) % 2 === 0;
        const mat = isAlt ? (isTeamCream ? tileTeamA : tileTeamB) : (isTeamCream ? tileA : tileB);
        box(arena, mat, x, 0.02, z, cellW - 0.03, 0.04, cellD - 0.03);
      }
    }

    // Top and Bottom Boundary Rails: Giant Cartoon Wooden Rolling Pins!
    for (const sz of [-1, 1]) {
      const pinZ = sz * (HALF_DEPTH + 0.38);
      // Main rolling pin cylinder
      const pin = part(arena, tubeGeo, mat('#e2b378', 0, 0.55), 0, 0.38, pinZ, 0.35, w - 1.2, 0.35);
      pin.rotation.z = Math.PI / 2;
      // Lathe handles on both ends
      for (const sx of [-1, 1]) {
        const handle = part(arena, latheGeo, woodDark, sx * (w / 2 - 0.2), 0.38, pinZ, 0.22, 0.45, 0.22);
        handle.rotation.z = Math.PI / 2;
      }
    }

    // Bakery Backdrop (Top kitchen wall with ovens and copper pots)
    const wallZ = -HALF_DEPTH - 2.8;
    bevel(arena, mat('#543944', 0, 0.8), 0, 3.2, wallZ, w + 4.0, 6.5, 0.5);
    // Bakery ovens with warm glowing fire windows
    for (const sx of [-5.5, 5.5]) {
      bevel(arena, mat('#7a4f40', 0, 0.5, 0.3), sx, 2.2, wallZ + 0.4, 4.2, 3.2, 0.6);
      // Fire glass door
      box(arena, mat('#ff6622', 0.9, 0.3), sx, 2.0, wallZ + 0.72, 3.2, 1.8, 0.05);
      // Brass handle
      bevel(arena, brassMat, sx, 3.1, wallZ + 0.78, 2.4, 0.12, 0.14);
    }

    this.scene.add(arena);
  }

  private setupCenterConveyors(match: PieMatch): void {
    const center = new THREE.Group();
    const d = HALF_DEPTH * 2;

    // Conveyor Cast-Iron Frame Channel
    bevel(center, ironMat, 0, 0.18, 0, RAIL_HALF_WIDTH * 2 + 0.2, 0.36, d + 0.2);
    // Center divider brass guard rail
    bevel(center, brassMat, 0, 0.44, 0, 0.14, 0.28, d);
    // Outer side brass rails
    for (const sx of [-1, 1]) {
      bevel(center, brassMat, sx * (RAIL_HALF_WIDTH + 0.02), 0.36, 0, 0.12, 0.20, d);
    }

    // Two Conveyor Belt Tread Meshes (Lane 0 at -0.68, Lane 1 at +0.68)
    for (const [idx, sx] of [-0.68, 0.68].entries()) {
      const belt = part(center, boxGeo, beltRubberMat, sx, 0.32, 0, 1.15, 0.04, d - 0.2);
      this.conveyorBelts.push(belt);

      // Rollers at top and bottom ends
      for (const sz of [-1, 1]) {
        const roller = part(center, tubeGeo, rollerMat, sx, 0.32, sz * (HALF_DEPTH - 0.15), 0.16, 1.18, 0.16);
        roller.rotation.z = Math.PI / 2;
        this.rollers.push(roller);
      }
    }
    this.scene.add(center);

    // Create 3D Moving Crates matching match.crates
    for (const crate of match.crates) {
      const crateMesh = createCrateMesh(crate.foodType);
      crateMesh.position.set(crate.x, FLOOR_Y + 0.34, crate.z);
      this.scene.add(crateMesh);
      this.crateMeshes.push({ mesh: crateMesh, crateId: crate.id });
    }
  }

  private setupWallPieCounters(match: PieMatch): void {
    const counters = new THREE.Group();
    const d = HALF_DEPTH * 2;

    // Left and Right Wall Counters (Walnut wood tops with brass trims)
    for (const sx of [-1, 1]) {
      const posX = sx * 8.4;
      bevel(counters, woodDark, posX, 0.30, 0, 1.45, 0.60, d - 0.6);
      bevel(counters, brassMat, posX - sx * 0.72, 0.58, 0, 0.06, 0.06, d - 0.5);
    }
    this.scene.add(counters);

    // 8 Wall-mounted Pie Plates (4 Left Team, 4 Right Team)
    for (const [idx, oven] of match.ovens.entries()) {
      const root = new THREE.Group();
      root.position.set(oven.pos.x, 0.60, oven.pos.z);

      // Ceramic white plate with gold rim
      const plate = part(root, latheGeo, emptyPlateMat, 0, 0.02, 0, 0.44, 0.04, 0.44);
      part(root, latheGeo, brassMat, 0, 0.018, 0, 0.47, 0.02, 0.47);

      // Baking progress ring
      const progressRing = ring('#ffb84d', 0.42, 0.05);
      progressRing.position.y = 0.045;
      root.add(progressRing);

      // Steaming Aroma particles
      const steam = new THREE.Group();
      for (let s = 0; s < 3; s++) {
        const puff = part(steam, ballGeo, mat('#ffffff', 0.2, 0.4),
          (s - 1) * 0.08, 0.18 + s * 0.12, 0, 0.06, 0.08, 0.06);
      }
      root.add(steam);

      // Golden baked pie
      const pie = newPie(oven.team);
      pie.position.set(0, 0.03, 0);
      root.add(pie);

      this.scene.add(root);
      this.piePlates.push({ root, pie, plate, ring: progressRing, steam, pos: oven.pos });
    }
  }

  private setupCharacters(match: PieMatch): void {
    for (const [i, player] of match.players.entries()) {
      const viber = VIBERS[i % VIBERS.length];
      const rig = makeViber(viber);

      // Attach held pie to hands
      const handPie = newPie(player.team);
      handPie.position.set(0, 0.52, 0.44);
      handPie.scale.set(0.85, 0.85, 0.85);
      handPie.visible = false;
      rig.torso.add(handPie);

      // Attach whipped-cream face splat decal on head
      const faceCream = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), this.splatMat);
      faceCream.position.set(0, 0.76, 0.44);
      faceCream.visible = false;
      rig.torso.add(faceCream);

      // Position rig
      rig.root.position.set(player.pos.x, 0.02, player.pos.z);
      rig.turn.rotation.y = player.team === 0 ? Math.PI / 2 : -Math.PI / 2;

      this.scene.add(rig.root);
      this.rigs.push({ ...rig, handPie, faceCream, moveYaw: player.team === 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
  }

  private setupGuideTrajectory(): void {
    for (let i = 0; i < aimDots; i++) {
      const dot = part(this.scene, ballGeo, mat('#fff3cc', 0.8, 0.2), 0, -10, 0, 0.09, 0.09, 0.09);
      this.guideDots.push(dot);
    }
  }

  private onResize = (): void => {
    this.resize();
  };

  /** Converts a pointer position into the point on the bakery floor it is hovering. */
  aimPoint(clientX: number, clientY: number): Vec | undefined {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.ground, hit) ? { x: hit.x, z: hit.z } : undefined;
  }

  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  reset(): void {
    for (const decal of this.splatDecals) this.scene.remove(decal.mesh);
    this.splatDecals.length = 0;
    for (const puff of this.floatingPuffs) this.scene.remove(puff.mesh);
    this.floatingPuffs.length = 0;
    for (const dot of this.guideDots) dot.position.y = -10;
  }

  impact(event: PieEvent, tick: number): void {
    if (event.type === 'splat' || event.type === 'miss' || event.type === 'crate-hit') {
      const pos = event.pos;
      const y = Math.max(FLOOR_Y + 0.03, event.y);

      // Create cream splat decal on floor or obstacle
      const splatMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), this.splatMat);
      splatMesh.rotation.x = -Math.PI / 2;
      splatMesh.rotation.z = Math.random() * Math.PI * 2;
      splatMesh.position.set(pos.x, y, pos.z);
      this.scene.add(splatMesh);
      this.splatDecals.push({ mesh: splatMesh, born: tick });

      if (this.splatDecals.length > 24) {
        const old = this.splatDecals.shift();
        if (old) this.scene.remove(old.mesh);
      }

      // Launch fluffy cream explosion puffs!
      for (let p = 0; p < 8; p++) {
        const puff = part(this.scene, ballGeo, creamMat, pos.x, y + 0.2, pos.z, 0.16, 0.16, 0.16);
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.5 + Math.random() * 3.5;
        const vel = new THREE.Vector3(Math.cos(angle) * speed, 2.0 + Math.random() * 3.0, Math.sin(angle) * speed);
        this.floatingPuffs.push({ mesh: puff, vel, born: tick });
      }
    }
  }

  project(id: number, label: HTMLElement): void {
    const rig = this.rigs[id];
    if (!rig) return;
    const v = new THREE.Vector3(rig.root.position.x, rig.labelHeight + 0.35, rig.root.position.z);
    v.project(this.camera);
    const x = (v.x * 0.5 + 0.5) * this.canvas.clientWidth;
    const y = (-v.y * 0.5 + 0.5) * this.canvas.clientHeight;
    label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }

  framing(): { position: [number, number, number]; target: [number, number, number] } {
    return {
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      target: [this.cameraLook.x, this.cameraLook.y, this.cameraLook.z],
    };
  }

  render(match: PieMatch, now: number, interpolation: number, isPaused: boolean): void {
    const dt = this.lastRenderTime ? Math.min(0.1, (now - this.lastRenderTime) / 1000) : STEP;
    this.lastRenderTime = now;
    const clock = now * 0.001;

    // 1. Update Conveyor Belts & Moving Crates
    const shift = match.conveyorOffset;
    for (const [idx, belt] of this.conveyorBelts.entries()) {
      // Animate rollers
      const roller = this.rollers[idx * 2];
      if (roller) roller.rotation.x += (idx === 0 ? -1 : 1) * dt * 8;
    }

    // Sync moving 3D crates with simulation
    for (const crate of match.crates) {
      const matchMesh = this.crateMeshes.find(c => c.crateId === crate.id);
      if (matchMesh) {
        matchMesh.mesh.position.set(crate.x, FLOOR_Y + 0.34, crate.z);
      }
    }

    // 2. Update Wall Pie Plates (Steaming pies & bake refill rings)
    for (const [i, plate] of this.piePlates.entries()) {
      const oven = match.ovens[i];
      const isAvailable = match.phase === 'lobby' || match.phase === 'ready' || match.tick >= oven.refillAt;

      plate.pie.visible = isAvailable;
      plate.steam.visible = isAvailable;

      if (isAvailable) {
        // Floating gentle hover animation
        plate.pie.position.y = 0.04 + Math.sin(clock * 4 + i) * 0.02;
        // Bobbing aroma steam
        plate.steam.position.y = Math.sin(clock * 5 + i * 1.2) * 0.04;
        (plate.ring.material as THREE.MeshBasicMaterial).opacity = 0;
      } else {
        // Show baking refill progress ring filling up
        const cooldown = Math.max(0, oven.refillAt - match.tick);
        const progress = 1 - cooldown / PIE_REFILL_TICKS;
        plate.ring.scale.set(progress, progress, 1);
        (plate.ring.material as THREE.MeshBasicMaterial).opacity = 0.85;
      }
    }

    // 3. Update Character Rigs & Dynamic Animations
    for (const [i, player] of match.players.entries()) {
      const rig = this.rigs[i];
      if (!rig) continue;

      // Position interpolation
      const posX = THREE.MathUtils.lerp(player.prev.x, player.pos.x, interpolation);
      const posZ = THREE.MathUtils.lerp(player.prev.z, player.pos.z, interpolation);
      rig.root.position.set(posX, 0.02, posZ);

      // Legs follow movement, torso follows aim; the torso never twists past a natural limit.
      const aimAngle = Math.atan2(player.facing.x, player.facing.z);
      const travel = Math.hypot(player.velocity.x, player.velocity.z);
      if (travel > 0.2) rig.moveYaw = Math.atan2(player.velocity.x, player.velocity.z);
      const twist = Math.atan2(Math.sin(aimAngle - rig.moveYaw), Math.cos(aimAngle - rig.moveYaw));
      const held = Math.max(-MAX_TWIST, Math.min(MAX_TWIST, twist));
      const legTarget = aimAngle - held;
      const legDiff = Math.atan2(Math.sin(legTarget - rig.turn.rotation.y), Math.cos(legTarget - rig.turn.rotation.y));
      rig.turn.rotation.y += legDiff * Math.min(1, 12 * dt);
      rig.torso.rotation.y += (held - rig.torso.rotation.y) * Math.min(1, 18 * dt);

      // Animation parameters
      const speed = Math.hypot(player.velocity.x, player.velocity.z);
      const isMoving = speed > 0.2;
      const isStunned = match.tick < player.stunnedUntil;
      const isThrowing = match.tick - player.throwAt < 16;

      // Running Stride
      const stride = isMoving ? Math.sin(clock * 16) : 0;
      const bob = isMoving ? Math.abs(Math.sin(clock * 16)) * 0.08 : Math.sin(clock * 3) * 0.02;

      rig.torso.position.y = 0.34 + bob;
      rig.torso.rotation.x = isStunned ? -0.45 : isThrowing ? 0.35 : speed * 0.06;
      rig.torso.rotation.z = isStunned ? Math.sin(clock * 28) * 0.35 : stride * 0.05;

      // Boots gait — side-step while the torso is twisted away from the direction of travel.
      const strafing = Math.abs(held) > 0.7 && isMoving;
      rig.boots[0].rotation.x = strafing ? 0 : stride * 0.55;
      rig.boots[1].rotation.x = strafing ? 0 : -stride * 0.55;
      rig.boots[0].rotation.z = strafing ? stride * 0.45 : 0;
      rig.boots[1].rotation.z = strafing ? -stride * 0.45 : 0;

      // Arms & Holding Pie
      rig.handPie.visible = player.loaded;
      rig.faceCream.visible = isStunned;

      if (player.loaded) {
        // Carrying pie proudly with two hands
        rig.arms[0].rotation.x = -0.95;
        rig.arms[0].rotation.z = -0.25;
        rig.arms[1].rotation.x = -0.95;
        rig.arms[1].rotation.z = 0.25;
      } else if (isThrowing) {
        // Fling forward toss
        rig.arms[0].rotation.x = 0.3;
        rig.arms[1].rotation.x = -1.6;
      } else {
        // Normal arm swing
        rig.arms[0].rotation.x = -stride * 0.65;
        rig.arms[0].rotation.z = 0;
        rig.arms[1].rotation.x = stride * 0.65;
        rig.arms[1].rotation.z = 0;
      }
    }

    // 4. Update Flying Pie Projectiles
    // Ensure projectile pool size
    while (this.piePool.length < match.shots.length) {
      const proj = newPie();
      proj.scale.set(0.9, 0.9, 0.9);
      this.scene.add(proj);
      this.piePool.push(proj);
    }
    for (let p = 0; p < this.piePool.length; p++) {
      const proj = this.piePool[p];
      if (p < match.shots.length) {
        const shot = match.shots[p];
        const age = shot.age + interpolation;
        const y = shotHeight(age);
        proj.position.set(shot.pos.x, y, shot.pos.z);
        // Spin and flight tilt
        proj.rotation.y += dt * 14;
        proj.rotation.z = shot.direction.x * 0.35;
        proj.visible = true;
      } else {
        proj.visible = false;
      }
    }

    // 5. Update Aiming Guide Arc for Player 0
    const human = match.players[0];
    if (human && human.loaded && match.phase === 'play') {
      const aim = match.aimFor(human);
      const reach = match.guideDistance(human.pos, aim);
      for (let d = 0; d < aimDots; d++) {
        const fraction = (d + 1) / aimDots;
        const dist = reach * fraction;
        const gx = human.pos.x + aim.x * dist;
        const gz = human.pos.z + aim.z * dist;
        const gy = guideHeight(dist);
        this.guideDots[d].position.set(gx, gy, gz);
      }
    } else {
      for (const dot of this.guideDots) dot.position.y = -10;
    }

    // 6. Update Cream Explosion Particle Puffs
    for (let i = this.floatingPuffs.length - 1; i >= 0; i--) {
      const puff = this.floatingPuffs[i];
      puff.mesh.position.addScaledVector(puff.vel, dt);
      puff.vel.y -= 9.8 * dt; // Gravity
      puff.mesh.scale.multiplyScalar(0.97);
      if (match.tick - puff.born > 35 || puff.mesh.position.y < FLOOR_Y) {
        this.scene.remove(puff.mesh);
        this.floatingPuffs.splice(i, 1);
      }
    }

    // 7. Smooth Camera Framing
    if (human) {
      const targetCamX = human.pos.x * 0.22;
      this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, 4 * dt);
      this.camera.position.y = CAMERA_HEIGHT;
      this.camera.position.z = CAMERA_DIST_Z;
      this.camera.lookAt(this.cameraLook);
    }

    this.renderer.render(this.scene, this.camera);
  }
}
