import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export default defineConfig({
  plugins: [react(), {
    name: 'fgft-offline-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = ['/index.html', ...Object.keys(bundle).filter(name => !name.endsWith('.map')).map(name => `/${name}`), '/logo.jpg'];
      const template = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const version = createHash('sha256').update(JSON.stringify(assets) + template).digest('hex').slice(0, 12);
      const worker = template
        .replace('__SHELL_CACHE__', JSON.stringify(`fgft-shell-${version}`))
        .replace('__SHELL_ASSETS__', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
    },
  }],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
