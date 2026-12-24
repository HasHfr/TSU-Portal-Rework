import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
// Violentmonkey compares @version at this address with the installed one.
const home = 'https://github.com/HasHfr/TSU-Portal-Rework';
const raw = 'https://raw.githubusercontent.com/HasHfr/TSU-Portal-Rework/main/dist/tsu-portal.user.js';
const header = `// ==UserScript==
// @name         TSU Portal Rework
// @name:ka      თსუ პორტალი, ახალი დიზაინი
// @namespace    tsu-portal-rework
// @version      ${version}
// @description  A full redesign of the TSU student portal: today view, week schedule, score rulers, grade planning, exam season, alerts, calendar and picture export and dark mode.
// @homepageURL  ${home}
// @updateURL    ${raw}
// @downloadURL  ${raw}
// @match        https://uni.tsu.ge/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// ==/UserScript==
`;

// Bundle CSS first so its fonts become data URLs, then hand it to the JS as text.
const cssText = {
  name: 'css-text',
  setup(b) {
    b.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const out = await build({ entryPoints: [path], bundle: true, minify: true, write: false, loader: { '.woff2': 'dataurl' }, target: ['chrome120', 'firefox121'] });
      return { contents: out.outputFiles[0].text, loader: 'text', watchFiles: [path] };
    });
  },
};

const out = await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  write: false,
  format: 'iife',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  target: ['chrome120', 'firefox121'],
  charset: 'utf8',
  define: { __VERSION__: JSON.stringify(version) },
  minify: true,
  legalComments: 'none',
  plugins: [cssText],
});
await mkdir('dist', { recursive: true });
await writeFile('dist/tsu-portal.user.js', header + '\n' + out.outputFiles[0].text);
console.log(`dist/tsu-portal.user.js ${(out.outputFiles[0].text.length / 1024).toFixed(0)} KB`);
