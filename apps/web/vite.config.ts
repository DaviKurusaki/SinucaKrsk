import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'es2022', chunkSizeWarningLimit: 900, rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), taco: fileURLToPath(new URL('./taco.html', import.meta.url)) }, output: { manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined) } } },
  worker: { format: 'es' }, server: { port: 5173 },
});
