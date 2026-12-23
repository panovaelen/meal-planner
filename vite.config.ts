import { execSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

import { handleApi } from './server/mealie.ts'

// Local dev: read MEALIE_* from .env (gitignored) or the shell, for the server code only.
// They are not VITE_ variables, so they never reach the browser bundle.
const fileEnv = loadEnv('development', process.cwd(), 'MEALIE_')
for (const [key, value] of Object.entries(fileEnv)) process.env[key] ??= value

// In development, answer /api/* with the same code the production server uses.
const mealieApi: Plugin = {
  name: 'mealie-api',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      handleApi(req, res).then((handled) => {
        if (!handled) next()
      }, next)
    })
  },
}

// Phone preview (npm run build:demo, mode "demo"): the same app, but /api/* is answered in the browser
// from sample recipes by demo/main.ts. No Mealie address or token is read and no Mealie call is made.
// Only this mode swaps the entry point; a normal build (the Dockerfile's) never includes demo/.
const DEMO_SEARCH =
  'A meal planner for a family week, shown with sample meals. Plan a Thursday to Wednesday week, swap dishes, ' +
  'change sides, clear a day and see the shopping list, on a phone or a laptop. Recipe cards with photos, a week map and a list view.'
const demoEntry: Plugin = {
  name: 'demo-entry',
  transformIndexHtml: {
    order: 'pre', // before Vite reads the script tag, so the entry swap counts
    handler: (html) =>
      html
        .replace('/src/main.tsx', '/demo/main.ts')
        .replace('<title>Meal planner</title>', `<title>Meal planner preview</title>\n    <meta name="claude:search" content="${DEMO_SEARCH}" />`),
  },
  // Recipe photos for the preview: DEMO_PHOTOS=<folder with photos.json and the photos> npm run build:demo.
  // Copied into dist-demo/photos only; the household's photos never go into this public repo.
  // Same for shopping list food photos: DEMO_FOOD_PHOTOS=<folder> copies into dist-demo/food-photos.
  closeBundle() {
    for (const [name, dir] of [
      ['DEMO_PHOTOS', 'photos'],
      ['DEMO_FOOD_PHOTOS', 'food-photos'],
    ]) {
      const from = process.env[name]
      if (!from) continue
      if (!existsSync(`${from}/photos.json`)) throw new Error(`${name}: no photos.json in ${from}`)
      cpSync(from, path.resolve(__dirname, `dist-demo/${dir}`), { recursive: true })
    }
  },
}

/** Footer label of the preview: the last release it builds on, e.g. "0.2.0 preview". */
function demoVersion() {
  try {
    return `${execSync('git describe --tags --abbrev=0', { encoding: 'utf8' }).trim().replace(/^v/, '')} preview`
  } catch {
    return 'preview'
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), mode === 'demo' ? demoEntry : mealieApi],
  // The preview is hosted under a sub-path, so it loads its files by relative address.
  base: mode === 'demo' ? './' : '/',
  build: mode === 'demo' ? { outDir: 'dist-demo' } : undefined,
  // Preview only: Vite turns process.env into {} in browser code, so the server code would never see the
  // pretend Mealie's settings that demo/main.ts puts on globalThis.process.
  define:
    mode === 'demo'
      ? { 'process.env': 'globalThis.process.env', 'import.meta.env.VITE_APP_VERSION': JSON.stringify(demoVersion()) }
      : undefined,
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Listen on the local network too, so the app can be opened on a phone on the same Wi-Fi.
  server: { host: true, port: 5173 },
}))
