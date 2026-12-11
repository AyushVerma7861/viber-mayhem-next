import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(root, 'dist/Play Pie in the Face.html');

const result = await build({
  root,
  configFile: false,
  base: './',
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    rolldownOptions: { input: resolve(root, 'pie-on-the-face/index.html') },
  },
});
const files = (Array.isArray(result) ? result : [result]).flatMap(item => item.output);
const html = files.find(file => file.type === 'asset' && file.fileName === 'pie-on-the-face/index.html');
const css = files.find(file => file.type === 'asset' && file.fileName.endsWith('.css'));
const scripts = files.filter(file => file.type === 'chunk');
const scriptTag = /<script type="module"[^>]* src="[^"]+"[^>]*><\/script>/;
const cssTag = /<link rel="stylesheet"[^>]* href="[^"]+"[^>]*>/;
if (typeof html?.source !== 'string' || typeof css?.source !== 'string' ||
    scripts.length !== 1 || !scriptTag.test(html.source) || !cssTag.test(html.source)) {
  throw new Error('Expected one HTML page, one CSS file and one JavaScript bundle for the offline build.');
}

const standalone = html.source
  .replace(scriptTag, () => '<script type="module">' + scripts[0].code.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replace(cssTag, () => '<style>' + css.source + '</style>');
await mkdir(dirname(output), { recursive: true });
await writeFile(output, standalone);
// Also publish it where the online shell mounts it (/pie/).
const served = resolve(root, '../public/pie/index.html');
await mkdir(dirname(served), { recursive: true });
await writeFile(served, standalone);
console.log('Offline build: ' + output);
console.log('Served build:  ' + served);

