// Render the assets referenced by the offline Closing Bell mix. Run with a local Lumina SFX checkout.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const path = process.argv[2];
if (!path) throw new Error('Supply the path to a Lumina SFX checkout.');
const lumina = pathToFileURL(resolve(path) + sep);
const revision = execFileSync('git', ['-C', resolve(path), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.match(revision, /^[a-f0-9]{40}$/);
const { renderSound, activeRms } = await import(new URL('engine/render.ts', lumina));
const { closeLoop } = await import(new URL('engine/dsp.ts', lumina));
const { encodeWav } = await import(new URL('engine/wav.ts', lumina));
const { composeRecipe } = await import(new URL('engine/remix.ts', lumina));
const destination = new URL('../src/assets/closing-bell-sfx/', import.meta.url);
const sampleRate = 24000;
const footstep = 'hardwood-footstep';
const paper = 'tracing-paper-pull-away';
const bell = 'mechanical-warning-bell-sharp-trip';
const bump = 'dull-torso-hit-followed-by-cloth';
const stamp = 'journal-objective-stamped-complete';
const pluck = 'menu-confirm-pluck';
const designs = {
  footstep: [{ id: footstep, fitSec: 0.18 }],
  plant: [{ id: 'sneaker-pivot-squeak', fitSec: 0.19 }],
  dash: [{ id: 'linen-swipe-right', fitSec: 0.17, gain: 0.8 },
    { id: footstep, offsetSec: 0.10, fitSec: 0.14, gain: 0.54 }],
  pickup: [{ id: paper, fitSec: 0.21 }],
  'paper-land': [{ id: 'paper-storyboard-flip', fitSec: 0.25 }],
  file: [{ id: stamp }, { id: pluck, offsetSec: 0.084, gain: 0.32, macros: { pitchShift: -3 } }],
  bump: [{ id: bump, fitSec: 0.27 }],
  impact: [{ id: 'steel-drawer-shut', fitSec: 0.35, macros: { pitchShift: -4 } },
    { id: bump, offsetSec: 0.025, fitSec: 0.29, gain: 0.52 }],
  skid: [{ id: 'brushed-metal-swipe-left', fitSec: 0.28, macros: { pitchShift: -5 } }],
  warning: [{ id: bell, fitSec: 0.43, macros: { pitchShift: 3 } }],
  printer: [{ id: 'desktop-printer-paper-exits-tray', fitSec: 0.43 }],
  'swap-notice': [{ id: 'phone-ring-bell', durationSec: 0.71, macros: { pitchShift: -2 } }],
  swap: [{ id: 'metal-desk-drawer-rail-slide-and-stop', fitSec: 0.39 },
    { id: 'office-membrane-keyboard-return', offsetSec: 0.16, gain: 0.40 }],
  gold: [{ id: pluck, macros: { pitchShift: 2 } },
    { id: pluck, offsetSec: 0.145, gain: 0.8, macros: { pitchShift: 9 } }],
  finish: [{ id: bell, macros: { pitchShift: -5 }, gain: 0.85 },
    { id: pluck, offsetSec: 0.28, gain: 0.6, macros: { pitchShift: 2 } }],
};

await mkdir(destination, { recursive: true });
const sources = new Map();
const rendered = [];
async function readRecipe(id) {
  const { default: recipe } = await import(new URL(`recipes/${id}.ts`, lumina));
  for (const credit of [recipe.recording, ...(recipe.additionalRecordings ?? [])].filter(Boolean)) {
    assert.equal(credit.license, 'CC0-1.0', credit.url);
    sources.set(credit.url, credit);
  }
  return recipe;
}

async function save(name, track, recipes) {
  let peak = 0;
  for (const sample of track) peak = Math.max(peak, Math.abs(sample));
  assert.ok(peak > 0.01 && peak < 0.99, `${name} peak ${peak}`);
  const wave = Buffer.from(encodeWav(track, sampleRate));
  await writeFile(new URL(name + '.wav', destination), wave);
  rendered.push({ name, recipes, duration: track.length / sampleRate, peak,
    activeRmsDb: 20 * Math.log10(activeRms(track, sampleRate)), bytes: wave.length });
}

for (const [name, design] of Object.entries(designs)) {
  const layers = await Promise.all(design.map(async ({ id, ...options }) => ({ recipe: await readRecipe(id), ...options })));
  const recipe = composeRecipe({ id: 'closing-bell-' + name, macros: { space: 'small_room', wetness: 0.12 } }, layers);
  await save(name, renderSound(recipe, { level: 'balanced' }, sampleRate), layers.map(layer => layer.recipe.id));
}

const rolling = await readRecipe('small-electric-cart-on-courtyard-pavers-loop');
const rumble = renderSound(rolling, { params: { intensity: 0.50 }, macros: { distance: 0.20 } }, sampleRate);
const overlap = Math.round(sampleRate * 0.085);
const length = Math.round(sampleRate * 2.80);
await save('rolling', closeLoop(rumble.subarray(sampleRate, sampleRate + length + overlap), length, overlap), [rolling.id]);

const note = ['# Closing Bell sound effects', '',
  `These mono WAVs were rendered from [Lumina SFX](https://github.com/LuminaBench/lumina-sfx) at revision \`${revision}\`.`,
  `The game bundles the WAVs under the [Lumina Open Game Audio License 1.0](https://github.com/LuminaBench/lumina-sfx/blob/${revision}/LICENSE).`,
  'Third-party recordings in those recipes are listed below. Their CC0 terms apply independently.', '',
  '## Cue recipes', '', ...rendered.map(item => `- **${item.name}** — ${item.recipes.join(', ')}`), '',
  '## Source recordings', '', ...[...sources.values()].sort((a, b) => a.author.localeCompare(b.author))
    .map(credit => `- ${credit.title} by ${credit.author}. [${credit.license}](${credit.url})`), ''];
await writeFile(new URL('CREDITS.md', destination), note.join('\n'));
console.log(JSON.stringify(rendered, null, 2));
