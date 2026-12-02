// Serves the e2e build (dist-e2e-public) with Vite's preview server API.
import { preview } from 'vite';
import { E2E } from './e2e-env.mjs';
const s = await preview({ build: { outDir: 'dist-e2e-public' }, preview: { host: '127.0.0.1', port: E2E.webPort, strictPort: true } });
s.printUrls();
