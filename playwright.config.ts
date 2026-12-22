import { defineConfig } from '@playwright/test';
const WEB = 4183, WS = 8797;
/** Testa o build final: servidor estático para a web e o servidor Node empacotado. */
export default defineConfig({
  testDir: 'e2e', timeout: 240_000, expect: { timeout: 60_000 }, workers: 1, reporter: [['list']],
  use: { baseURL: `http://localhost:${WEB}`, viewport: { width: 960, height: 600 }, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--enable-precise-memory-info', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] } },
  webServer: [
    { command: 'node scripts/servir-dist.mjs ' + WEB, url: `http://localhost:${WEB}`, reuseExistingServer: false },
    { command: 'node apps/server/dist/index.js', url: `http://localhost:${WS}/health`, env: { PORT: String(WS), ALLOWED_ORIGINS: `http://localhost:${WEB}` }, reuseExistingServer: false },
  ],
});
