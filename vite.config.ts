import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** The licences of three.js and the fonts ask for their text to travel with every copy, and minifying strips it. A dependency without a LICENSE file fails the build. */
const licenses = (): Plugin => ({
  name: 'licenses', apply: 'build',
  generateBundle() {
    const names = Object.keys((JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> }).dependencies);
    const source = 'Orbital Bastion includes the following works.\n' + names.map((n) => `\n${'='.repeat(78)}\n${n}\n${'='.repeat(78)}\n\n${readFileSync(`node_modules/${n}/LICENSE`, 'utf8').trim()}\n`).join('');
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source });
  },
  transformIndexHtml: () => [{ tag: 'link', attrs: { rel: 'license', href: './licenses.txt' }, injectTo: 'head' }],
});

// Relative base: the build can be opened from any folder of a static host.
export default defineConfig({ base: './', plugins: [licenses()], build: { target: 'es2022', chunkSizeWarningLimit: 1200 } });
