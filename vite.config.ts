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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), mealieApi],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Listen on the local network too, so the app can be opened on a phone on the same Wi-Fi.
  server: { host: true, port: 5173 },
})
