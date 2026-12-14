import { defineConfig } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Bundles what the functions in api/ run: the voice agent's server with its tools, and the
// way to Neon's sign-in. One file starts quicker than a folder of packages.
export default defineConfig({
  resolve: { alias: { '@/': `${path.resolve(__dirname, 'src')}/` } },
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    outDir: 'server/build',
    target: 'node24',
    minify: true,
    ssr: true,
    rollupOptions: { input: { mcp: 'server/index.ts', auth: 'server/auth.ts' } },
  },
});
