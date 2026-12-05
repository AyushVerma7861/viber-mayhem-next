import './style.css';
import { planFrame } from '../frame-clock.ts';
import type { createGameFullscreen } from '../game-fullscreen.ts';
import { HZ, STEP } from '../simulation.ts';
import type { Vec } from '../simulation.ts';
import { viberParty } from '../vibers.ts';
import type { Viber } from '../vibers.ts';
import { HEIST_ARENAS, OFFICE_CAMERA_STUDIES } from './arena.ts';
import type { HeistArena, Office, OfficeCameraStudy } from './arena.ts';
import {
  BELL_NOTICE_TICKS, canQuickStep, HeistMatch, isBeingDragged, isReclaimBlocked, quickStepPhase, READY_TICKS, SWAP_NOTICE_TICKS,
} from './simulation.ts';
import type { HeistEvent } from './simulation.ts';
import type { HeistView as HeistFrame } from './network-state.ts';
import { HeistView, INBOX_CONFIRM_TICKS } from './view.ts';
import closingBellImage from '../assets/closing-bell-cover.webp';
import closingBell3dImage from '../assets/closing-bell-3d-cover.webp?inline';
import overheadImage from '../assets/closing-bell-overhead-cover.webp?inline';
import trolleyImage from '../assets/closing-bell-trolley-cover.webp?inline';
import visualTestImage from '../assets/closing-bell-visual-test-cover.webp?inline';
import officeViewImage from '../assets/closing-bell-office-view-cover.webp?inline';
import polishedOfficeImage from '../assets/closing-bell-polish-cover.webp?inline';
import mixedTrafficImage from '../assets/closing-bell-mixed-traffic-cover.webp?inline';
import depthPassImage from '../assets/closing-bell-depth-cover.webp?inline';
import cameraStudyImage from '../assets/closing-bell-camera-study-cover.webp?inline';
import { OfficeAudio } from './office-audio.ts';
import marketImage from '../assets/bank-heist-market.webp?inline';
import vaultImage from '../assets/bank-heist-vault.webp?inline';

export const bankHeistCover = marketImage;
export const closingBellCover = closingBellImage;
export const closingBellCameraStudyCover = cameraStudyImage;
const covers = { market: marketImage, vault: vaultImage, 'closing-bell': closingBellCover };
const officeCovers = { overhead: overheadImage, 'low-angle': closingBell3dImage };
const deskNames = ['left corner desk', 'left inside desk', 'right inside desk', 'right corner desk'];
const stepSteeringHint = 'Steer to Quick Step';
const officeNotes: Partial<Record<HeistEvent['type'], readonly number[]>> = {
  'swap-notice': [247, 370],
  'desk-swap': [349, 262, 440, 587],
  'alpha-printing': [392, 587, 784, 1175],
  'alpha-ready': [659, 988, 1319],
  bell: [615, 1341, 1687],
  'quick-step': [126],
  'shoulder-bump': [107],
};
const movement: Record<string, Vec> = {
  KeyW: { x: 0, z: -1 }, ArrowUp: { x: 0, z: -1 },
  KeyA: { x: -1, z: 0 }, ArrowLeft: { x: -1, z: 0 },
  KeyS: { x: 0, z: 1 }, ArrowDown: { x: 0, z: 1 },
  KeyD: { x: 1, z: 0 }, ArrowRight: { x: 1, z: 0 },
};

type Options = {
  selected: Viber;
  newSeed(): number;
  sound(): boolean;
  toggleSound(): void;
  setMatchMusic?(playing: boolean): void;
  debug: boolean;
  closingBell?: { arena: Office; startImmediately: boolean; fullscreen: ReturnType<typeof createGameFullscreen> };
  remote?: {
    view(): HeistFrame | undefined;
    send(direction: Vec, ringBell: boolean, quickStep?: Vec): void;
  };
  onRematch?(): void;
  onExit(): void;
};

function applyRemote(match: HeistMatch, frame: HeistFrame | undefined): void {
  if (!frame) return;
  match.tick = frame.tick;
  for (let index = 0; index < match.players.length; index++) {
    const source = frame.players[index];
    const target = match.players[index];
    if (!source) continue;
    target.position.x = source.position.x;
    target.position.z = source.position.z;
    target.previous.x = source.previous.x;
    target.previous.z = source.previous.z;
    target.heading = source.heading;
    target.previousHeading = source.previousHeading;
    target.stride = source.stride;
    target.carrying = source.carrying;
    target.score = source.score;
    target.recoverAt = source.recoverAt;
    target.folderPoints = source.folderPoints;
  }
  match.cars.length = 0;
  match.cars.push(...frame.cars);
  for (let index = 0; index < match.supplies.length; index++) match.supplies[index] = frame.supplies[index] ?? 0;
  match.events.length = 0;
  match.events.push(...frame.events);
}

const icon = {
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="heist-sound-waves" d="M16 9c2 2 2 4 0 6m3-9c4 4 4 8 0 12"/><path class="heist-sound-off" d="m17 10 5 5m0-5-5 5"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14m6-14v14"/></svg>',
};

const layout = `
  <section class="heist-picker" aria-labelledby="heist-title">
    <header class="heist-picker-bar">
      <button type="button" class="heist-muted-button" data-exit>‹ Back to Lobby</button>
      <span class="heist-cast" data-selected></span>
    </header>
    <div class="heist-picker-main">
      <h1 id="heist-title">Bank <em>Heist</em></h1>
      <p>Bank the most bags before time runs out.</p>
      <div class="heist-arenas" aria-label="Choose an arena"></div>
      <p class="heist-key-guide">Move with WASD or arrow keys. On touch, drag on the left side.</p>
    </div>
  </section>
  <div class="heist-game" hidden>
    <div class="heist-stage" aria-label="3D arena">
      <div class="heist-pins" aria-hidden="true">
        <span class="heist-cue-pin" data-next-inbox hidden>Next inbox</span>
        <span class="heist-cue-pin" data-report-pin hidden></span>
        <span class="heist-cue-pin" data-bell-pin hidden></span>
        <span class="heist-cue-pin" data-bell-pin hidden></span>
      </div>
      <div class="heist-stick" aria-hidden="true"><span></span></div>
    </div>
    <header class="heist-hud">
      <div class="heist-hud-bar">
        <div class="heist-match-name"><span>Bank Heist</span><strong data-map-name></strong></div>
        <div class="heist-timer" aria-label="Time left" data-urgent="false">
          <span data-time></span>
          <div class="heist-timer-track" aria-hidden="true"><i></i></div>
        </div>
        <div class="heist-actions" aria-label="Match controls">
          <button type="button" data-sound aria-label="Match sound" title="Match sound">${icon.sound}</button>
          <button type="button" data-full aria-label="Fullscreen" title="Fullscreen">${icon.full}</button>
          <button type="button" data-pause aria-label="Pause" title="Pause">${icon.pause}</button>
        </div>
      </div>
      <ol class="heist-scores" aria-label="Banked bags"></ol>
    </header>
    <aside class="heist-event" data-round-event role="status" hidden>
      <span class="heist-event-mark" aria-hidden="true"><i></i></span>
      <span class="heist-event-copy"><strong data-event-title></strong><small data-event-detail></small></span>
      <strong class="heist-event-count" data-event-count hidden></strong>
      <span class="heist-event-progress" aria-hidden="true"><i></i></span>
    </aside>
    <button type="button" class="heist-ring-button" data-ring-chair aria-label="Ring the chair bell" hidden>
      <span>Ring chair bell</span><kbd>E</kbd>
    </button>
    <button type="button" class="heist-ring-button heist-quick-step" data-quick-step hidden>
      <span>Quick Step</span><kbd>Space</kbd>
    </button>
    <div class="heist-ready" aria-hidden="true" hidden></div>
    <div class="heist-context">
      <p data-feedback aria-live="polite" aria-atomic="true"></p>
      <p data-objective></p>
    </div>
    <div class="heist-mask" hidden>
      <section class="heist-dialog" role="dialog" aria-labelledby="heist-message">
        <h2 id="heist-message"></h2>
        <p class="heist-detail"></p>
        <label class="heist-camera-control" hidden>Camera
          <select data-camera-select></select>
        </label>
        <ol class="heist-finish" aria-label="Round standings" hidden></ol>
        <div class="heist-dialog-actions">
          <button type="button" class="heist-primary" data-main-action></button>
          <button type="button" class="heist-muted-button" data-maps>Arenas</button>
          <button type="button" class="heist-muted-button" data-exit>Back to Lobby</button>
        </div>
      </section>
    </div>
    <pre class="heist-debug" hidden></pre>
  </div>`;

function updateText(element: HTMLElement, value: string): void {
  if (element.textContent !== value) element.textContent = value;
}

function face(viber: Viber): HTMLImageElement {
  const image = new Image();
  image.src = viber.portrait;
  image.alt = '';
  image.draggable = false;
  return image;
}

export function openBankHeist(options: Options): () => void {
  const cast = viberParty(options.selected);
  const office = options.closingBell;
  const officeAudio = office?.arena.polished ? new OfficeAudio(office.arena) : undefined;
  const quickStep = office?.arena.quickStep;
  const trolley = office?.arena.trafficModel === 'trolley';
  const trafficName = trolley ? 'Trolley' : 'Chair';
  const bellName = trafficName.toLowerCase() + ' bell';
  const camera = office?.arena.camera;
  const presentation = office?.arena.visualTest;
  const studyCamera = office?.arena.cameraStudy;
  const officeCover = studyCamera ? cameraStudyImage : office?.arena.depthPass ? depthPassImage : office?.arena.mixedTraffic ? mixedTrafficImage
    : office?.arena.polished ? polishedOfficeImage
    : presentation === 'office' ? officeViewImage : presentation ? visualTestImage
    : trolley ? trolleyImage : camera && officeCovers[camera];
  const overhead = camera === 'overhead';
  const mode = office?.arena.name ?? 'Bank Heist';
  const root = document.createElement('main');
  root.className = 'heist';
  root.innerHTML = layout;
  document.body.prepend(root);
  document.title = mode + ' · Viber Mayhem';
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const picker = find('.heist-picker');
  const game = find('.heist-game');
  const stage = find('.heist-stage');
  const arenaList = find('.heist-arenas');
  const hud = find('.heist-hud');
  const sound = find<HTMLButtonElement>('[data-sound]');
  const fullscreen = find<HTMLButtonElement>('[data-full]');
  const pause = find<HTMLButtonElement>('[data-pause]');
  const primary = find<HTMLButtonElement>('[data-main-action]');
  const countdown = find('.heist-ready');
  const timer = find('.heist-timer');
  const bar = find('.heist-timer-track i');
  const timeLeft = find('[data-time]');
  const stick = find('.heist-stick');
  const thumb = find('.heist-stick span');
  const debug = find('.heist-debug');
  const feedback = find('[data-feedback]');
  const objective = find('[data-objective]');
  const mask = find('.heist-mask');
  const cameraControl = find('.heist-camera-control');
  const cameraSelect = find<HTMLSelectElement>('[data-camera-select]');
  const results = find('.heist-finish');
  const eventPanel = find('[data-round-event]');
  const eventTitle = find('[data-event-title]');
  const eventDetail = find('[data-event-detail]');
  const eventCount = find('[data-event-count]');
  const eventProgress = find('.heist-event-progress i');
  const nextInbox = find('[data-next-inbox]');
  const reportPin = find('[data-report-pin]');
  const bellPins = root.querySelectorAll<HTMLElement>('[data-bell-pin]');
  const ringButton = find<HTMLButtonElement>('[data-ring-chair]');
  const stepButton = find<HTMLButtonElement>('[data-quick-step]');
  if (office) {
    root.dataset.office = '';
    if (office.arena.visualTest) game.dataset.visualTest = office.arena.visualTest;
    const bell = document.createElement('em');
    bell.textContent = 'Bell';
    find('#heist-title').replaceChildren('Closing ', bell);
    find('.heist-picker-main > p').textContent = 'File as many research folders as you can before the bell.';
    find('.heist-match-name span').textContent = 'Quant Office';
    find('.heist-scores').setAttribute('aria-label', 'Filed folders');
    find('[data-maps]').hidden = true;
    if (office.arena.chaos) {
      game.dataset.officeChaos = '';
      find('.heist-context').append(eventPanel, ringButton);
      ringButton.setAttribute('aria-label', 'Ring the ' + bellName);
      nextInbox.style.setProperty('--seat', cast[0].color);
      find('.heist-scores').setAttribute('aria-label', 'Points');
      if (quickStep) {
        find('.heist-context').append(stepButton);
        stepButton.setAttribute('aria-label', 'Quick Step');
        stepButton.title = 'Quick Step while moving (Space)';
      }
      find('.heist-key-guide').textContent = quickStep
        ? 'Move with WASD, arrow keys or a drag on the left. While steering, press Space or tap Quick Step.'
        : 'Move with WASD, arrow keys or a drag on the left. Press E or tap Ring ' + bellName + ' when nearby.';
    }
  }
  const abort = new AbortController();
  const listener = { signal: abort.signal };
  if (studyCamera) {
    for (const [profile, { label }] of Object.entries(OFFICE_CAMERA_STUDIES)) {
      cameraSelect.add(new Option(label, profile));
    }
    cameraSelect.value = studyCamera;
    game.dataset.cameraStudy = studyCamera;
    cameraSelect.addEventListener('change', () => selectCamera(cameraSelect.value as OfficeCameraStudy), listener);
  }
  const keys = new Set<string>();
  const pinLayer = find('.heist-pins');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sidewaysTouch = matchMedia('(orientation: portrait) and (any-pointer: coarse)');
  const badges = cast.map((viber, seat) => {
    const row = document.createElement('li');
    row.style.setProperty('--seat', viber.color);
    if (!seat) row.dataset.local = '';
    const name = document.createElement('span');
    name.textContent = seat ? viber.name : 'You';
    const score = document.createElement('b');
    row.append(face(viber), name, score);
    return { row, score, flashUntil: 0 };
  });
  find('.heist-scores').append(...badges.map(badge => badge.row));
  const pads = cast.map((viber, seat) => {
    const pad = document.createElement('span');
    pad.className = 'heist-pad';
    pad.style.setProperty('--seat', viber.color);
    if (!seat) pad.classList.add('heist-pad-home');
    pinLayer.append(pad);
    return pad;
  });
  const markers = cast.map((viber, seat) => {
    const marker = document.createElement('span');
    marker.style.setProperty('--seat', viber.color);
    marker.className = 'heist-runner-tag';
    if (!seat) marker.classList.add('heist-runner-you');
    pinLayer.append(marker);
    return marker;
  });
  find('[data-selected]').append(face(cast[0]), document.createTextNode(cast[0].name));
  debug.hidden = !options.debug;
  fullscreen.hidden = !document.documentElement.requestFullscreen &&
    !(office && 'webkitRequestFullscreen' in document.documentElement);
  const isFullscreen = () => office?.fullscreen.active ?? !!document.fullscreenElement;
  fullscreen.setAttribute('aria-pressed', String(isFullscreen()));

  let arena: HeistArena;
  let canvas: HTMLCanvasElement | undefined;
  let view: HeistView | undefined;
  let match: HeistMatch | undefined;
  let audio: AudioContext | undefined;
  let finger: { id: number; x: number; y: number } | undefined;
  let touchDirection = { x: 0, z: 0 };
  let paused = false;
  let graphicsLost = false;
  let previous = 0;
  let remainder = 0;
  let animation = 0;
  let feedbackUntil = 0;
  let ringRequested = false;
  let stepRequested: Vec | undefined;
  let reportFiledUntil = 0;
  let reportFiledBy = 0;

  function syncSound(): void {
    sound.setAttribute('aria-pressed', String(options.sound()));
  }

  function unlockAudio(): void {
    if (!options.sound() || !window.AudioContext) return;
    if (officeAudio) {
      officeAudio.unlock();
      return;
    }
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume().catch(() => {});
  }

  function cue(event: HeistEvent): void {
    if (!options.sound() || audio?.state !== 'running') return;
    const gold = (event.type === 'pickup' || event.type === 'deposit') && event.points === 2;
    const bumpedYou = event.type === 'shoulder-bump' && event.target === 0;
    if ('seat' in event && event.seat !== 0 && !gold && !bumpedYou && event.type !== 'bell' &&
        (event.type !== 'steal' || event.from !== 0)) return;
    const closingChime = office && event.type === 'finish';
    const brassBell = closingChime || event.type === 'bell';
    const footfall = event.type === 'quick-step' || event.type === 'shoulder-bump';
    const motif = gold && event.type === 'deposit' ? [523, 659, 784, 1047] : officeNotes[event.type];
    const notes = motif ?? (closingChime ? [548, 1374, 1819] : event.type === 'deposit' ? [530, 790, 1050] :
      event.type === 'pickup' || event.type === 'steal' ? [440, 655] :
        event.type === 'hit' ? (event.cargoOnly ? [360, 520] : [180, 115]) :
          event.type === 'car' ? [227, 246] : [440, 554, 660]);
    for (const [index, hz] of notes.entries()) {
      const at = audio.currentTime + index * (brassBell ? 0.008 : 0.065);
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const decay = closingChime ? 0.95 - 0.19 * index : brassBell ? 0.5 - 0.1 * index : footfall ? 0.105 : motif ? 0.24 : 0.18;
      oscillator.type = brassBell || event.type === 'alpha-ready' ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(hz, at);
      gain.gain.setValueAtTime(0.001, at);
      const peak = brassBell ? 0.067 / (index + 1) : event.type === 'car' ? 0.018 : footfall ? 0.035 : motif ? 0.054 : 0.065;
      gain.gain.exponentialRampToValueAtTime(peak, at + 0.013);
      gain.gain.exponentialRampToValueAtTime(0.001, at + decay);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(at);
      oscillator.stop(at + decay + 0.01);
    }
  }

  function clearInput(): void {
    keys.clear();
    stepRequested = undefined;
    const id = finger?.id;
    finger = undefined;
    if (id !== undefined && stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    touchDirection = { x: 0, z: 0 };
    stick.classList.remove('heist-stick-active');
    stick.style.removeProperty('left');
    stick.style.removeProperty('top');
    thumb.style.removeProperty('transform');
  }

  function input(): Vec {
    if (finger) return touchDirection;
    const direction = { x: 0, z: 0 };
    for (const key of keys) {
      direction.x += movement[key].x;
      direction.z += movement[key].z;
    }
    return { x: Math.sign(direction.x), z: Math.sign(direction.z) };
  }

  function message(text: string): void {
    updateText(feedback, text);
    feedbackUntil = (match?.tick ?? 0) + 92;
  }

  function place(element: HTMLElement, x: number, y: number, z: number, belowHud = false): void {
    const [px, py] = view!.project(x, y, z);
    element.style.left = px + 'px';
    element.style.top = belowHud ? `max(${py}px, var(--office-pin-top))` : py + 'px';
  }

  function placeInbox(element: HTMLElement, desk: Vec): void {
    if (office?.arena.visualTest === 'office') place(element, desk.x, 0.48, desk.z - 1.35);
    else if (office?.arena.visualTest) place(element, desk.x, 0.25, desk.z - 1.18);
    else place(element, desk.x, 0.87, desk.z + 0.14);
  }

  function eventCue(theme: 'desk' | 'gold', phase: string, title: string, detail: string, count = '', progress = 1): void {
    eventPanel.dataset.theme = theme;
    eventPanel.dataset.phase = phase;
    updateText(eventTitle, title);
    updateText(eventDetail, detail);
    updateText(eventCount, count);
    eventCount.hidden = !count;
    eventProgress.style.transform = 'scaleX(' + Math.min(1, Math.max(0, progress)) + ')';
    eventPanel.hidden = false;
  }

  function updateOfficeChaos(current: HeistMatch): void {
    const chaos = current.chaos;
    if (!chaos || !view || !office) return;
    const { alpha: report, swapAt } = chaos;
    const playing = current.phase === 'play' && !paused;
    const you = current.players[0];
    const looseGold = report.phase === 'loose' ? chaos.loose.find(folder => folder.points === 2) : undefined;
    const goldFlying = !!looseGold?.flight && current.tick < looseGold.pickupAt;
    const goldReserved = looseGold && isReclaimBlocked(looseGold, 0, current.tick);
    const untilSwap = swapAt - current.tick;
    const notice = playing && untilSwap > 0 && untilSwap <= SWAP_NOTICE_TICKS;
    const freshDesk = playing && untilSwap <= 0 && untilSwap > -INBOX_CONFIRM_TICKS;
    const desk = deskNames[current.nextDeskOf(0)];
    if (notice) {
      eventCue('desk', 'warning', 'Desks are about to swap', 'Your next inbox is at the ' + desk,
        Math.ceil(untilSwap / HZ) + 's', 1 - untilSwap / SWAP_NOTICE_TICKS);
    } else if (freshDesk) {
      eventCue('desk', 'live', 'Desks swapped', you.carrying ? 'Take this folder to your new inbox' : 'Your inbox is at the ' + desk);
    } else if (playing) {
      const printer = 'Printer ' + (report.printer + 1);
      if (report.phase === 'printing') {
        const remaining = report.readyAt - current.tick;
        eventCue('gold', 'printing', 'Final Alpha Report', printer + ' is printing', '+2',
          1 - remaining / (report.readyAt - report.announceAt));
      } else if (report.phase === 'ready') eventCue('gold', 'ready', 'Gold report ready', 'Race to ' + printer.toLowerCase(), '+2');
      else if (report.phase === 'loose') eventCue('gold', 'loose', goldFlying ? 'Gold report in the air' : 'Gold report on the floor',
        goldFlying ? 'Watch the landing ring' : goldReserved ? 'Rivals get first pickup' : 'Grab it before a rival does', '+2');
      else if (report.phase === 'carried') {
        const carrier = current.players.find(player => player.carrying && player.folderPoints === 2);
        const detail = carrier?.seat === 0 ? 'File it at your inbox' : carrier ? cast[carrier.seat].name + ' has the report' : 'Report claimed';
        eventCue('gold', 'carried', 'Gold report in play', detail, '+2');
      } else if (report.phase === 'filed' && current.tick < reportFiledUntil) {
        eventCue('gold', 'filed', 'Gold report filed', reportFiledBy === 0 ? 'You scored two points' : cast[reportFiledBy].name + ' scored two points', '+2');
      } else eventPanel.hidden = true;
    } else eventPanel.hidden = true;

    nextInbox.hidden = !notice;
    if (notice) {
      const next = office.arena.desks[current.nextDeskOf(0)];
      placeInbox(nextInbox, next);
    }
    reportPin.hidden = true;
    if (playing && (report.phase === 'printing' || report.phase === 'ready')) {
      const printer = arena.supplies[report.printer];
      place(reportPin, printer.x, 1.26, printer.z - 0.78, true);
      updateText(reportPin, report.phase === 'ready' ? 'Gold +2' : 'Alpha printer');
      reportPin.hidden = false;
    } else if (playing && looseGold) {
      const at = looseGold.flight?.landing ?? looseGold.position;
      place(reportPin, at.x, 0.81, at.z, true);
      updateText(reportPin, goldFlying ? 'Gold landing · +2' : 'Loose gold +2');
      reportPin.hidden = false;
    }
    for (const [lane, pin] of bellPins.entries()) {
      const bell = chaos.bells[lane];
      pin.hidden = !playing || !bell || !Number.isFinite(bell.launchAt);
      if (bell && !pin.hidden) {
        place(pin, bell.position.x, 1.68, bell.position.z);
        updateText(pin, trafficName + ' in ' + Math.max(0.1, (bell.launchAt - current.tick) / HZ).toFixed(1) + 's');
      }
    }
    const nearby = playing && !you.recoverAt ? current.bellNear(you.position) : undefined;
    ringButton.hidden = !nearby;
    if (nearby) {
      const remaining = Math.max(0, nearby.readyAt - current.tick);
      ringButton.disabled = remaining > 0 || current.tick + BELL_NOTICE_TICKS >= current.endTick;
      updateText(ringButton.querySelector('span')!, remaining ? 'Bell cooling · ' + Math.ceil(remaining / HZ) + 's' : 'Ring ' + bellName);
    }
  }

  function updateRound(current: HeistMatch): void {
    const you = current.players[0];
    const dragging = isBeingDragged(you, current.tick);
    updateText(timeLeft, Math.floor(current.secondsLeft / 60) + ':' + String(current.secondsLeft % 60).padStart(2, '0'));
    timer.dataset.urgent = String(current.secondsLeft <= 10);
    bar.style.transform = 'scaleX(' + Math.max(0, (current.endTick - Math.max(current.tick, READY_TICKS)) /
      (current.endTick - READY_TICKS)) + ')';
    const ready = current.phase === 'ready';
    if (quickStep) {
      const cooldown = Math.max(0, (you.quickStep?.readyAt ?? 0) - current.tick);
      const phase = quickStepPhase(you, current.tick);
      stepButton.hidden = current.phase === 'result' || paused;
      stepButton.disabled = ready || !canQuickStep(you, current.tick);
      stepButton.style.setProperty('--step-charge', String(1 - cooldown / quickStep.cooldownTicks));
      stepButton.dataset.phase = phase;
      if (options.debug) debug.dataset.quickStep = phase;
    }
    countdown.hidden = paused || (!ready && current.tick >= READY_TICKS + 32);
    updateText(countdown, ready ? (current.tick < READY_TICKS / 2 ? 'Ready?' : 'Get set') : 'Go!');
    if (office) updateText(objective, dragging ? (you.hitBy === 'chair' ? 'Knocked sideways by a chair' : 'Dragged by the trolley') :
      you.recoverAt ? (current.chaos ? 'Back up in a moment' : 'Returning to your desk…') :
      you.carrying ? 'File the folder at your desk' : 'Pick up a folder from any printer');
    else updateText(objective, you.recoverAt ? 'Returning to your safe…' : you.carrying ? 'Take the bag to your safe' :
      arena.id === 'market' ? 'Grab a bag from a stall' :
        current.supplies.some(Number.isFinite) ? 'Grab loose gold or raid a stash' : 'Raid a rival stash');
    objective.dataset.carrying = String(you.carrying);
    if (current.tick >= feedbackUntil) updateText(feedback, '');
    for (const [seat, player] of current.players.entries()) {
      const badge = badges[seat];
      updateText(badge.score, String(player.score));
      badge.row.dataset.flash = String(current.tick < badge.flashUntil);
      badge.row.dataset.carrying = String(player.carrying);
      const home = current.homeFor(seat);
      const pad = pads[seat];
      pad.hidden = seat !== 0 && arena.id !== 'vault';
      if (!pad.hidden && view) {
        const swapAge = current.chaos ? current.tick - current.chaos.swapAt : -1;
        const newInbox = !seat && swapAge >= 0 && swapAge < INBOX_CONFIRM_TICKS;
        pad.toggleAttribute('data-new-inbox', newInbox);
        updateText(pad, seat ? String(player.score) : newInbox ? 'New inbox' : office ? 'Your desk' : 'Your safe');
        if (current.chaos && office) {
          const desk = office.arena.desks[current.deskOf(seat)];
          placeInbox(pad, desk);
        } else if (camera === 'low-angle') place(pad, home.x, 0.28, home.z + 2.19);
        else place(pad, home.x, 0.11, home.z + (office ? 1.9 : 1.01));
      }
      const marker = markers[seat];
      const gold = player.carrying && player.folderPoints === 2;
      marker.hidden = (!!player.recoverAt && (seat !== 0 || !dragging)) || (seat !== 0 && !gold && (!!office || !player.carrying));
      if (!marker.hidden && view) {
        updateText(marker, gold ? (seat === 0 ? 'You · Gold' : 'Gold +2') :
          seat === 0 ? (player.carrying && !office ? 'You · Bag' : 'You') : 'Bag');
        marker.toggleAttribute('data-gold', gold);
        marker.dataset.carrying = String(player.carrying);
        const alpha = paused || reducedMotion.matches ? 1 : remainder / STEP;
        place(marker, player.previous.x + (player.position.x - player.previous.x) * alpha - (overhead ? 0.72 : 0), 2.13,
          player.previous.z + (player.position.z - player.previous.z) * alpha, Boolean(current.chaos));
      }
    }
    if (current.chaos) updateOfficeChaos(current);
    if (options.debug) {
      debug.dataset.tick = String(current.tick);
      if (office?.arena.mixedTraffic) debug.dataset.hazards = current.cars.map(car => car.kind).join(',');
      updateText(debug, 'seed ' + current.seed + ' · ' + current.phase + ' · tick ' + current.tick +
        '\nyou ' + you.position.x.toFixed(2) + ', ' + you.position.z.toFixed(2) +
        ' · ' + (you.carrying ? (office ? 'folder' : 'bag') : 'empty') +
        ' · ' + (office ? 'chairs ' : 'cars ') + current.cars.length +
        (current.chaos ? '\ndesk ' + (current.deskOf(0) + 1) + ' · alpha ' + current.chaos.alpha.phase +
          ' · loose ' + current.chaos.loose.length : ''));
    }
  }

  function consume(event: HeistEvent, current: HeistMatch): void {
    const tick = current.tick;
    if (officeAudio) officeAudio.cue(event, current);
    else cue(event);
    view?.pickupFeedback(event, current);
    if (event.type === 'deposit') badges[event.seat].flashUntil = tick + 30;
    if (event.type === 'deposit' && event.points === 2) {
      reportFiledUntil = tick + 3 * HZ;
      reportFiledBy = event.seat;
    }
    if (event.type === 'steal') {
      badges[event.from].flashUntil = tick + 30;
      if (event.from === 0) message(cast[event.seat].name + ' took a bag from your safe');
    }
    if (event.type === 'shoulder-bump') {
      if (event.target === 0) message('Bumped sideways');
      else if (event.seat === 0) message('Shoulder bump');
    }
    if ('seat' in event && event.seat === 0) {
      if (event.type === 'quick-step' && feedback.textContent === stepSteeringHint) updateText(feedback, '');
      if (event.type === 'deposit') message(office ? 'Filed +' + (event.points ?? 1) : 'Banked +1');
      if (event.type === 'pickup' && event.fromFloor) message('Folder grabbed');
      if (event.type === 'hit' && event.hazard === 'chair') {
        message(event.cargoOnly ? 'Chair clipped your folder · Rivals first' :
          event.lostCargo ? 'Chair hit · Folder dropped' : 'Chair hit');
      } else if (event.type === 'hit' && trolley && event.lostCargo) {
        message(event.cargoOnly ? 'Folder clipped · Rivals first' : 'Folder dropped · Rivals first');
      } else if (event.type === 'hit') message(office ? (event.lostCargo ?
        (current.chaos ? 'Folder on the floor' : trafficName + ' hit · Folder lost') : 'Clipped by a ' + trafficName.toLowerCase()) : 'Hit by traffic');
    }
  }

  function dialog(title: string, detail: string, action: string): void {
    updateText(find('#heist-message'), title);
    updateText(find('.heist-detail'), detail);
    updateText(primary, action);
    cameraControl.hidden = !studyCamera || !paused;
    mask.hidden = false;
    hud.inert = true;
    countdown.hidden = true;
    primary.focus({ preventScroll: true });
  }

  function dismiss(): void {
    mask.hidden = true;
    hud.inert = false;
    results.hidden = true;
    canvas?.focus({ preventScroll: true });
  }

  function finish(current: HeistMatch): void {
    options.setMatchMusic?.(false);
    clearInput();
    const leaders = current.leaders;
    const title = leaders.length > 1 ? 'Tie game' : leaders[0].seat === 0 ? 'You win!' : cast[leaders[0].seat].name + ' wins';
    const tally = leaders[0].score;
    const standings = [...current.players].sort((a, b) => b.score - a.score);
    results.replaceChildren(...standings.map(player => {
      const row = document.createElement('li');
      row.style.setProperty('--seat', cast[player.seat].color);
      const name = document.createElement('span');
      name.textContent = player.seat ? cast[player.seat].name : 'You';
      const score = document.createElement('b');
      score.textContent = String(player.score);
      row.append(face(cast[player.seat]), name, score);
      return row;
    }));
    results.hidden = false;
    const detail = current.chaos ? tally + (tally === 1 ? ' point' : ' points') + ' banked.' :
      office ? tally + (tally === 1 ? ' folder' : ' folders') + ' filed.' :
      tally + (tally === 1 ? ' bag' : ' bags') + ' banked in ' + current.arena.name + '.';
    dialog(title, detail, 'Rematch');
  }

  function setPaused(reason?: string): void {
    if (!match || match.phase === 'result' || !view || paused) return;
    paused = true;
    options.setMatchMusic?.(false);
    officeAudio?.quiet();
    ringRequested = false;
    remainder = 0;
    clearInput();
    dialog('Paused', reason ?? (studyCamera ? 'Closing Bell' : arena.name), 'Resume');
  }

  function selectCamera(profile: OfficeCameraStudy): void {
    if (!view) return;
    view.setOfficeCamera(profile);
    cameraSelect.value = profile;
    game.dataset.cameraStudy = profile;
  }

  let remoteFinished = false;

  function frame(now: number): void {
    if (!match || !view) return;
    animation = requestAnimationFrame(frame);
    const elapsed = (now - previous) / 1000;
    previous = now;
    if (!paused && !document.hidden && match.phase !== 'result') {
      const timing = planFrame(remainder, elapsed);
      remainder = timing.remainder;
      if (timing.interrupted) {
        // Fullscreen and the first rendered frame can interrupt the countdown on a slower device.
        if (!office || match.phase === 'play') setPaused('Resume when you’re ready.');
      } else {
        const direction = input();
        const move = overhead ? { x: direction.z, z: -direction.x } : direction;
        if (options.remote) {
          options.remote.send(move, ringRequested, stepRequested);
          ringRequested = false;
          stepRequested = undefined;
          applyRemote(match, options.remote.view());
          for (const event of match.events) consume(event, match);
          match.events.length = 0;
          officeAudio?.tick(match);
          if (!remoteFinished && match.tick >= match.endTick) {
            remoteFinished = true;
            finish(match);
          }
        } else {
          for (let step = 0; step < timing.steps; step++) {
            match.step(move, ringRequested, stepRequested);
            ringRequested = false;
            stepRequested = undefined;
            for (const event of match.events) consume(event, match);
            officeAudio?.tick(match);
            if (match.tick >= match.endTick) {
              finish(match);
              break;
            }
          }
        }
      }
    }
    if (!paused && !document.hidden) officeAudio?.traffic(match);
    view.draw(match, paused || match.phase === 'result' || reducedMotion.matches ? 1 : remainder / STEP);
    updateRound(match);
  }

  function stopRound(): void {
    cancelAnimationFrame(animation);
    options.setMatchMusic?.(false);
    officeAudio?.quiet();
    clearInput();
    match = undefined;
    const oldView = view;
    view = undefined;
    oldView?.dispose();
    canvas?.remove();
    canvas = undefined;
  }

  function showMaps(): void {
    stopRound();
    game.hidden = true;
    picker.hidden = false;
    arenaList.querySelector('button')?.focus({ preventScroll: true });
  }

  function exit(): void {
    abort.abort();
    stopRound();
    officeAudio?.dispose();
    void audio?.close().catch(() => {});
    root.remove();
    options.onExit();
  }

  function resetRound(): void {
    if (!view) return;
    officeAudio?.quiet();
    unlockAudio();
    clearInput();
    paused = false;
    remainder = 0;
    feedbackUntil = 0;
    reportFiledUntil = 0;
    ringRequested = false;
    badges.forEach(badge => { badge.flashUntil = 0; });
    match = new HeistMatch(arena, options.newSeed());
    options.setMatchMusic?.(true);
    dismiss();
    view.draw(match, 1);
    updateRound(match);
    cancelAnimationFrame(animation);
    previous = performance.now();
    animation = requestAnimationFrame(frame);
  }

  function start(next: HeistArena): void {
    office?.fullscreen.enterOnLaunch();
    stopRound();
    arena = next;
    picker.hidden = true;
    game.hidden = false;
    game.dataset.arena = arena.id;
    if (camera) game.dataset.camera = camera;
    graphicsLost = false;
    find('[data-map-name]').textContent = office ? 'Closing Bell' : arena.name;
    hud.hidden = false;
    canvas = document.createElement('canvas');
    canvas.tabIndex = -1;
    canvas.setAttribute('aria-label', arena.name + ' arena');
    stage.prepend(canvas);
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      if (event.target !== canvas) return;
      graphicsLost = true;
      setPaused('Waiting for the browser to restore graphics.');
      primary.disabled = true;
    }, listener);
    canvas.addEventListener('webglcontextrestored', event => {
      if (event.target !== canvas) return;
      graphicsLost = false;
      primary.disabled = false;
      updateText(find('.heist-detail'), 'Graphics restored. Resume when you’re ready.');
    }, listener);
    primary.disabled = false;
    try {
      view = new HeistView(canvas, arena, cast, officeAudio && ((current, seat, gait) => {
        if (!paused && !document.hidden && current.phase === 'play') officeAudio.foot(current, seat, gait);
      }));
    } catch (error) {
      console.error(error);
      hud.hidden = true;
      results.hidden = true;
      dialog('Graphics unavailable', 'Open VIBER MAYHEM in a browser with WebGL 2 enabled.', office ? 'Back' : 'Choose an arena');
      return;
    }
    resetRound();
  }

  for (const entry of office ? [office.arena] : HEIST_ARENAS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'heist-arena-card';
    button.dataset.arena = entry.id;
    button.setAttribute('aria-label', 'Play ' + entry.name);
    const cover = new Image();
    cover.alt = '';
    cover.draggable = false;
    cover.src = officeCover ?? covers[entry.id];
    const info = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = entry.name;
    const time = document.createElement('span');
    time.textContent = entry.seconds + 's';
    const copy = document.createElement('p');
    copy.textContent = entry.instruction;
    info.append(title, time, copy);
    button.append(cover, info);
    button.addEventListener('click', () => start(entry), listener);
    arenaList.append(button);
  }

  for (const back of root.querySelectorAll('[data-exit]')) back.addEventListener('click', exit, listener);
  find('[data-maps]').addEventListener('click', showMaps, listener);
  pause.addEventListener('click', () => setPaused(), listener);
  function requestChair(): void {
    if (match?.chaos && !paused && match.phase === 'play' && !ringButton.disabled) ringRequested = true;
  }
  ringButton.addEventListener('click', requestChair, listener);
  ringButton.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    event.preventDefault();
    requestChair();
  }, listener);
  function requestQuickStep(): void {
    if (!quickStep || !match || paused || match.phase !== 'play' || !canQuickStep(match.players[0], match.tick)) return;
    const direction = input();
    if (Math.hypot(direction.x, direction.z) < 0.2) {
      message(stepSteeringHint);
      return;
    }
    stepRequested ??= overhead ? { x: direction.z, z: -direction.x } : direction;
  }
  stepButton.addEventListener('click', requestQuickStep, listener);
  stepButton.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    event.preventDefault();
    requestQuickStep();
  }, listener);
  sound.addEventListener('click', () => {
    options.toggleSound();
    syncSound();
    if (options.sound()) {
      if (!officeAudio || !paused) unlockAudio();
    } else if (officeAudio) officeAudio.quiet();
    else if (audio?.state === 'running') void audio.suspend().catch(() => {});
  }, listener);
  fullscreen.addEventListener('click', async () => {
    if (office) return office.fullscreen.toggle();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      message('Fullscreen is unavailable here');
    }
  }, listener);
  function syncFullscreen() {
    fullscreen.setAttribute('aria-pressed', String(isFullscreen()));
    clearInput();
  }
  document.addEventListener('fullscreenchange', syncFullscreen, listener);
  if (office) document.addEventListener('webkitfullscreenchange', syncFullscreen, listener);
  function activateDialog(): void {
    if (graphicsLost || mask.hidden) return;
    if (options.remote) {
      options.onRematch?.();
      return;
    }
    if (!view) showMaps();
    else if (paused) {
      clearInput();
      unlockAudio();
      paused = false;
      options.setMatchMusic?.(true);
      previous = performance.now();
      dismiss();
    } else resetRound();
  }
  primary.addEventListener('click', activateDialog, listener);
  if (quickStep) primary.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const bounds = primary.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) return;
    // A second thumb can suppress the browser's compatibility click after the tap.
    event.preventDefault();
    activateDialog();
  }, listener);
  window.addEventListener('keydown', event => {
    if (!match || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!paused && match.phase !== 'result' && movement[event.code]) {
      event.preventDefault();
      keys.add(event.code);
    }
    if (event.code === 'Space' && quickStep && !paused && match.phase === 'play') {
      event.preventDefault();
      if (!event.repeat) requestQuickStep();
    }
    if (event.repeat) return;
    if (event.code === 'KeyC' && studyCamera && !paused && match.phase !== 'result') {
      const next = (cameraSelect.selectedIndex + 1) % cameraSelect.length;
      selectCamera(cameraSelect.options[next].value as OfficeCameraStudy);
    }
    if (event.code === 'KeyE' && match.chaos?.bells.length && !paused && match.phase === 'play') {
      event.preventDefault();
      ringRequested = true;
    }
    if (event.code === 'Escape' && !isFullscreen() && match.phase !== 'result') {
      event.preventDefault();
      if (paused) primary.click();
      else setPaused();
    }
    if (event.code === 'KeyR' && match.phase === 'result') resetRound();
  }, listener);
  window.addEventListener('keyup', event => keys.delete(event.code), listener);
  window.addEventListener('blur', () => setPaused(), listener);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPaused();
  }, listener);
  if (office?.arena.chaos) sidewaysTouch.addEventListener('change', clearInput, listener);

  function stagePoint(event: PointerEvent): Vec {
    const rect = stage.getBoundingClientRect();
    return office?.arena.chaos && sidewaysTouch.matches ?
      { x: event.clientY - rect.top, z: rect.right - event.clientX } :
      { x: event.clientX - rect.left, z: event.clientY - rect.top };
  }

  stage.addEventListener('pointerdown', event => {
    if (!match || paused || match.phase === 'result' || finger || event.pointerType === 'mouse') return;
    const origin = stagePoint(event);
    if (origin.x > stage.clientWidth * 0.52) return;
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    finger = { id: event.pointerId, x: event.clientX, y: event.clientY };
    stick.style.left = Math.min(stage.clientWidth * 0.52, Math.max(41, origin.x)) + 'px';
    stick.style.top = Math.min(stage.clientHeight - 41, Math.max(41, origin.z)) + 'px';
    stick.classList.add('heist-stick-active');
  }, listener);
  stage.addEventListener('pointermove', event => {
    if (event.pointerId !== finger?.id) return;
    const dx = event.clientX - finger.x;
    const dy = event.clientY - finger.y;
    const rotated = Boolean(office?.arena.chaos && sidewaysTouch.matches);
    const x = rotated ? dy : dx;
    const z = rotated ? -dx : dy;
    const distance = Math.hypot(x, z);
    const scale = Math.min(1, Math.max(0, (distance - 5) / 38)) / (distance || 1);
    touchDirection = { x: x * scale, z: z * scale };
    thumb.style.transform = 'translate(' + touchDirection.x * 25 + 'px,' + touchDirection.z * 25 + 'px)';
  }, listener);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    stage.addEventListener(name, event => {
      if (event.pointerId !== finger?.id) return;
      const committedStep = name === 'pointerup' ? stepRequested : undefined;
      clearInput();
      stepRequested = committedStep;
    }, listener);
  }
  syncSound();
  if (office?.startImmediately) start(office.arena);
  else arenaList.querySelector('button')?.focus({ preventScroll: true });
  return exit;
}
