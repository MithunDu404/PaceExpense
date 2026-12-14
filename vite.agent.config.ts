import { defineConfig } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Bundles the voice agent's tools (src/agent) for the pace-mcp edge function,
// so the server runs the very code the app calculates with.
export default defineConfig({
  resolve: { alias: { '@/': `${path.resolve(__dirname, 'src')}/` } },
  publicDir: false,
  build: {
    outDir: 'supabase/functions/pace-mcp',
    emptyOutDir: false,
    target: 'es2022',
    lib: { entry: 'src/agent/index.ts', formats: ['es'], fileName: () => 'core.js' },
  },
});
