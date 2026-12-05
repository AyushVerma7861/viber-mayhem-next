import * as THREE from 'three';
import { ring } from '../scene-parts.ts';
import { HZ } from '../simulation.ts';
import { makeViber } from '../viber-model.ts';
import type { Viber } from '../vibers.ts';
import { FOLDER, OFFICE_CAMERA_STUDIES, OFFICE_VISUAL_CAMERAS } from './arena.ts';
import type { HeistArena, Office, OfficeCameraStudy } from './arena.ts';
import {
  CHAIR_WHEEL_RADIUS, dressOfficeViber, makeChair, makeFileTrolley, makeFolder, makeOffice, makePaperBurst,
  makeRollingChair, TROLLEY_WHEEL_RADIUS,
} from './office.ts';
import { FILING_MOTION_TICKS, OfficeRunnerMotion, PRINTER_FEED_TICKS } from './office-motion.ts';
import { addStudyOfficeLighting } from './office-lighting.ts';
import { sculptChair, sculptTrolley } from './office-props.ts';
import {
  BELL_NOTICE_TICKS, DROP_SLIDE_TICKS, isBeingDragged, isReclaimBlocked, quickStepPhase, RECOVERY_TICKS, STUMBLE_TICKS,
  SWAP_NOTICE_TICKS, TROLLEY_DRAG_TICKS,
} from './simulation.ts';
import type { HeistEvent, HeistMatch } from './simulation.ts';
import { makeArena, makeCar, moneyBag } from './scenery.ts';

const point = new THREE.Vector3();
type Halo = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
type FilingFlight = { root: THREE.Group; plain: THREE.Group; gold: THREE.Group; origin: THREE.Vector3;
  desk: number; heading: number; tick: number };
export const INBOX_CONFIRM_TICKS = 4 * HZ;

export class HeistView {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly depthCamera?: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly resizeObserver: ResizeObserver;
  private readonly arena: HeistArena;
  private readonly rigs: ReturnType<typeof makeViber>[];
  private readonly carried: THREE.Group[];
  private readonly supplies: THREE.Group[];
  private readonly stashes: THREE.Group[][];
  private readonly cars: THREE.Group[];
  private readonly wheels: THREE.Object3D[][][];
  private readonly motions: OfficeRunnerMotion[];
  private readonly filings: FilingFlight[];
  private readonly polished: boolean;
  private readonly signals: THREE.Mesh[];
  private readonly pads: THREE.MeshBasicMaterial[];
  private readonly office?: ReturnType<typeof makeOffice>;
  private readonly disposeStudyLighting?: () => void;
  private readonly goldCarriers: THREE.Group[] = [];
  private readonly report?: { folder: THREE.Group; halo: Halo };
  private readonly officeLight?: THREE.PointLight;
  private readonly dropModels: { root: THREE.Group; plain: THREE.Group; gold: THREE.Group; halo: Halo }[] = [];
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly spills: { pieces: THREE.Mesh[]; tick: number; x: number; z: number }[];
  private readonly pulse = [0, 0, 0, 0];
  private width = 1;
  private height = 1;
  private studyCamera?: OfficeCameraStudy;
  private desksSwapped = false;

  constructor(canvas: HTMLCanvasElement, arena: HeistArena, private readonly cast: readonly Viber[],
    private readonly onFoot?: (match: HeistMatch, seat: number, gait: number) => void) {
    this.arena = arena;
    this.polished = arena.id === 'closing-bell' && Boolean(arena.polished);
    const visualTest = arena.id === 'closing-bell' ? arena.visualTest : undefined;
    const depthPass = arena.id === 'closing-bell' && arena.depthPass;
    this.studyCamera = arena.id === 'closing-bell' ? arena.cameraStudy : undefined;
    const officeOnTouch = arena.id === 'closing-bell' &&
      (navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches);
    const polishedOnTouch = this.polished && officeOnTouch;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: !officeOnTouch || (Boolean(visualTest) && !polishedOnTouch), alpha: true,
    });
    const pixelCap = polishedOnTouch ? 1 : officeOnTouch ? 1.15 : 1.5;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, pixelCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = arena.id === 'closing-bell' ? 1.0 : 1.13;
    this.renderer.shadowMap.enabled = !officeOnTouch;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (arena.id === 'closing-bell' && arena.cameraStudy) {
      this.disposeStudyLighting = addStudyOfficeLighting(this.scene, arena, !officeOnTouch);
    } else {
      this.scene.add(depthPass ? new THREE.HemisphereLight(0xe6e6ff, 0x807068, 0.96)
        : this.polished ? new THREE.HemisphereLight(0xffeee0, 0x779490, 1.23)
        : visualTest ? new THREE.HemisphereLight(0xffedde, 0x687775, 1.22)
        : new THREE.HemisphereLight(0xfff2d9, 0x6b9986, 1.7));
      const key = depthPass ? new THREE.DirectionalLight(0xffdbb0, 3.32)
        : this.polished ? new THREE.DirectionalLight(0xffd6a3, 2.68)
        : visualTest ? new THREE.DirectionalLight(0xffdfb5, 2.85) : new THREE.DirectionalLight(0xffe3bc, 2.55);
      if (depthPass) key.position.set(-7.5, 10.5, -5.7);
      else if (this.polished) key.position.set(-9.1, 12.8, -6.8);
      else if (visualTest) key.position.set(-7.5, 15, -5);
      else if (arena.id === 'closing-bell') key.position.set(-5, 17, 8);
      else key.position.set(-6, 12, 8);
      key.castShadow = this.renderer.shadowMap.enabled;
      key.shadow.mapSize.set(visualTest ? 1536 : 1024, visualTest ? 1536 : 1024);
      key.shadow.camera.left = -12;
      key.shadow.camera.right = 12;
      key.shadow.camera.top = 9;
      key.shadow.camera.bottom = -9;
      key.shadow.camera.far = 36;
      key.shadow.normalBias = visualTest ? 0.049 : 0.025;
      key.shadow.bias = visualTest ? -0.00036 : -0.0005;
      key.shadow.radius = visualTest ? 3.5 : 2.5;
      this.scene.add(key);
      const rim = depthPass ? new THREE.DirectionalLight(0xc3d9fc, 0.96)
        : this.polished ? new THREE.DirectionalLight(0xc3e8ff, 1.18)
        : visualTest ? new THREE.DirectionalLight(0xd2e4ff, 1.2) : new THREE.DirectionalLight(0xb9f3f5, 0.73);
      if (depthPass) rim.position.set(6, 5, 9);
      else if (visualTest) rim.position.set(6, 9, 7);
      else rim.position.set(7, 5, -8);
      this.scene.add(rim);
    }
    this.camera.near = 0.5;
    this.camera.far = 100;
    if (arena.id === 'closing-bell') {
      if (depthPass) {
        this.depthCamera = new THREE.PerspectiveCamera(35, 1, 0.5, 100);
      } else if (arena.camera === 'overhead') {
        // The simulation keeps chair travel along X. In this view, +X points down and -Z points right.
        this.camera.position.set(0, 24, 0);
        this.camera.up.set(-1, 0, 0);
        this.camera.lookAt(0, 0, 0);
      } else if (arena.camera === 'low-angle') {
        // Match the gameplay camera in Let Them Cook and fit the office separately.
        const elevation = THREE.MathUtils.degToRad(27);
        const distance = Math.hypot(19.66, 21.68);
        this.camera.position.set(0, 0.34 + Math.sin(elevation) * distance, -0.68 + Math.cos(elevation) * distance);
        this.camera.lookAt(0, 0.34, -0.68);
      } else {
        this.camera.position.set(0, 24, 12);
        this.camera.lookAt(0, 0.12, -0.45);
      }
      this.office = makeOffice(this.scene, arena, cast, !polishedOnTouch);
    } else {
      this.camera.position.set(0, 23, 25);
      this.camera.lookAt(0, 0.33, -0.39);
    }
    const board = arena.id === 'closing-bell' ? this.office! : makeArena(this.scene, arena, cast);
    this.signals = board.signals;
    this.pads = board.pads;
    this.rigs = cast.map((viber, seat) => {
      const rig = makeViber(viber, Boolean(visualTest));
      if (this.polished && viber.id === 'viber-10') dressOfficeViber(rig);
      if (this.office?.contact) {
        const shadow = rig.shadow.material as THREE.MeshBasicMaterial;
        shadow.map = this.office.contact;
        shadow.color.set('#e5d1bc');
        shadow.opacity = 0.8;
        rig.shadow.castShadow = rig.shadow.receiveShadow = false;
        rig.turn.traverse(part => { part.receiveShadow = false; });
      }
      rig.halo.scale.setScalar(seat === 0 ? 1.15 : 0.91);
      this.scene.add(rig.root);
      return rig;
    });
    this.motions = this.polished ? cast.map(() => new OfficeRunnerMotion()) : [];
    this.filings = this.polished ? cast.map(() => {
      const root = new THREE.Group();
      const plain = makeFolder();
      const gold = makeFolder(true);
      root.add(plain, gold);
      this.scene.add(root);
      root.visible = false;
      return { root, plain, gold, origin: new THREE.Vector3(), desk: 0, heading: 0, tick: -Infinity };
    }) : [];
    this.carried = this.rigs.map(rig => {
      const bag = this.office ? makeFolder() : moneyBag();
      if (this.office) bag.position.set(0, 0.737, FOLDER.reach);
      else {
        bag.scale.setScalar(0.85);
        bag.position.set(0, 0.45, 0.58);
      }
      rig.turn.add(bag);
      return bag;
    });
    this.supplies = this.office?.printers.map(printer => printer.folder) ?? arena.supplies.map(({ x, z }) => {
      const bag = moneyBag();
      bag.position.set(x, 0.13, z);
      this.scene.add(bag);
      return bag;
    });
    if (arena.id === 'closing-bell' && arena.chaos) {
      for (const [seat, rig] of this.rigs.entries()) {
        const gold = makeFolder(true);
        gold.position.copy(this.carried[seat].position);
        gold.visible = false;
        rig.turn.add(gold);
        this.goldCarriers.push(gold);
      }
      const folder = makeFolder(true);
      folder.visible = false;
      const halo = ring('#ffcf77', 0.8, 0.085) as Halo;
      halo.visible = false;
      this.officeLight = new THREE.PointLight('#ffb94e', 0, 4.2, 2);
      this.report = { folder, halo };
      this.scene.add(folder, halo, this.officeLight);
    }
    this.stashes = arena.id === 'vault' ? arena.homes.map(({ x, z }) => Array.from({ length: 6 }, (_, index) => {
      const bag = moneyBag();
      const a = (index / 5 - 0.5) * Math.PI * 0.92 + Math.sign(x) * Math.PI / 2;
      bag.scale.setScalar(0.63);
      bag.position.set(x + Math.sin(a) * 0.71, 0.093, z + Math.cos(a) * 0.71);
      bag.rotation.y = a * 0.65;
      this.scene.add(bag);
      return bag;
    })) : [];
    let officeVehicles: THREE.Group[] | undefined;
    if (arena.id === 'closing-bell') {
      const contact = this.office?.contact;
      const surfaces = this.office?.surfaces;
      const { halfLength, halfWidth } = arena.traffic;
      officeVehicles = arena.lanes.map((_, lane) => {
        if (depthPass && contact) return sculptTrolley(lane, halfLength, halfWidth, contact, TROLLEY_WHEEL_RADIUS, surfaces);
        if (arena.trafficModel === 'trolley') return makeFileTrolley(lane, halfLength, halfWidth, contact, this.polished);
        return makeChair(lane);
      });
      if (arena.mixedTraffic) {
        officeVehicles.push(depthPass && contact ? sculptChair(contact, CHAIR_WHEEL_RADIUS, surfaces) : makeRollingChair(contact));
      }
    }
    this.cars = arena.id === 'vault' ? [] : Array.from({ length: 6 }, (_, i) => {
      const car = officeVehicles ? new THREE.Group() : makeCar(i);
      if (officeVehicles) car.add(...officeVehicles.map(vehicle => vehicle.clone()));
      car.visible = false;
      this.scene.add(car);
      return car;
    });
    this.wheels = this.polished ? this.cars.map(car => car.children.map(vehicle =>
      vehicle.children.filter(part => part.name === 'trolley-wheel' || part.name === 'chair-wheel'))) : [];
    this.spills = this.office ? this.rigs.map(() => ({ pieces: makePaperBurst(this.scene), tick: -Infinity, x: 0, z: 0 })) : [];
    this.resizeObserver = new ResizeObserver(() => this.resize(canvas));
    this.resizeObserver.observe(canvas);
    this.resize(canvas);
  }

  private resize(canvas: HTMLCanvasElement): void {
    this.width = Math.max(1, canvas.clientWidth);
    this.height = Math.max(1, canvas.clientHeight);
    if (this.arena.id === 'closing-bell' && this.arena.visualTest) {
      if (this.depthCamera) this.frameDepthOffice(this.arena, this.depthCamera);
      else if (this.arena.visualTest === 'office') this.frameOfficeInterior(this.arena);
      else this.frameVisualOffice(this.arena, this.arena.visualTest);
      this.renderer.setSize(this.width, this.height, false);
      return;
    }
    const aspect = this.width / this.height;
    let span: number;
    let bias: number;
    const officeCamera = this.arena.id === 'closing-bell' && this.arena.camera;
    if (this.arena.id === 'closing-bell' && this.arena.chaos && this.office?.windowTop) {
      // The room uses the screen beneath the HUD. On wider screens crop the decorative window tops first.
      this.camera.updateMatrixWorld(true);
      const view = this.camera.matrixWorldInverse;
      const rear = point.copy(this.office.windowTop).applyMatrix4(view).y + 0.10;
      const front = point.set(0, -0.12, this.arena.depth / 2 + 0.34).applyMatrix4(view).y;
      const playRear = point.set(0, 1.60, -this.arena.depth / 2 + 0.31).applyMatrix4(view).y;
      span = Math.max((this.arena.width + 1.42) / aspect, playRear - front);
      const top = Math.min(rear, front + span);
      bias = 0.5 + (top + front) / (2 * span);
    } else if (officeCamera) {
      const compact = this.height <= 490;
      const wideHud = this.width >= 660 || (this.width >= 520 && compact);
      const top = wideHud ? (compact ? 44 : 60) : 78;
      const bottom = compact ? 26 : 38;
      const usableHeight = Math.max(this.height * 0.56, this.height - top - bottom);
      let center = 0;
      if (officeCamera === 'low-angle') {
        this.camera.updateMatrixWorld(true);
        const view = this.camera.matrixWorldInverse;
        const rear = point.set(0, compact ? 2.35 : 3.3, -this.arena.depth / 2).applyMatrix4(view).y;
        const front = point.set(0, -0.29, this.arena.depth / 2 + 0.34).applyMatrix4(view).y;
        center = (rear + front) / 2;
        span = Math.max((this.arena.width + 1.65) / aspect, (rear - front) * this.height / usableHeight);
      } else {
        span = Math.max((this.arena.depth + 1.1) / aspect, (this.arena.width + 1.24) * this.height / usableHeight);
      }
      bias = 0.5 + (top - bottom) / (2 * this.height) + center / span;
    } else {
      span = this.office ? Math.max((this.arena.width + 2.3) / aspect, this.height > 490 ? 15.7 : 16.9) :
        Math.max((this.arena.width + 1.5) / aspect, this.height > 490 ? 12.65 : 11.95);
      bias = aspect < 1 ? 0.53 : this.office ? 0.555 : 0.59;
    }
    this.camera.left = -span * aspect / 2;
    this.camera.right = span * aspect / 2;
    this.camera.top = span * bias;
    this.camera.bottom = this.camera.top - span;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  private frameDepthOffice(arena: Office, camera: THREE.PerspectiveCamera): void {
    const aspect = this.width / this.height;
    const wide = THREE.MathUtils.smoothstep(aspect, 1.67, 2.07);
    const profile = OFFICE_CAMERA_STUDIES[this.studyCamera ?? 'offset'];
    const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(profile.elevation, profile.wideElevation, wide));
    const yaw = THREE.MathUtils.degToRad(profile.yaw);
    const distance = profile.distance;
    const reach = Math.cos(elevation) * distance;
    camera.position.set(Math.sin(yaw) * reach, 0.46 + Math.sin(elevation) * distance,
      -0.28 + Math.cos(yaw) * reach);
    camera.lookAt(0, 0.46, -0.28);
    camera.updateMatrixWorld(true);
    const bounds = new THREE.Box2();
    const screen = new THREE.Vector2();
    const include = (x: number, y: number, z: number) => {
      point.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      bounds.expandByPoint(screen.set(point.x / -point.z, point.y / -point.z));
    };
    for (const side of [-1, 1]) {
      const edge = side * arena.width / 2;
      include(edge + side * 0.29, 0.06, arena.depth / 2 + 0.26);
      include(edge + side * 0.29, 0.06, -arena.depth / 2);
      include(edge - side * 0.24, 1.82, arena.supplies[0].z - 0.22);
      for (const lane of arena.lanes) include(edge + side * 0.82, 1.77, lane.z + 1.17);
    }
    for (const printer of arena.printers) include(printer.x, 1.6, printer.z - 0.40);

    // Fit the visible floor and gates in view-space tangents, then reserve space for the HUD.
    const compact = this.height <= 490;
    const topRoom = compact ? 44 : 62;
    const bottomRoom = compact ? 26 : 45;
    const sideRoom = compact ? 10 : 22;
    const span = bounds.getSize(new THREE.Vector2());
    const center = bounds.getCenter(new THREE.Vector2());
    const vertical = Math.max(span.x * this.height / Math.max(this.width * 0.64, this.width - sideRoom * 2),
      span.y * this.height / Math.max(this.height * 0.64, this.height - topRoom - bottomRoom));
    center.y += (topRoom - bottomRoom) * vertical / (2 * this.height);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(vertical / 2));
    camera.setViewOffset(this.width, this.height, center.x * this.width / (vertical * aspect),
      -center.y * this.height / vertical, this.width, this.height);
  }

  setOfficeCamera(profile: OfficeCameraStudy): void {
    if (!this.studyCamera || !this.depthCamera || this.arena.id !== 'closing-bell') return;
    this.studyCamera = profile;
    this.frameDepthOffice(this.arena, this.depthCamera);
  }

  private frameOfficeInterior(arena: Office): void {
    // The low-angle pose matches Let Them Cook. Fit the playable floor between the controls.
    this.camera.updateMatrixWorld(true);
    const view = this.camera.matrixWorldInverse;
    const printerRow = arena.supplies[0];
    const top = point.set(0, 1.84, printerRow.z - 0.21).applyMatrix4(view).y;
    const bottom = point.set(0, 0.12, arena.depth / 2 + 0.15).applyMatrix4(view).y;
    const compact = this.height <= 490;
    const hudRoom = compact ? 49 : 68;
    const controlRoom = compact ? 46 : 55;
    const unit = Math.max((arena.width + 1.95) / this.width,
      (top - bottom) / Math.max(this.height * 0.62, this.height - hudRoom - controlRoom));
    const center = (top + bottom + (hudRoom - controlRoom) * unit) / 2;
    this.camera.left = -this.width * unit / 2;
    this.camera.right = -this.camera.left;
    this.camera.top = center + this.height * unit / 2;
    this.camera.bottom = center - this.height * unit / 2;
    this.camera.updateProjectionMatrix();
  }

  private frameVisualOffice(arena: Office, profile: keyof typeof OFFICE_VISUAL_CAMERAS): void {
    const compact = this.height <= 490;
    const angles = compact && profile === 'angled' ? { elevation: 29, yaw: 6 } : OFFICE_VISUAL_CAMERAS[profile];
    const elevation = THREE.MathUtils.degToRad(angles.elevation);
    const yaw = THREE.MathUtils.degToRad(angles.yaw);
    const distance = 29;
    const reach = Math.cos(elevation) * distance;
    this.camera.position.set(Math.sin(yaw) * reach, 0.35 + Math.sin(elevation) * distance, -0.6 + Math.cos(yaw) * reach);
    this.camera.lookAt(0, 0.35, -0.6);
    this.camera.updateMatrixWorld(true);
    const projection = this.camera.matrixWorldInverse;
    const halfWidth = arena.width / 2 + 0.61;
    const halfDepth = arena.depth / 2;
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let playTop = -Infinity;
    for (const x of [-halfWidth, halfWidth]) {
      for (const z of [-halfDepth - 0.36, halfDepth + 0.37]) {
        point.set(x, -0.28, z).applyMatrix4(projection);
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        bottom = Math.min(bottom, point.y);
      }
      // Leave the wall above the player head open to cropping on wide screens.
      point.set(x * 0.86, 1.72, -halfDepth + 1.9).applyMatrix4(projection);
      playTop = Math.max(playTop, point.y);
    }
    const topMargin = compact ? 18 : 46;
    const bottomMargin = compact ? 15 : 34;
    const unit = Math.max((right - left) / Math.max(1, this.width - 8),
      (playTop - bottom) / Math.max(1, this.height - topMargin - bottomMargin));
    const middle = (left + right) / 2;
    this.camera.left = middle - this.width * unit / 2;
    this.camera.right = middle + this.width * unit / 2;
    this.camera.bottom = bottom - bottomMargin * unit;
    this.camera.top = this.camera.bottom + this.height * unit;
    this.camera.updateProjectionMatrix();
  }

  pickupFeedback(event: HeistEvent, match: HeistMatch): void {
    const tick = match.tick;
    if (this.polished && (event.type === 'pickup' || event.type === 'deposit')) {
      this.motions[event.seat].reach(tick, event.type === 'deposit');
      if (event.type === 'deposit') {
        const player = match.players[event.seat];
        const filing = this.filings[event.seat];
        filing.tick = tick;
        filing.desk = match.deskOf(event.seat);
        filing.heading = player.heading;
        filing.origin.set(player.position.x + Math.sin(player.heading) * FOLDER.reach, 0.737,
          player.position.z + Math.cos(player.heading) * FOLDER.reach);
        filing.plain.visible = event.points !== 2;
        filing.gold.visible = event.points === 2;
      }
    }
    if (event.type === 'deposit') this.pulse[match.deskOf(event.seat)] = tick + (event.points === 2 ? 60 : 34);
    if (event.type === 'steal') this.pulse[event.from] = tick + 22;
    if (event.type === 'hit' && event.lostCargo && this.office) {
      const player = match.players[event.seat];
      const spill = this.spills[event.seat];
      spill.tick = tick;
      spill.x = player.position.x + Math.sin(player.heading) * FOLDER.reach;
      spill.z = player.position.z + Math.cos(player.heading) * FOLDER.reach;
    }
  }

  draw(match: HeistMatch, alpha: number): void {
    const time = match.tick / HZ;
    const frame = Math.max(0, match.tick - 1 + alpha);
    if (match.tick === 0) {
      this.pulse.fill(0);
      this.spills.forEach(spill => { spill.tick = -Infinity; });
      this.filings.forEach(filing => { filing.tick = -Infinity; });
    }
    const inboxDesk = match.chaos ? this.drawOfficeEvents(match, alpha) : -1;
    const quickStep = match.arena.id === 'closing-bell' ? match.arena.quickStep : undefined;
    const refined = match.arena.id === 'closing-bell' && Boolean(match.arena.visualTest);
    for (const [i, rig] of this.rigs.entries()) {
      const player = match.players[i];
      const recoveryTicks = match.chaos ? STUMBLE_TICKS : RECOVERY_TICKS;
      const hitAge = player.recoverAt ? recoveryTicks - (player.recoverAt - match.tick) : 0;
      rig.root.visible = Boolean(match.chaos) || !player.recoverAt || hitAge < 29;
      rig.root.position.set(THREE.MathUtils.lerp(player.previous.x, player.position.x, alpha), 0,
        THREE.MathUtils.lerp(player.previous.z, player.position.z, alpha));
      const motion = this.motions[i];
      if (motion && quickStep) {
        motion.draw(rig, player, match.tick, frame, quickStep, this.reduceMotion.matches,
          gait => this.onFoot?.(match, i, gait));
        this.carried[i].position.y = this.goldCarriers[i].position.y = motion.folderY;
        this.carried[i].rotation.x = this.goldCarriers[i].rotation.x = motion.folderTilt;
      } else {
        const dragging = isBeingDragged(player, match.tick);
        const phase = quickStep ? quickStepPhase(player, match.tick) : 'ready';
        const planting = phase === 'plant';
        const stepping = phase === 'step';
        const step = player.quickStep;
        const bracing = quickStep && planting && step ? 0.4 + (match.tick - step.startedAt) / quickStep.windupTicks * 0.6 : 0;
        const lunge = quickStep && stepping && step ? 1 - (match.tick - step.burstAt) / quickStep.burstTicks * 0.48 : 0;
        const shove = player.shove;
        const shoveWeight = quickStep && shove && !player.recoverAt ? Math.max(0, 1 - (match.tick - shove.at) / quickStep.shoveTicks) : 0;
        const sway = shoveWeight && shove ? (shove.direction.x * Math.cos(player.heading) -
          shove.direction.z * Math.sin(player.heading)) * shoveWeight : 0;
        const delta = player.heading - rig.turn.rotation.y;
        if (player.dragDirection) rig.turn.rotation.y = player.dragDirection * Math.PI / 2;
        else if (this.office && (player.carrying || player.recoverAt || planting || stepping)) rig.turn.rotation.y = player.heading;
        else rig.turn.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (match.tick === 0 ? 1 : 0.29);
        const lean = Math.min(1.25, hitAge * 0.095);
        const fall = match.chaos ? Math.min(lean, (recoveryTicks - hitAge) / 8) : lean;
        const trolleyLean = dragging ? 0.16 + hitAge / TROLLEY_DRAG_TICKS * 0.20
          : Math.min(1.25, 0.36 + (hitAge - TROLLEY_DRAG_TICKS) * 0.16, (recoveryTicks - hitAge) / 8);
        rig.root.rotation.z = player.dragDirection ? -player.dragDirection * trolleyLean : 0;
        rig.turn.rotation.z = player.dragDirection ? 0 : fall;
        const stride = Math.sin(time * 15 + i * 0.9) * player.stride;
        rig.torso.position.y = 0.43 + Math.abs(stride) * 0.044 - bracing * 0.07;
        rig.torso.rotation.x = player.stride * 0.14 + bracing * 0.27 + lunge * 0.23;
        rig.torso.rotation.z = -sway * 0.23 - bracing * 0.13;
        rig.boots.forEach((boot, side) => {
          const swing = stride * (side ? 1 : -1);
          boot.position.z = dragging ? (side ? -0.16 : 0.05)
            : 0.055 + swing * 0.18 + (side ? -0.14 : 0.14) * bracing + (side ? -0.22 : 0.24) * lunge;
          boot.position.y = 0.126 + Math.max(0, swing) * 0.14;
          boot.rotation.x = swing * 0.34;
        });
        rig.arms.forEach((arm, side) => {
          const folderHeld = this.office && player.carrying;
          if (this.office) arm.position.z = folderHeld || dragging ? 0.235 : 0.01;
          arm.rotation.x = dragging ? (side ? -0.90 : -1.32)
            : player.carrying ? (folderHeld ? -1.36 : -0.9) : stride * (side ? -0.58 : 0.58);
          arm.rotation.z = player.carrying ? (side ? 0.15 : -0.15) : 0;
        });
      }
      const gold = player.carrying && player.folderPoints === 2;
      this.carried[i].visible = player.carrying && !gold;
      if (this.goldCarriers[i]) this.goldCarriers[i].visible = gold;
      const desk = match.deskOf(i);
      const pulsing = match.tick < this.pulse[desk];
      this.pads[desk].opacity = pulsing || (this.office && i === 0 && player.carrying) ? 1
        : i === 0 ? (refined ? 0.78 : 0.93) : (refined ? 0.40 : 0.66);
      if (this.office) {
        const screen = this.office.desks[desk].screen;
        screen.material = pulsing ? this.office.filedScreen :
          desk === inboxDesk ? this.office.inboxScreen : this.office.idleScreen;
      }
      this.stashes[i]?.forEach((bag, index) => { bag.visible = index < player.score; });
    }
    this.supplies.forEach((bag, index) => {
      const report = match.chaos?.alpha;
      const marked = report?.printer === index && (report.phase === 'printing' || report.phase === 'ready');
      bag.visible = match.tick >= match.supplies[index] && !marked;
      if (this.office) {
        const printer = this.office.printers[index];
        const lamp = printer.lamp.material as THREE.MeshStandardMaterial;
        const stocked = bag.visible;
        if (this.polished) {
          const feed = !marked && !this.reduceMotion.matches
            ? THREE.MathUtils.smoothstep(frame - match.supplies[index], -PRINTER_FEED_TICKS, 0) : 1;
          bag.visible = stocked || (!marked && feed > 0 && feed < 1);
          bag.position.z = printer.trayZ - (1 - feed) * 0.49;
        }
        lamp.color.set(marked ? '#ffbd52' : '#62ad80');
        lamp.emissive.set(marked ? '#ff9b29' : '#62ad80');
        lamp.emissiveIntensity = marked ? 2 : stocked ? 1.15 : this.polished && bag.visible ? 0.45 : 0;
        printer.marker.opacity = stocked ? (refined ? 0.66 : 0.87) : marked ? 0.42 : (refined ? 0.15 : 0.18);
      } else {
        bag.position.y = 0.15 + (1 + Math.sin(time * 4.4 + index)) * 0.047;
        bag.rotation.y = time * 1.05 + index;
      }
    });
    this.cars.forEach((car, i) => {
      const live = match.cars[i];
      car.visible = !!live;
      if (!live) return;
      car.position.set(THREE.MathUtils.lerp(live.previous, live.x, alpha), 0.014, live.z);
      if (this.office) {
        car.rotation.y = live.direction * Math.PI / 2;
        const model = live.kind === 'chair' ? this.signals.length : live.lane;
        const radius = live.kind === 'chair' ? CHAIR_WHEEL_RADIUS : TROLLEY_WHEEL_RADIUS;
        car.children.forEach((vehicle, index) => { vehicle.visible = index === model; });
        for (const wheel of this.wheels[i]?.[model] ?? []) {
          wheel.rotation.x = car.position.x * live.direction / radius;
        }
      } else car.rotation.y = live.direction > 0 ? 0 : Math.PI;
    });
    if (this.polished && match.arena.id === 'closing-bell') {
      for (const filing of this.filings) {
        const progress = (frame - filing.tick) / FILING_MOTION_TICKS;
        filing.root.visible = progress >= 0 && progress < 1 && !this.reduceMotion.matches;
        if (!filing.root.visible) continue;
        const desk = match.arena.desks[filing.desk];
        const t = THREE.MathUtils.smoothstep(progress, 0, 1);
        filing.root.position.set(THREE.MathUtils.lerp(filing.origin.x, desk.x, t),
          THREE.MathUtils.lerp(filing.origin.y, 0.45, t) + Math.sin(Math.PI * t) * 0.27,
          THREE.MathUtils.lerp(filing.origin.z, desk.z - 0.43, t));
        filing.root.rotation.set(Math.sin(Math.PI * t) * -0.26, THREE.MathUtils.lerp(filing.heading, 0, t), 0);
      }
    }
    this.signals.forEach((signal, i) => {
      const warning = match.nextCar[i] - match.tick <= match.trafficWarningTicks(i);
      const lit = warning || match.cars.some(car => car.lane === i);
      const material = signal.material as THREE.MeshStandardMaterial;
      const bell = match.chaos?.bells[i];
      material.emissiveIntensity = bell && Number.isFinite(bell.launchAt) ? 3.1 : lit ? 1.9 : 0.24;
      const plate = this.office?.trafficPlates?.[i];
      if (plate) {
        plate.glyph.visible = warning && match.phase !== 'result' && match.nextCar[i] <= match.endTick;
        plate.glyph.material = match.nextHazard[i] === 'chair' ? plate.chair : plate.table;
      }
    });
    for (const { pieces, tick, x, z } of this.spills) {
      const age = (match.tick - tick) / HZ;
      pieces.forEach((piece, index) => {
        piece.visible = age < 0.56;
        if (!piece.visible) return;
        const angle = index * Math.PI / 3;
        const spread = (index % 3 + 2) * age;
        piece.position.set(x + Math.sin(angle) * spread,
          Math.max(0.037, 0.65 + age * (1.2 + index * 0.19) - age * age * 7.2), z + Math.cos(angle) * spread);
        piece.rotation.set(age * (6 + index), angle + age * 4, age * (index - 2));
      });
    }
    this.renderer.render(this.scene, this.depthCamera ?? this.camera);
  }

  private drawOfficeEvents(match: HeistMatch, alpha: number): number {
    if (!match.chaos || !this.office || !this.report || !this.officeLight || this.arena.id !== 'closing-bell') return -1;
    const { swapAt, bells, loose, alpha: report } = match.chaos;
    const swapped = match.tick >= swapAt;
    if (swapped !== this.desksSwapped) {
      this.desksSwapped = swapped;
      for (const [seat, viber] of this.cast.entries()) {
        const desk = match.deskOf(seat);
        this.pads[desk].color.set(viber.color);
        this.office.desks[desk].tray.color.set(viber.color);
      }
    }
    const swapAge = match.tick - swapAt;
    const inboxDesk = swapAge >= -SWAP_NOTICE_TICKS && swapAge < INBOX_CONFIRM_TICKS ? match.nextDeskOf(0) : -1;
    const inbox = this.arena.desks[inboxDesk];
    const stock = this.supplies[report.printer];
    const marked = report.phase === 'printing' || report.phase === 'ready';
    const feedTicks = this.polished ? PRINTER_FEED_TICKS : HZ * 0.42;
    const enteringTray = report.phase === 'printing' && !this.reduceMotion.matches ?
      THREE.MathUtils.clamp(1 - (report.readyAt - match.tick) / feedTicks, 0, 1) : 0;
    this.report.folder.visible = report.phase === 'ready' || enteringTray > 0;
    this.report.folder.position.copy(stock.position);
    if (this.polished) this.report.folder.position.z = this.office.printers[report.printer].trayZ;
    if (enteringTray > 0) this.report.folder.position.z -= (1 - enteringTray) * 0.51;
    this.report.folder.quaternion.copy(stock.quaternion);
    const printer = this.arena.supplies[report.printer];
    const glow = this.reduceMotion.matches ? 0.5 : (1 + Math.sin(match.tick * 0.12)) / 2;
    this.report.halo.visible = marked;
    this.report.halo.position.set(printer.x, 0.057, printer.z);
    this.report.halo.scale.setScalar(1.02 + 0.12 * glow);
    this.report.halo.material.opacity = 0.70 + 0.25 * glow;
    const light = this.officeLight;
    if (marked) {
      light.color.set('#ffb94e');
      light.distance = 4.2;
      light.position.set(printer.x, 1.08, printer.z - 0.4);
      light.intensity = 7 + 3 * glow;
    } else if (inbox) {
      light.color.set('#ffe1af');
      light.distance = 2.85;
      light.position.set(inbox.x - 0.75, 1.04, inbox.z + 0.30);
      const settle = this.reduceMotion.matches ? 0 : Math.max(0, 1 - swapAge / (0.8 * HZ));
      light.intensity = swapAge < 0 ? 3.6 : 5.8 + 3.2 * settle;
    } else light.intensity = 0;

    for (const [i, bell] of bells.entries()) {
      const visual = this.office.bells[i];
      const countdown = bell.launchAt - match.tick;
      const queued = Number.isFinite(countdown);
      const ready = match.tick >= bell.readyAt;
      visual.knob.position.y = queued && countdown > BELL_NOTICE_TICKS - 9 ? 0.890 : 0.935;
      (visual.knob.material as THREE.MeshStandardMaterial).emissiveIntensity = queued ? 2.4 : ready ? 0.95 : 0.13;
      (visual.marker.material as THREE.MeshBasicMaterial).opacity = queued ? 1 : ready ? 0.8 : 0.26;
    }

    while (loose.length > this.dropModels.length) {
      const root = new THREE.Group();
      const plain = makeFolder();
      const gold = makeFolder(true);
      const halo = ring('#ffe7b0', 0.43, 0.043) as Halo;
      halo.position.y = 0.033;
      root.add(plain, gold, halo);
      this.scene.add(root);
      this.dropModels.push({ root, plain, gold, halo });
    }
    for (const [i, model] of this.dropModels.entries()) {
      const folder = loose[i];
      model.root.visible = Boolean(folder);
      if (!folder) continue;
      model.root.position.set(THREE.MathUtils.lerp(folder.previous.x, folder.position.x, alpha), 0,
        THREE.MathUtils.lerp(folder.previous.z, folder.position.z, alpha));
      model.plain.visible = folder.points === 1;
      model.gold.visible = folder.points === 2;
      const mesh = folder.points === 2 ? model.gold : model.plain;
      model.halo.material.color.set(folder.points === 2 ? '#ffc452' : '#fff0cf');
      if (folder.flight) {
        const airborne = match.tick < folder.pickupAt;
        const reserved = isReclaimBlocked(folder, 0, match.tick);
        const progress = airborne ? THREE.MathUtils.clamp(
          (match.tick - 1 + alpha - folder.droppedAt) / (folder.pickupAt - folder.droppedAt), 0, 1) : 1;
        const flip = this.reduceMotion.matches ? 0 : Math.sin(Math.PI * progress);
        const arc = this.reduceMotion.matches ? 0.34 : 0.82;
        mesh.position.y = 0.076 + (1 - progress) * (0.66 + 4 * arc * progress);
        mesh.rotation.x = flip * 0.72;
        mesh.rotation.y = folder.angle + folder.flight.direction * progress * (this.reduceMotion.matches ? 0.45 : 1.7);
        const landing = folder.flight.landing;
        model.halo.position.set(landing.x - model.root.position.x, 0.046, landing.z - model.root.position.z);
        if (reserved && !airborne) model.halo.material.color.set('#eea183');
        model.halo.material.opacity = airborne ? 0.34 : reserved ? 0.58 : 0.74 + glow * 0.24;
        continue;
      }
      const travel = Math.min(1, (match.tick - folder.droppedAt) / DROP_SLIDE_TICKS);
      mesh.position.y = 0.076 + (this.reduceMotion.matches ? 0 : Math.sin(travel * Math.PI) * 0.34);
      mesh.rotation.set(0, folder.angle + travel * 1.46, 0);
      model.halo.position.set(0, 0.033, 0);
      model.halo.material.opacity = 0.64 + glow * 0.30;
    }
    return inboxDesk;
  }

  project(x: number, y: number, z: number): [number, number] {
    point.set(x, y, z).project(this.depthCamera ?? this.camera);
    return [(point.x * 0.5 + 0.5) * this.width, (0.5 - point.y * 0.5) * this.height];
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.disposeStudyLighting?.();
    this.office?.textures.forEach(texture => texture.dispose());
    for (const { halo } of this.dropModels) {
      halo.geometry.dispose();
      halo.material.dispose();
    }
    this.report?.halo.geometry.dispose();
    this.report?.halo.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
