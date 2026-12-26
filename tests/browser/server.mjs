// Run against the production bundle on a fresh loopback origin. No external files
// or remote releases are necessary, and the test never installs a package.
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'

const types = {'.jpg':'image/jpeg','.wasm':'application/wasm', '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
  '.webmanifest':'application/manifest+json', '.png':'image/png', '.json':'application/json',
  '.ttf':'font/ttf', '.woff2':'font/woff2'}
export const dist = new Map(readdirSync('dist', {recursive:true, withFileTypes:true})
  .filter(entry=>entry.isFile()).map(entry=>{
    const path = (entry.parentPath + '/' + entry.name).replaceAll('\\','/')
    return [path.slice('dist'.length),readFileSync(path)]
  }))
let revision = 'initial'
export const server = createServer((req,res) => {
  let path = decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  if (path.endsWith('/')) path += 'index.html'
  let body = dist.get(path)
  if (!body || revision === 'offline') return res.writeHead(503).end()
  if (path === '/sw.js' && revision !== 'initial') {
    const hash = revision === 'broken' ? 'a'.repeat(16) : 'b'.repeat(16)
    body = body.toString().replace(/himotoku-[a-f0-9]{16}/, 'himotoku-'+hash)
  }
  if (path === '/guide.css' && revision === 'broken') body = 'stale content'
  res.writeHead(200, {'Content-Type':types[extname(path)] ?? 'application/octet-stream','Cache-Control':'no-store'})
  res.end(body)
})

export function setRevision(value) { revision=value }
