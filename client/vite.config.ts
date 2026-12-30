import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Expose the client version (from package.json) to the app as the compile-time constant
// __APP_VERSION__ (see src/vite-env.d.ts), used by the About dialog.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

export default defineConfig(({ mode }) => {
  // Load .env / .env.<mode> files. Vite does NOT populate process.env from these files,
  // so read them explicitly here. The '' prefix loads all vars (not just VITE_-prefixed ones);
  // env from the actual shell still takes precedence.
  const env = loadEnv(mode, process.cwd(), '');

  // The backend (ProtoMonitor.API) hosts the REST API and the SignalR hub.
  // Adjust the target to wherever the API runs (override via VITE_API_TARGET, e.g. in client/.env).
  const API_TARGET = env.VITE_API_TARGET ?? 'http://localhost:5000';

  // Port the Vite dev server listens on (override via VITE_DEV_PORT, e.g. in client/.env).
  const DEV_PORT = Number(env.VITE_DEV_PORT ?? 5173);

  return {
    plugins: [react()],
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    server: {
      port: DEV_PORT,
      proxy: {
        // The Host header stays as it is: the API accepts an ICD only from its own page.
        '/api': { target: API_TARGET },
        '/health': { target: API_TARGET },
        '/hubs': { target: API_TARGET, ws: true },
      },
    },
  };
});
