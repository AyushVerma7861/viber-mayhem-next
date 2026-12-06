import './style.css';
import { BakeryView } from './scene.ts';
import { planFrame } from './frame-clock.ts';
import { createGameFullscreen } from './game-fullscreen.ts';
import { HIT_STUN_TICKS, HZ, PieMatch, ROUND_TICKS, STEP, TEAMS, ZERO, shotHeight } from './simulation.ts';
import type { PieEvent, Vec } from './simulation.ts';
import { VIBERS } from './vibers.ts';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const stage = element('stage');
const canvas = element<HTMLCanvasElement>('arena');
const overlay = element('overlay');
const primary = element<HTMLButtonElement>('primary');
const restart = element<HTMLButtonElement>('restart');
const pauseButton = element<HTMLButtonElement>('pause');
const fullscreenButton = element<HTMLButtonElement>('fullscreen');
const soundButton = element<HTMLButtonElement>('sound');
const tossButton = element<HTMLButtonElement>('toss');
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
const seedQuery = Number(query.get('seed'));
const seed = () => query.has('seed') && Number.isSafeInteger(seedQuery)
  ? seedQuery >>> 0
  : crypto.getRandomValues(new Uint32Array(1))[0];
const match = new PieMatch(seed());
const coarse = matchMedia('(pointer: coarse)');
const orientation = matchMedia('(orientation: portrait)');
let touchMode: boolean | undefined;
const isTouch = () => touchMode ?? (coarse.matches && navigator.maxTouchPoints > 0);
const needsLandscape = () => isTouch() && orientation.matches;

type ControlMode = 'keyboard' | 'mouse' | 'touch';
const controlSetting = 'viber-mayhem-pie-control';
const savedControl = (() => {
  try { return localStorage.getItem(controlSetting); } catch { return null; }
})();
let controlMode: ControlMode =
  savedControl === 'mouse' || savedControl === 'keyboard' || savedControl === 'touch'
    ? savedControl
    : isTouch() ? 'touch' : 'keyboard';

function applyControl(mode: ControlMode): void {
  controlMode = mode;
  stage.dataset.control = mode;
}

function saveControl(mode: ControlMode): void {
  applyControl(mode);
  try { localStorage.setItem(controlSetting, mode); } catch { /* private sessions can restrict storage */ }
}

applyControl(controlMode);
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
let tossUntil = -1;
let lastOverlay = '';
const totals = { pickups: 0, tosses: 0, splats: 0, misses: 0 };
const playerStats = query.has('debug') ? VIBERS.map(() => ({ pickups: 0, tosses: 0 })) : undefined;
try {
  view = new BakeryView(stage, canvas, match);
  view.reset();
} catch (error) {
  console.error(error);
  graphicsMessage = 'Open Pie in the Face in a browser with WebGL 2 enabled.';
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
  label.dataset.you = String(index === 0);
  label.style.setProperty('--team', TEAMS[index < 2 ? 0 : 1].ink);
  label.textContent = index === 0 ? 'YOU' : viber.name;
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
let finger: { id: number; x: number; y: number } | undefined;
let direction: Vec = ZERO;
let pointerAim: Vec | undefined;

const controlsDialog = element<HTMLDialogElement>('controls-dialog');
controlsDialog.addEventListener('click', event => {
  const choice = (event.target as HTMLElement).closest('[data-control-choice]');
  if (choice instanceof HTMLElement) saveControl(choice.dataset.controlChoice as ControlMode);
});
if (savedControl === null && typeof controlsDialog.showModal === 'function') controlsDialog.showModal();

canvas.addEventListener('pointermove', event => {
  if (controlMode !== 'mouse') return;
  pointerAim = view?.aimPoint(event.clientX, event.clientY);
});
canvas.addEventListener('pointerleave', () => { pointerAim = undefined; });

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
  tossUntil = -1;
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

function queueToss(): void {
  if (!paused && !needsLandscape() && match.phase === 'play') tossUntil = match.tick + 11;
}

touchMove.addEventListener('pointerdown', event => {
  if (event.pointerType === 'mouse' || finger) return;
  event.preventDefault();
  const bounds = touchMove.getBoundingClientRect();
  finger = { id: event.pointerId, x: event.clientX, y: event.clientY };
  touchMove.setPointerCapture(event.pointerId);
  const inset = stick.offsetWidth * .5 + 4;
  stick.dataset.active = 'true';
  stick.style.left = Math.min(bounds.width - inset, Math.max(inset, event.clientX - bounds.left)) + 'px';
  stick.style.top = Math.min(bounds.height - inset, Math.max(inset, event.clientY - bounds.top)) + 'px';
});
touchMove.addEventListener('pointermove', event => {
  if (event.pointerId !== finger?.id) return;
  const x = event.clientX - finger.x;
  const z = event.clientY - finger.y;
  const length = Math.hypot(x, z);
  const strength = Math.min(1, Math.max(0, (length - 5) / 43)) / (length || 1);
  direction = { x: x * strength, z: z * strength };
  thumb.style.transform = 'translate(' + (direction.x * 24) + 'px,' + (direction.z * 24) + 'px)';
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
  touchMove.addEventListener(name, event => { if (event.pointerId === finger?.id) clearTouch(); });
}
tossButton.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  event.preventDefault();
  queueToss();
});
tossButton.addEventListener('click', event => { if (event.detail === 0) queueToss(); });

let audio: AudioContext | undefined;
let volume: GainNode | undefined;
let noise: AudioBuffer | undefined;

function unlockAudio(): void {
  if (!sound || !window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    volume = audio.createGain();
    volume.gain.value = .72;
    volume.connect(audio.destination);
    noise = audio.createBuffer(1, Math.floor(audio.sampleRate * .15), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  }
  if (audio.state === 'suspended') void audio.resume().catch(() => {});
}

function tone(from: number, to: number, duration: number, peak: number, delay = 0): void {
  if (!sound || audio?.state !== 'running' || !volume) return;
  const oscillator = audio.createOscillator();
  const envelope = audio.createGain();
  const start = audio.currentTime + delay;
  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
  envelope.gain.setValueAtTime(0.0001, start);
  envelope.gain.linearRampToValueAtTime(peak, start + .008);
  envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
  oscillator.connect(envelope).connect(volume);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function splat(peak: number): void {
  if (!sound || audio?.state !== 'running' || !noise || !volume) return;
  const play = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const envelope = audio.createGain();
  const now = audio.currentTime;
  play.buffer = noise;
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2250, now);
  filter.frequency.exponentialRampToValueAtTime(330, now + .135);
  envelope.gain.setValueAtTime(peak, now);
  envelope.gain.exponentialRampToValueAtTime(.0001, now + .145);
  play.connect(filter).connect(envelope).connect(volume);
  play.start();
}

function message(text: string, duration = 850): void {
  notice.textContent = text;
  noticeUntil = performance.now() + duration;
}

function consume(event: PieEvent, now: number): void {
  switch (event.type) {
    case 'go':
      tone(435, 760, .17, .075);
      break;
    case 'pickup':
      totals.pickups++;
      if (playerStats) playerStats[event.player].pickups++;
      if (event.player === 0) tone(450, 890, .16, .095);
      break;
    case 'toss':
      totals.tosses++;
      if (playerStats) playerStats[event.player].tosses++;
      if (event.player === 0) tossUntil = -1;
      tone(390, 120, .13, event.player === 0 ? .085 : .035);
      break;
    case 'splat': {
      totals.splats++;
      view?.impact(event, match.tick);
      splat(.13);
      tone(158, 67, .16, .08);
      if (event.player === 0) {
        tossUntil = -1;
        message('You got splatted!');
      } else if (event.by === 0) message('Direct hit! +1');
      const card = scoreNodes[event.team].parentElement!;
      card.classList.remove('pop');
      void card.offsetWidth;
      card.classList.add('pop');
      break;
    }
    case 'miss':
      totals.misses++;
      view?.impact(event, match.tick);
      splat(.032);
      break;
    case 'finish':
      resultAt = now;
      clearInput();
      [392, 494, 587, 659].forEach((note, i) => tone(note, note * .99, .19, .052, i * .078));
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
  if (!active() || (!value && needsLandscape())) return;
  paused = value;
  pauseReason = value ? reason : '';
  remainder = 0;
  clearInput();
  previousFrame = performance.now();
  if (volume && audio) volume.gain.setValueAtTime(paused || !sound ? 0 : .72, audio.currentTime);
  updateUI(previousFrame);
  if (paused && !needsLandscape() && !graphicsMessage) primary.focus({ preventScroll: true });
}

function startRound(): void {
  if (graphicsMessage || needsLandscape()) return;
  unlockAudio();
  match.start(match.phase === 'lobby' ? match.seed : seed());
  view?.reset();
  totals.pickups = totals.tosses = totals.splats = totals.misses = 0;
  playerStats?.forEach(stats => { stats.pickups = stats.tosses = 0; });
  notice.textContent = '';
  clearInput();
  paused = false;
  pauseReason = '';
  remainder = 0;
  previousFrame = performance.now();
  if (volume && audio) volume.gain.setValueAtTime(sound ? .72 : 0, audio.currentTime);
  scoreNodes.forEach(node => node.parentElement!.classList.remove('pop'));
  primary.blur();
  restart.blur();
  updateUI(previousFrame);
}

function syncSoundButton(): void {
  const name = sound ? 'Mute sound' : 'Unmute sound';
  soundButton.setAttribute('aria-pressed', String(!sound));
  soundButton.setAttribute('aria-label', name);
  soundButton.title = name;
  soundButton.querySelector('b')!.textContent = sound ? '♪' : '×';
  soundButton.querySelector('span')!.textContent = sound ? 'Sound' : 'Muted';
}
soundButton.addEventListener('click', event => {
  sound = !sound;
  try { localStorage.setItem(audioSetting, sound ? 'on' : 'off'); } catch { /* The current session still updates. */ }
  if (sound) unlockAudio();
  if (volume && audio) volume.gain.setValueAtTime(sound && !paused ? .72 : 0, audio.currentTime);
  syncSoundButton();
  if (event.detail) soundButton.blur();
});
syncSoundButton();

primary.addEventListener('click', () => {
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
  if (moveKeys[event.code] && active()) {
    event.preventDefault();
    if (!paused && !needsLandscape()) held.add(event.code);
  } else if (event.code === 'Space' && active() && !paused && !(event.target instanceof HTMLButtonElement)) {
    event.preventDefault();
    if (!event.repeat) queueToss();
  } else if (event.code === 'Escape' && !event.repeat && active() && !needsLandscape()) {
    setPause(!paused);
  } else if (event.code === 'KeyR' && !event.repeat && (paused || match.phase === 'results')) {
    startRound();
  }
});
window.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch' || event.pointerType === 'mouse') {
    touchMode = event.pointerType === 'touch';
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
    paused ? 'paused' : match.phase === 'lobby' ? 'lobby' :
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
      const hits = match.players[0].hits;
      copy.textContent = hits === 1 ? 'You landed 1 hit for Cream.' : 'You landed ' + hits + ' hits for Cream.';
      element('final-cream').textContent = String(match.scores[0]);
      element('final-berry').textContent = String(match.scores[1]);
      primary.textContent = 'Play again';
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
  const playable = match.phase === 'play' && !paused && !needsLandscape() && !!view;
  stage.dataset.phase = match.phase;
  stage.dataset.touch = String(isTouch());
  stage.dataset.paused = String(paused);
  stage.dataset.pauseReason = pauseReason;
  pauseButton.disabled = !active() || needsLandscape() || !view;
  pauseButton.setAttribute('aria-label', paused ? 'Resume' : 'Pause');
  pauseButton.title = paused ? 'Resume' : 'Pause';
  pauseButton.querySelector('span')!.textContent = paused ? 'Resume' : 'Pause';
  pauseButton.querySelector('b')!.textContent = paused ? '▷' : 'Ⅱ';
  touchMove.hidden = tossButton.hidden = !playable || !isTouch();
  element('scoreboard').hidden = match.phase === 'lobby' || !view;
  element('bottom-hud').hidden = !playable;
  element('markers').hidden = match.phase === 'lobby' || match.phase === 'results' || needsLandscape() || !view;
  const human = match.players[0];
  const readyToToss = match.canToss(human);
  tossButton.dataset.ready = String(readyToToss);
  element('ammo').dataset.loaded = String(readyToToss);
  const ammo = human.stunnedUntil > match.tick ? 'Splatted' : readyToToss ? 'Pie ready' : human.loaded ? 'Holding a pie' : 'Find a pie';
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

if (query.has('debug')) {
  Object.assign(globalThis, {
    readPieState: () => ({
      tick: match.tick, phase: match.phase, seed: match.seed, paused, pauseReason,
      scores: [...match.scores], winner: match.winner, remaining: match.remaining, totals: { ...totals },
      players: match.players.map(player => ({
        id: player.id, team: player.team, loaded: player.loaded, hits: player.hits, position: { ...player.pos },
        facing: { ...player.facing }, stunned: player.stunnedUntil > match.tick,
        mode: match.botMode(player.id), ...playerStats?.[player.id],
      })),
      ovens: match.ovens.map(oven => ({ position: { ...oven.pos }, refillAt: oven.refillAt })),
      shots: match.shots.map(shot => ({ ...shot, y: shotHeight(shot.age), pos: { ...shot.pos }, direction: { ...shot.direction } })),
      camera: view?.framing(),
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
      const human = match.players[0];
      const aim = controlMode === 'mouse' && pointerAim && human
        ? { x: pointerAim.x - human.pos.x, z: pointerAim.z - human.pos.z }
        : undefined;
      for (let remaining = plan.steps; remaining > 0 && active(); remaining--) {
        match.step({ move: movement(), aim, toss: match.tick <= tossUntil });
        for (const event of match.events) consume(event, now);
      }
    }
  }
  previousFrame = now;
  view?.render(match, now, paused || !active() ? 1 : remainder / STEP, paused || match.phase === 'results');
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

