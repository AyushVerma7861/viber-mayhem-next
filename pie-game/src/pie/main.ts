import './style.css';
import chefMark from './assets/chef-mark.png?inline';
import { BakeryView } from './scene.ts';
import { PieSounds } from './audio.ts';
import { DEFAULT_MUSIC_VOLUME } from './music.ts';
import { CAMERA_IDS, courtDirection, selectCamera, type CameraId, type TeamCamera } from './team-camera.ts';
import { planFrame } from './frame-clock.ts';
import { createGameFullscreen } from './game-fullscreen.ts';
import { coverLayoutForSeed, mixNextCoverSeed } from './round-seed.ts';
import { HIT_STUN_TICKS, HZ, MOVE_SPEED, PieMatch, ROUND_TICKS, STEP, TEAMS, ZERO, LAUNCH_Y } from './simulation.ts';
import type { PieSnapshot } from './network-state.ts';
import type { PieEvent, Vec } from './simulation.ts';
import { VIBERS } from './vibers.ts';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

element<HTMLImageElement>('brand-mark').src = chefMark;
const stage = element('stage');
const canvas = element<HTMLCanvasElement>('arena');
const overlay = element('overlay');
const primary = element<HTMLButtonElement>('primary');
const restart = element<HTMLButtonElement>('restart');
const changeControls = element<HTMLButtonElement>('change-controls');
const pauseButton = element<HTMLButtonElement>('pause');
const fullscreenButton = element<HTMLButtonElement>('fullscreen');
const soundButton = element<HTMLButtonElement>('sound');
const soundSettings = element('sound-settings');
const muteSound = element<HTMLButtonElement>('mute-sound');
const touchMove = element('touch-move');
const stick = element('stick');
const thumb = element('thumb');
const notice = element('notice');
const timer = element('timer');
const clock = element('clock');
const timeFill = element('time-fill');
const countdown = element('countdown');
const scoreNodes = [element('cream-score'), element('berry-score')];
const query = new URLSearchParams(location.search);
const debugMode = query.has('debug');

// Online mode: this build is mounted in the Viber Mayhem shell. The server owns the
// match; this page only renders snapshots and reports input.
const onlineRound = query.has('online') ? Number(query.get('online')) : undefined;
const onlineSeat = Number(query.get('you') ?? 0);
const online = onlineRound !== undefined && Number.isSafeInteger(onlineRound);
const localSeat = online ? (Number.isInteger(onlineSeat) ? onlineSeat : 0) : 0;
const teamCameraId: CameraId = localSeat < 2 ? 'west' : 'east';

const cameraSetting = 'viber-mayhem-pie-camera';
const savedCamera = (() => { try { return localStorage.getItem(cameraSetting); } catch { return null; } })();
const requestedCamera = debugMode
  ? query.get('camera') ?? (CAMERA_IDS.includes(savedCamera as CameraId) ? savedCamera as CameraId : teamCameraId)
  : teamCameraId;
const yawQuery = Number(query.get('yaw'));
const pitchQuery = Number(query.get('pitch'));
const baseCamera = selectCamera(requestedCamera);
let camera: TeamCamera = {
  ...baseCamera,
  yaw: debugMode && query.has('yaw') && Number.isFinite(yawQuery) ? yawQuery : baseCamera.yaw,
  pitch: debugMode && query.has('pitch') && Number.isFinite(pitchQuery) ? pitchQuery : baseCamera.pitch,
  dist: debugMode && query.has('dist') && Number.isFinite(Number(query.get('dist'))) ? Number(query.get('dist')) : baseCamera.dist,
};
const seedQuery = Number(query.get('seed'));
const fixedSeed = debugMode && query.has('seed') && Number.isSafeInteger(seedQuery) ? seedQuery >>> 0 : undefined;
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const match = new PieMatch(fixedSeed ?? randomSeed());

const remoteTargets = match.players.map(player => ({ ...player.pos }));
let lastOnlineSend = -Infinity;
// Small visual-only prediction so input feels immediate between authoritative snapshots.
const predicted = { x: 0, z: 0 };
let consecutiveLayouts = 0;
const coarse = matchMedia('(pointer: coarse)');
const orientation = matchMedia('(orientation: portrait)');
let touchMode: boolean | undefined;
const isTouch = () => touchMode ?? (coarse.matches || navigator.maxTouchPoints > 0);

type ControlMode = 'keyboard' | 'mouse' | 'touch';
const controlSetting = 'viber-mayhem-pie-control';
const savedControl = (() => {
  try { return localStorage.getItem(controlSetting); } catch { return null; }
})();
let controlMode: ControlMode =
  savedControl === 'mouse' || savedControl === 'keyboard' || savedControl === 'touch'
    ? savedControl
    : isTouch() ? 'touch' : 'keyboard';

function setControlMode(mode: ControlMode): void {
  controlMode = mode;
  stage.dataset.control = mode;
  stage.dataset.touch = String(isTouch());
  markSelection();
  try { localStorage.setItem(controlSetting, mode); } catch { /* storage can be blocked */ }
}

function markSelection(): void {
  for (const card of document.querySelectorAll<HTMLElement>('[data-control-choice]')) {
    card.dataset.selected = String(card.dataset.controlChoice === controlMode);
  }
}

stage.dataset.control = controlMode;
markSelection();
const needsLandscape = () => isTouch() && orientation.matches;
const audioSetting = 'viber-mayhem-pie-sound';
let sound = true;
try { sound = localStorage.getItem(audioSetting) !== 'off'; } catch { /* Private file sessions can restrict storage. */ }

let view: BakeryView | undefined;
let graphicsMessage = '';
let paused = false;
let pauseReason = '';
let previousFrame = performance.now();
let remainder = 0;
let noticeUntil = 0;
let resultAt = 0;
let lastOverlay = '';
const totals = { pickups: 0, tosses: 0, splats: 0, misses: 0, crateHits: 0 };
type ThrowTrace = { position: Vec; direction: Vec; tick: number };
const playerStats = query.has('debug') ? VIBERS.map(() => ({ pickups: 0, tosses: 0, lastThrow: null as ThrowTrace | null })) : undefined;
try {
  view = new BakeryView(canvas, match, camera);
  view.reset();
} catch (error) {
  console.error(error);
  graphicsMessage = 'Open Pie in the Face in a browser with WebGL 2 enabled.';
}
function applyCamera(id: CameraId, announce = true): void {
  // Online play always looks from the local team's side; debug builds can override.
  const effective = online && !debugMode ? teamCameraId : id;
  const preset = selectCamera(effective);
  camera = { ...preset };
  view?.setAngle(camera);
  if (!online || debugMode) {
    try { localStorage.setItem(cameraSetting, effective); } catch { /* storage can be blocked */ }
  }
  for (const chip of document.querySelectorAll<HTMLElement>('[data-camera-choice]')) {
    chip.dataset.selected = String(chip.dataset.cameraChoice === effective);
  }
  if (announce && effective === id) message('Camera: ' + id.charAt(0).toUpperCase() + id.slice(1));
}

function cycleCamera(): void {
  const order = CAMERA_IDS;
  const index = order.indexOf(camera.id as CameraId);
  applyCamera(order[(index + 1) % order.length]);
}

canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  view = undefined;
  graphicsMessage = 'Graphics were interrupted. Reload this page to play again.';
  setPause(true, 'graphics');
});

const labels = VIBERS.map((viber, index) => {
  const label = document.createElement('span');
  label.className = 'marker';
  label.dataset.you = String(index === localSeat);
  label.style.setProperty('--team', TEAMS[index < 2 ? 0 : 1].ink);
  label.textContent = index === localSeat ? 'YOU' : viber.name;
  element('markers').append(label);
  return label;
});

const moveKeys: Record<string, Vec> = {
  KeyW: { x: 0, z: -1 }, ArrowUp: { x: 0, z: -1 },
  KeyS: { x: 0, z: 1 }, ArrowDown: { x: 0, z: 1 },
  KeyA: { x: -1, z: 0 }, ArrowLeft: { x: -1, z: 0 },
  KeyD: { x: 1, z: 0 }, ArrowRight: { x: 1, z: 0 },
};
const held = new Set<string>();
const THROW_DRAG_RADIUS = 10;
const PICKUP_REAIM_DISTANCE = 12;
let finger: { id: number; x: number; y: number; offset: Vec; pickupOffset?: Vec } | undefined;
let direction: Vec = ZERO;
let pendingThrow: Vec | undefined;
const isPlaying = () => !!view && match.phase === 'play' && !paused && !needsLandscape();

function clearTouch(): void {
  const id = finger?.id;
  finger = undefined;
  if (id !== undefined && touchMove.hasPointerCapture(id)) touchMove.releasePointerCapture(id);
  direction = ZERO;
  stick.dataset.active = 'false';
  stick.removeAttribute('style');
  thumb.removeAttribute('style');
}

function clearInput(): void {
  held.clear();
  clearTouch();
  pendingThrow = undefined;
}

function movement(): Vec {
  if (finger) return direction;
  let x = 0;
  let z = 0;
  for (const key of held) {
    x += moveKeys[key].x;
    z += moveKeys[key].z;
  }
  return { x: Math.sign(x), z: Math.sign(z) };
}

function queueToss(heading: Vec): void {
  if (isPlaying() && match.canToss(match.players[localSeat])) pendingThrow ??= heading;
}

let readyPosted = false;
function postPieReady(): void {
  if (!online || readyPosted) return;
  readyPosted = true;
  window.parent.postMessage({ type: 'ready' }, location.origin);
}

const controlsDialog = document.getElementById('controls-dialog') as HTMLDialogElement | null;
if (controlsDialog) {
  controlsDialog.dataset.device = isTouch() ? 'touch' : 'desktop';
  controlsDialog.addEventListener('click', event => {
    const pick = (event.target as HTMLElement).closest('[data-camera-choice]');
    if (pick instanceof HTMLElement) {
      applyCamera(pick.dataset.cameraChoice as CameraId);
      return;
    }
    const choice = (event.target as HTMLElement).closest('[data-control-choice]');
    if (choice instanceof HTMLElement) {
      setControlMode(choice.dataset.controlChoice as ControlMode);
      controlsDialog.close();
    }
  });
  element('control-close').addEventListener('click', () => controlsDialog.close());
  controlsDialog.addEventListener('close', postPieReady);
  changeControls.addEventListener('click', () => controlsDialog.showModal());
}
if (controlsDialog && savedControl === null && !isTouch() && typeof controlsDialog.showModal === 'function') {
  controlsDialog.showModal();
}
// The round clock starts when the shell receives 'ready'. Do not charge a player
// for the first-run control choice.
if (!controlsDialog?.open) postPieReady();

let hitStreak = 0;
let pointer: { x: number; y: number } | undefined;
let mouseThrowRequests = 0;
canvas.addEventListener('pointermove', event => {
  if (event.pointerType === 'touch') return;
  pointer = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointerleave', () => { pointer = undefined; });
canvas.addEventListener('pointerdown', event => {
  if (controlMode !== 'mouse' || event.pointerType === 'touch') return;
  if (event.button !== 0 && event.button !== 2) return;
  event.preventDefault();
  pointer = { x: event.clientX, y: event.clientY };
  pendingThrow ??= currentAim(courtDirection(movement(), camera));
  mouseThrowRequests++;
});
canvas.addEventListener('contextmenu', event => event.preventDefault());

// Soft snap: within 22.5 degrees of an opponent, keyboard aim locks onto them.
const SNAP_CONE = Math.cos((22.5 * Math.PI) / 180);
let aimDirection: Vec = { x: 1, z: 0 };

function snapToOpponent(direction: Vec): Vec {
  const me = match.players[localSeat];
  let best: Vec | undefined;
  let bestDot = SNAP_CONE;
  for (const other of match.players) {
    if (other.team === me.team) continue;
    const dx = other.pos.x - me.pos.x;
    const dz = other.pos.z - me.pos.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 1e-4) continue;
    const unit = { x: dx / distance, z: dz / distance };
    const dot = unit.x * direction.x + unit.z * direction.z;
    if (dot > bestDot) { bestDot = dot; best = unit; }
  }
  return best ?? direction;
}

function currentAim(move: Vec): Vec {
  if (controlMode === 'mouse' && pointer && view) {
    const point = view.deckPoint(pointer.x, pointer.y);
    if (point) {
      const me = match.players[localSeat];
      const dx = point.x - me.pos.x;
      const dz = point.z - me.pos.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.08) return { x: dx / distance, z: dz / distance };
    }
  }
  if (move.x || move.z) {
    aimDirection = move;
  }
  return controlMode === 'keyboard' ? snapToOpponent(aimDirection) : aimDirection;
}

touchMove.addEventListener('pointerdown', event => {
  if (event.pointerType === 'mouse' || finger || !isPlaying()) return;
  event.preventDefault();
  const bounds = touchMove.getBoundingClientRect();
  finger = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: ZERO };
  touchMove.setPointerCapture(event.pointerId);
  const inset = stick.offsetWidth * .5 + 4;
  stick.dataset.active = 'true';
  stick.style.left = Math.min(bounds.width - inset, Math.max(inset, event.clientX - bounds.left)) + 'px';
  stick.style.top = Math.min(bounds.height - inset, Math.max(inset, event.clientY - bounds.top)) + 'px';
});
function steerTouch(event: PointerEvent): void {
  if (event.pointerId !== finger?.id) return;
  const x = event.clientX - finger.x;
  const z = event.clientY - finger.y;
  const length = Math.hypot(x, z);
  finger.offset = { x, z };
  // An adjustment after pickup distinguishes aiming from putting the stick down at the rack.
  const pickup = finger.pickupOffset;
  if (pickup && Math.hypot(x - pickup.x, z - pickup.z) >= PICKUP_REAIM_DISTANCE) finger.pickupOffset = undefined;
  const strength = Math.min(1, Math.max(0, (length - 5) / 43)) / (length || 1);
  direction = { x: x * strength, z: z * strength };
  thumb.style.transform = 'translate(' + (direction.x * 24) + 'px,' + (direction.z * 24) + 'px)';
}
touchMove.addEventListener('pointermove', steerTouch);
touchMove.addEventListener('pointerup', event => {
  if (event.pointerId !== finger?.id) return;
  steerTouch(event);
  const { offset, pickupOffset } = finger;
  if (!pickupOffset && Math.hypot(offset.x, offset.z) >= THROW_DRAG_RADIUS) {
    queueToss(courtDirection(offset, camera));
  }
  clearTouch();
});
for (const name of ['pointercancel', 'lostpointercapture'] as const) {
  touchMove.addEventListener(name, event => {
    if (event.pointerId !== finger?.id) return;
    clearTouch();
  });
}

const audio = new PieSounds();

function unlockAudio(): void {
  if (sound) audio.unlock();
}

function soundPan(position: Vec): number {
  const point = view?.aimOrigin(position);
  return point && canvas.clientWidth ? (point.x / canvas.clientWidth - .5) * 1.15 : 0;
}

function message(text: string, duration = 850): void {
  notice.textContent = text;
  noticeUntil = performance.now() + duration;
}

function consume(event: PieEvent, now: number): void {
  switch (event.type) {
    case 'go':
      audio.tone(435, 760, .17, .075);
      break;
    case 'pickup':
      totals.pickups++;
      if (playerStats) playerStats[event.player].pickups++;
      if (event.player === localSeat) {
        if (finger) finger.pickupOffset = finger.offset;
        audio.tone(450, 890, .16, .095);
      }
      break;
    case 'toss':
      totals.tosses++;
      if (playerStats) {
        const stats = playerStats[event.player];
        const player = match.players[event.player];
        stats.tosses++;
        stats.lastThrow = { position: { ...player.pos }, direction: { ...player.facing }, tick: match.tick };
      }
      audio.tone(390, 120, .13, event.player === localSeat ? .085 : .035);
      break;
    case 'splat': {
      totals.splats++;
      view?.impact(event, match.tick, match.players[event.player].pos);
      audio.playSplat(event.player === localSeat || event.by === localSeat ? .71 : .52, soundPan(event.pos));
      if (event.player === localSeat) {
        pendingThrow = undefined;
        hitStreak = 0;
        view?.shake(.22);
        message('You got splatted!');
      } else if (event.by === localSeat) {
        hitStreak++;
        view?.shake(.13 + Math.min(.12, hitStreak * .02));
        message(hitStreak >= 2 ? 'Direct hit! ×' + hitStreak : 'Direct hit! +1');
      } else {
        view?.shake(.05);
      }
      const card = scoreNodes[event.team].parentElement!;
      card.classList.remove('pop');
      void card.offsetWidth;
      card.classList.add('pop');
      break;
    }
    case 'crate-hit':
      totals.crateHits++;
      view?.impact(event, match.tick);
      audio.noiseBurst(.065);
      audio.tone(183, 95, .085, .042);
      break;
    case 'miss':
      totals.misses++;
      view?.impact(event, match.tick);
      audio.noiseBurst(.032);
      break;
    case 'finish':
      audio.finishRoundMusic();
      resultAt = now;
      clearInput();
      [392, 494, 587, 659].forEach((note, i) => audio.tone(note, note * .99, .19, .052, i * .078));
      break;
  }
}

const active = () => match.phase === 'ready' || match.phase === 'play';
const fullscreen = createGameFullscreen(element('shell'), value => {
  fullscreenButton.setAttribute('aria-pressed', String(value));
}, message);
fullscreenButton.addEventListener('click', event => {
  void fullscreen.toggle();
  if (event.detail) fullscreenButton.blur();
});

function setPause(value: boolean, reason = 'manual'): void {
  if (online && value && reason === 'manual') return;
  if (!active() || (!value && needsLandscape())) return;
  paused = value;
  pauseReason = value ? reason : '';
  remainder = 0;
  clearInput();
  previousFrame = performance.now();
  audio.setEnabled(sound && !paused);
  updateUI(previousFrame);
  if (paused && !needsLandscape() && !graphicsMessage) primary.focus({ preventScroll: true });
}

function applyPieSnapshot(snapshot: PieSnapshot): void {
  if (!online || snapshot.round !== onlineRound) return;
  const view = snapshot.view;
  match.seed = view.seed;
  match.tick = view.tick;
  match.phase = view.phase;
  match.scores = [view.scores[0], view.scores[1]];
  match.winner = view.winner;
  match.conveyorOffset = view.conveyorOffset;
  for (const player of view.players) {
    const local = match.players[player.id];
    if (!local) continue;
    local.facing = { ...player.facing };
    local.loaded = player.loaded;
    local.hits = player.hits;
    local.stunnedUntil = player.stunnedUntil;
    local.tossAt = player.tossAt;
    remoteTargets[player.id] = { ...player.pos };
  }
  match.crates = view.crates.map(crate => ({ ...crate }));
  match.ovens = view.ovens.map(oven => ({ ...oven, pos: { ...oven.pos } }));
  match.shots = view.shots.map(shot => ({ ...shot, pos: { ...shot.pos }, direction: { ...shot.direction } }));
  predicted.x *= .35;
  predicted.z *= .35;
  for (const event of snapshot.events) consume(event, performance.now());
}

function postPieInput(move: Vec, aim: Vec, toss: boolean): void {
  if (!online) return;
  const now = performance.now();
  // A throw is never throttled away.
  if (!toss && now - lastOnlineSend < 33) return;
  lastOnlineSend = now;
  const lead = MOVE_SPEED * STEP * 2.2;
  predicted.x += move.x * lead;
  predicted.z += move.z * lead;
  const reach = Math.hypot(predicted.x, predicted.z);
  if (reach > .42) {
    predicted.x *= .42 / reach;
    predicted.z *= .42 / reach;
  }
  window.parent.postMessage({
    type: 'input', round: onlineRound, toss,
    move: { x: move.x, z: move.z },
    aim: { direction: { x: aim.x, z: aim.z } },
  }, location.origin);
}

if (window.parent !== window) {
  window.parent.postMessage({ type: 'mounted' }, location.origin);
}

if (online) {
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !event.data || typeof event.data !== 'object') return;
    const data = event.data as {
      type?: string; snapshot?: PieSnapshot; message?: string;
      channel?: 'music' | 'effects'; level?: number; music?: number; effects?: number;
    };
    if (data.type === 'snapshot' && data.snapshot) applyPieSnapshot(data.snapshot);
    if (data.type === 'connection') showConnectionNotice(data.message ?? '');
    if (data.type === 'volume' && data.channel && typeof data.level === 'number') {
      applyHostVolume(data.channel, data.level);
    }
    if (data.type === 'start') {
      if (typeof data.music === 'number') applyHostVolume('music', data.music);
      if (typeof data.effects === 'number') applyHostVolume('effects', data.effects);
    }
  });
}

function showConnectionNotice(message: string): void {
  let banner = document.getElementById('online-connection');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'online-connection';
    banner.setAttribute('role', 'status');
    Object.assign(banner.style, {
      position: 'absolute', left: '50%', bottom: '18px', transform: 'translateX(-50%)',
      padding: '8px 16px', borderRadius: '12px', background: 'rgba(36,22,28,.88)',
      color: '#ffe8cf', font: '600 14px system-ui, sans-serif', zIndex: '20', pointerEvents: 'none',
    });
    stage.appendChild(banner);
  }
  banner.textContent = message;
  banner.hidden = !message;
}

function applyHostVolume(channel: 'music' | 'effects', level: number): void {
  if (!Number.isFinite(level)) return;
  volumes[channel] = Math.max(0, Math.min(1, level));
  const slider = element<HTMLInputElement>(channel + '-volume');
  slider.value = String(Math.round(volumes[channel] * 100));
  element(channel + '-value').textContent = slider.value + '%';
  audio.setVolumes(volumes.music, volumes.effects);
}

function startRound(): void {
  if (online || graphicsMessage || needsLandscape()) return;
  unlockAudio();
  audio.clear();
  const nextSeed = match.phase === 'lobby'
    ? match.seed
    : fixedSeed ?? mixNextCoverSeed(randomSeed(), match.seed, consecutiveLayouts);
  consecutiveLayouts = coverLayoutForSeed(nextSeed) === match.coverLayout ? consecutiveLayouts + 1 : 1;
  match.start(nextSeed);
  view?.reset();
  totals.pickups = totals.tosses = totals.splats = totals.misses = totals.crateHits = 0;
  playerStats?.forEach(stats => { stats.pickups = stats.tosses = 0; stats.lastThrow = null; });
  notice.textContent = '';
  clearInput();
  paused = false;
  pauseReason = '';
  remainder = 0;
  previousFrame = performance.now();
  audio.startRoundMusic();
  audio.setEnabled(sound);
  scoreNodes.forEach(node => node.parentElement!.classList.remove('pop'));
  primary.blur();
  restart.blur();
  updateUI(previousFrame);
}

const volumes = { music: DEFAULT_MUSIC_VOLUME, effects: 1 };
for (const channel of ['music', 'effects'] as const) {
  const key = 'viber-mayhem-pie-' + channel + '-volume';
  const slider = element<HTMLInputElement>(channel + '-volume');
  const label = element(channel + '-value');
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null && Number.isFinite(Number(saved))) slider.value = saved;
    else slider.value = String(Math.round(volumes[channel] * 100));
  } catch { /* Use the starting mix when storage is blocked. */ }
  const sync = () => {
    volumes[channel] = slider.valueAsNumber / 100;
    label.textContent = slider.value + '%';
    audio.setVolumes(volumes.music, volumes.effects);
  };
  sync();
  slider.addEventListener('input', () => {
    sync();
    try { localStorage.setItem(key, slider.value); } catch { /* Keep the current level. */ }
  });
}

function setSoundSettings(open: boolean): void {
  soundSettings.hidden = !open;
  soundButton.setAttribute('aria-expanded', String(open));
  if (open) clearInput();
}

function syncSoundButton(): void {
  soundButton.setAttribute('aria-label', sound ? 'Sound settings' : 'Sound settings, muted');
  soundButton.querySelector('b')!.textContent = sound ? '♪' : '×';
  soundButton.querySelector('span')!.textContent = sound ? 'Sound' : 'Muted';
  muteSound.textContent = sound ? 'Mute all' : 'Unmute all';
}

soundButton.addEventListener('click', event => {
  setSoundSettings(soundSettings.hidden);
  if (soundSettings.hidden && event.detail) soundButton.blur();
});
muteSound.addEventListener('click', () => {
  sound = !sound;
  try { localStorage.setItem(audioSetting, sound ? 'on' : 'off'); } catch { /* Keep the current mute setting. */ }
  if (sound && active()) unlockAudio();
  audio.setEnabled(sound && !paused);
  syncSoundButton();
});
document.addEventListener('pointerdown', event => {
  if (!soundSettings.hidden && event.target instanceof Node &&
    !soundSettings.contains(event.target) && !soundButton.contains(event.target)) setSoundSettings(false);
});
syncSoundButton();

primary.addEventListener('click', () => {
  if (online && match.phase === 'results') {
    window.parent.postMessage({ type: 'room' }, location.origin);
    return;
  }
  if (paused) {
    unlockAudio();
    setPause(false);
    primary.blur();
  } else startRound();
});
restart.addEventListener('click', startRound);
pauseButton.addEventListener('click', event => {
  setPause(!paused);
  if (!paused && event.detail) pauseButton.blur();
});
window.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  if (!soundSettings.hidden && event.code === 'Escape') {
    event.preventDefault();
    setSoundSettings(false);
    soundButton.focus({ preventScroll: true });
    return;
  }
  if (!soundSettings.hidden && event.target instanceof Node &&
    (soundSettings.contains(event.target) || soundButton.contains(event.target))) return;
  const buttonFocused = event.target instanceof HTMLButtonElement;
  if (moveKeys[event.code] && active()) {
    event.preventDefault();
    if (!paused && !needsLandscape()) held.add(event.code);
  } else if (event.code === 'Space' && active() && !buttonFocused && controlMode !== 'mouse') {
    event.preventDefault();
    if (!event.repeat && !finger) {
      const move = courtDirection(movement(), camera);
      queueToss(move.x || move.z ? move : match.players[localSeat].facing);
    }
  } else if (event.code === 'Enter' && !event.repeat && !buttonFocused && !overlay.hidden && !primary.hidden) {
    event.preventDefault();
    primary.click();
  } else if (event.code === 'Escape' && !event.repeat && active() && !needsLandscape()) {
    setPause(!paused);
  } else if (event.code === 'KeyR' && !event.repeat && (paused || match.phase === 'results')) {
    startRound();
  }
});
window.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch' || event.pointerType === 'mouse') {
    const nextTouch = event.pointerType === 'touch';
    if (nextTouch !== isTouch()) clearInput();
    touchMode = nextTouch;
    updateUI(performance.now());
  }
}, { capture: true });
window.addEventListener('keyup', event => held.delete(event.code));
window.addEventListener('blur', () => { if (active() && !paused && !fullscreen.active) setPause(true, 'focus'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && active() && !paused) setPause(true, 'visibility'); });
for (const item of [coarse, orientation]) {
  item.addEventListener('change', () => {
    if (needsLandscape() && active() && !paused) setPause(true, 'orientation');
    else updateUI(performance.now());
  });
}

function updateOverlay(now: number): void {
  const state = graphicsMessage ? 'graphics' : needsLandscape() ? 'rotate' :
    paused ? 'paused' : !online && match.phase === 'lobby' ? 'lobby' :
      match.phase === 'results' && now - resultAt >= 430 ? 'result' : '';
  overlay.hidden = state === '';
  if (lastOverlay === state) return;
  lastOverlay = state;
  if (!state) return;

  const title = element('overlay-title');
  const copy = element('overlay-copy');
  element('hero-pie').hidden = state !== 'lobby' && state !== 'result';
  element('intro-controls').hidden = state !== 'lobby';
  element('final-score').hidden = state !== 'result';
  restart.hidden = state !== 'paused';
  changeControls.hidden = state !== 'paused';
  primary.hidden = state === 'rotate' || state === 'graphics';

  switch (state) {
    case 'lobby':
      primary.textContent = 'Start round';
      break;
    case 'paused':
      title.textContent = 'Round paused';
      copy.textContent = 'The clock and pies are paused.';
      primary.textContent = 'Resume';
      break;
    case 'result': {
      title.textContent = match.winner === null ? 'It’s a tie!' : TEAMS[match.winner].name + ' wins!';
      const hits = match.players[localSeat].hits;
      const teamName = TEAMS[localSeat < 2 ? 0 : 1].name;
      copy.textContent = online
        ? hits === 1 ? 'You landed 1 hit for ' + teamName + '.' : 'You landed ' + hits + ' hits for ' + teamName + '.'
        : hits === 1 ? 'You landed 1 hit for Cream.' : 'You landed ' + hits + ' hits for Cream.';
      element('final-cream').textContent = String(match.scores[0]);
      element('final-berry').textContent = String(match.scores[1]);
      primary.textContent = online ? 'Back to room' : 'Play again';
      primary.focus({ preventScroll: true });
      break;
    }
    case 'rotate':
      title.textContent = 'Rotate to play';
      copy.textContent = 'Turn your device sideways for the full arena.';
      break;
    case 'graphics':
      title.textContent = 'Graphics unavailable';
      copy.textContent = graphicsMessage;
      break;
  }
  if (state === 'lobby') {
    title.textContent = 'Pie in the Face';
    copy.textContent = 'Grab a pie from a lit table and splat the other team.';
  }
}

function updateUI(now: number): void {
  const playable = isPlaying();
  stage.dataset.phase = match.phase;
  stage.dataset.touch = String(isTouch());
  stage.dataset.paused = String(paused);
  stage.dataset.pauseReason = pauseReason;
  pauseButton.disabled = !active() || needsLandscape() || !view;
  pauseButton.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  pauseButton.title = paused ? 'Resume' : 'Pause';
  pauseButton.querySelector('span')!.textContent = paused ? 'Resume' : 'Pause';
  pauseButton.querySelector('b')!.textContent = paused ? '▷' : 'Ⅱ';
  touchMove.hidden = !playable || !isTouch();
  element('scoreboard').hidden = match.phase === 'lobby' || !view;
  element('bottom-hud').hidden = !playable;
  element('markers').hidden = match.phase === 'lobby' || match.phase === 'results' || needsLandscape() || !view;
  const human = match.players[localSeat];
  const readyToToss = match.canToss(human);
  element('ammo').dataset.loaded = String(readyToToss);
  let ammo = human.stunnedUntil > match.tick ? 'Splatted' : human.loaded ? 'Pie ready' : 'Find a pie';
  if (readyToToss && finger && Math.hypot(finger.offset.x, finger.offset.z) >= THROW_DRAG_RADIUS) {
    ammo = finger.pickupOffset ? 'Adjust to aim' : 'Release to throw';
  }
  if (element('ammo-label').textContent !== ammo) element('ammo-label').textContent = ammo;
  const seconds = Math.ceil(match.remaining / HZ);
  const clockText = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  if (clock.textContent !== clockText) clock.textContent = clockText;
  timer.dataset.urgent = String(seconds <= 10 && match.phase === 'play');
  timeFill.style.transform = 'scaleX(' + match.remaining / ROUND_TICKS + ')';
  for (const [team, node] of scoreNodes.entries()) {
    const score = String(match.scores[team]);
    if (node.textContent !== score) node.textContent = score;
  }
  for (const [i, label] of labels.entries()) {
    label.dataset.stun = String(match.tick - match.players[i].hitAt < HIT_STUN_TICKS);
    view?.project(i, label);
  }
  const ready = match.phase === 'ready' && !paused;
  const go = match.phase === 'play' && match.tick < HZ * 3 + 27 && !paused;
  countdown.hidden = !(ready || go);
  if (ready || go) countdown.textContent = ready ? String(Math.ceil(match.readyIn / HZ)) : 'GO';
  if (notice.textContent && now >= noticeUntil) notice.textContent = '';
  updateOverlay(now);
}

if (debugMode) {
  Object.assign(globalThis, {
    readPieState: () => ({
      tick: match.tick, phase: match.phase, seed: match.seed, paused, pauseReason,
      coverLayout: match.coverLayout,
      crates: match.crates.map(crate => ({ id: crate.id, x: crate.x, z: crate.z })),
      scores: [...match.scores], winner: match.winner, remaining: match.remaining, totals: { ...totals },
      players: match.players.map(player => ({
        id: player.id, team: player.team, loaded: player.loaded, hits: player.hits, position: { ...player.pos },
        facing: { ...player.facing }, stunned: player.stunnedUntil > match.tick,
        mode: match.botMode(player.id), ...playerStats?.[player.id],
      })),
      ovens: match.ovens.map(oven => ({ position: { ...oven.pos }, refillAt: oven.refillAt })),
      shots: match.shots.map(shot => ({ ...shot, y: LAUNCH_Y, pos: { ...shot.pos }, direction: { ...shot.direction } })),
      camera: view?.framing(), visuals: view?.impactState(), aimOrigin: view?.aimOrigin(match.players[localSeat].pos),
      mouseThrowRequests,
    }),
  });
}

function frame(now: number): void {
  if (!paused && active() && needsLandscape()) setPause(true, 'orientation');
  if (!paused && view && active()) {
    const plan = planFrame(remainder, (now - previousFrame) / 1000);
    if (plan.interrupted) setPause(true, 'frame-gap');
    else {
      remainder = plan.remainder;
      const move = courtDirection(movement(), camera);
      const aim = currentAim(move);
      if (online) {
        const toss = !!pendingThrow;
        pendingThrow = undefined;
        postPieInput(move, aim, toss);
        // Smooth the authoritative positions so 20 Hz snapshots read as 60 Hz motion.
        for (const player of match.players) {
          player.prev = { ...player.pos };
          const target = remoteTargets[player.id];
          player.pos = {
            x: player.pos.x + (target.x - player.pos.x) * .38,
            z: player.pos.z + (target.z - player.pos.z) * .38,
          };
        }
      } else {
        for (let remaining = plan.steps; remaining > 0 && active(); remaining--) {
          const toss = !!pendingThrow;
          pendingThrow = undefined;
          match.step({ move, aim: { direction: aim }, toss });
          for (const event of match.events) consume(event, now);
        }
      }
    }
  }
  previousFrame = now;
  const renderOffset = online ? { ...predicted } : undefined;
  if (renderOffset) {
    const own = match.players[localSeat];
    own.pos = { x: own.pos.x + renderOffset.x, z: own.pos.z + renderOffset.z };
  }
  view?.render(match, now, online || paused || !active() ? 1 : remainder / STEP, paused || match.phase === 'results');
  if (renderOffset) {
    const own = match.players[localSeat];
    own.pos = { x: own.pos.x - renderOffset.x, z: own.pos.z - renderOffset.z };
    predicted.x *= .93;
    predicted.z *= .93;
  }
  updateUI(now);
  if (query.get('debug') === 'overlay') {
    const debug = element('debug');
    debug.hidden = false;
    debug.textContent = 'seed ' + match.seed + ' · tick ' + match.tick + '\n' +
      totals.tosses + ' tossed · ' + totals.splats + ' splats';
  }
  requestAnimationFrame(frame);
}
updateUI(previousFrame);
requestAnimationFrame(frame);

