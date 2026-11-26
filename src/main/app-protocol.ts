import { promises as fs } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { APP_CONFIG } from '@shared/app-config'
import { mimeForPath } from '@shared/mime'
import { protocol } from 'electron'

const RENDERER_ROOT = join(__dirname, '../renderer')

export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'app',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true
      }
    }
  ])
}

function connectSources(dev: boolean): string {
  const sources = new Set(["'self'", ...APP_CONFIG.csp.connectSrc])
  if (dev) {
    sources.add('ws:')
    sources.add('http:')
    sources.add('https:')
  }
  return [...sources].join(' ')
}

export function cspFor(dev: boolean): string {
  return [
    "default-src 'none'",
    dev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources(dev)}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join('; ')
}

export function installAppProtocol(): void {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host !== 'bundle') {
        return new Response('Not found', { status: 404 })
      }
      const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html'
      const target = resolve(RENDERER_ROOT, relative)
      if (target !== RENDERER_ROOT && !target.startsWith(`${RENDERER_ROOT}${sep}`)) {
        return new Response('Forbidden', { status: 403 })
      }
      const data = await fs.readFile(target)
      return new Response(new Uint8Array(data), {
        headers: {
          'content-type': mimeForPath(target),
          'content-security-policy': cspFor(false)
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
