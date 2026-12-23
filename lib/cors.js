import { getClientIp } from './rate-limit.js'

const PRODUCTION_ORIGIN = 'https://kjandmort-mobile.vercel.app'
const PREVIEW_ORIGIN = /^https:\/\/kjandmort-mobile-[a-z0-9-]+\.vercel\.app$/
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

function isAllowedOrigin(origin) {
  if (!origin) return false
  if (origin === PRODUCTION_ORIGIN || PREVIEW_ORIGIN.test(origin)) return true
  if (process.env.NODE_ENV !== 'production' && LOCAL_ORIGIN.test(origin)) return true

  // A "*" entry never equals a real origin, so a wildcard here has no effect.
  return (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(entry => entry.trim().replace(/\/$/, ''))
    .includes(origin)
}

// The request's Origin when it is on the allowlist, otherwise null.
export function getAllowedOrigin(request) {
  const origin = request.headers.get('origin')
  return isAllowedOrigin(origin) ? origin : null
}

export function applyCors(response, request) {
  const origin = getAllowedOrigin(request)
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin)
    response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Edit-Passcode')
  }
  response.headers.append('Vary', 'Origin')
  return response
}

// Browsers omit Origin on same-origin GETs, so Referer is checked as well.
// The passcode is only checked for presence here: this keeps casual callers
// off the billed Places proxy, and does not authorize writes.
export function isAllowedOriginOrPasscode(request) {
  if (request.headers.get('x-edit-passcode')) return true

  const origin = request.headers.get('origin')
  if (origin) return isAllowedOrigin(origin)

  try {
    return isAllowedOrigin(new URL(request.headers.get('referer')).origin)
  } catch {
    return false
  }
}

// Shared gate for the Places routes: a 403 or 429 response, or null to proceed.
export function rejectIfBlocked(request, checkRateLimit) {
  if (!isAllowedOriginOrPasscode(request)) {
    return applyCors(Response.json({ error: 'Origin not allowed' }, { status: 403 }), request)
  }

  const { allowed, resetAt } = checkRateLimit(getClientIp(request))
  if (!allowed) {
    const retryAfter = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))
    return applyCors(Response.json(
      { error: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    ), request)
  }
  return null
}
