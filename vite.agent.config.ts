import { defineConfig } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Bundles the voice agent's server and tools into one file for api/mcp.js: it starts
// quicker than a folder of packages, and runs the very code the app calculates with.
export default defineConfig({
  resolve: { alias: { '@/': `${path.resolve(__dirname, 'src')}/` } },
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    outDir: 'server/build',
    target: 'node24',
    minify: true,
    ssr: 'server/index.ts',
    rollupOptions: { output: { entryFileNames: 'mcp.js' } },
  },
});
