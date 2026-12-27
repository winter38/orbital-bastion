import { defineConfig } from 'vite';

// Relative base: the build can be opened from any folder of a static host.
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 1200 } });
