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

/** Hands the entry script to the loading bar in index.html, which counts its bytes. The style sheet moves below the bar, so it does not hold the bar back. */
const loader = (): Plugin => ({
  name: 'loader', apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      const tag = /\s*<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, url = tag.exec(html)?.[1], chunk = Object.values(bundle ?? {}).find((c) => c.type === 'chunk' && c.isEntry);
      if (!url || chunk?.type !== 'chunk') throw new Error('loader: no entry script in index.html');
      const css = /\s*<link rel="stylesheet"[^>]*>/, sheet = css.exec(html)?.[0].trim() ?? '';
      return html.replace(tag, '').replace(css, '').replace('</body>', () => `  <script>boot.load(${JSON.stringify(url)}, ${Buffer.byteLength(chunk.code)})</script>\n  ${sheet}\n</body>`);
    },
  },
});

// Relative base: the build can be opened from any folder of a static host.
export default defineConfig({ base: './', plugins: [licenses(), loader()], build: { target: 'es2022', chunkSizeWarningLimit: 1200 } });
