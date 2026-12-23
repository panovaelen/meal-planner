// Production server: serves the built app from ./dist and answers /api/* from Mealie.
// Run with: node server/index.ts   (Node 23+ runs TypeScript directly)
// Environment: MEALIE_URL, MEALIE_API_TOKEN (required), PORT (default 8080).
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

import { handleApi, missingEnv } from './mealie.ts'

// Fail fast: refuse to start without the required configuration.
const missing = missingEnv()
if (missing.length) {
  console.error(`Meal planner cannot start: missing environment variable(s) ${missing.join(', ')}. See .env.example.`)
  process.exit(1)
}

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.env.PORT ?? 8080)

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

createServer(async (req, res) => {
  if (await handleApi(req, res)) return

  let path: string
  try {
    path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    // e.g. "/%": not valid percent-encoding
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end('Bad request address')
    return
  }
  let file = normalize(join(root, path))
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(root, 'index.html') // single-page app fallback
  }
  const ext = extname(file)
  res.writeHead(200, {
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    'Cache-Control': file.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  createReadStream(file).pipe(res)
}).listen(port, () => {
  console.log(`Meal planner listening on :${port}, Mealie at ${process.env.MEALIE_URL}`)
})
