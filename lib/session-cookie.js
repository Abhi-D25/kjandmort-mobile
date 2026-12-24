// The cookie that keeps an editor signed in. It holds the raw session token,
// so only server code may read it: never copy the token into a response body.
//
// The name has no __Host- prefix on purpose. That prefix requires Secure, and
// WebKit may refuse Secure cookies on http://localhost and http://127.0.0.1,
// which would break signing in during local development.

const NAME = 'kjm_session'
const MAX_AGE_SECONDS = 90 * 24 * 60 * 60 // Matches the database session

// Tokens are base64url, so a cookie with anything else counts as missing.
const COOKIE_PATTERN = new RegExp(`(?:^|;)\\s*${NAME}=([A-Za-z0-9_-]+)\\s*(?:;|$)`)

export function readSessionCookie(request) {
  return request.headers.get('cookie')?.match(COOKIE_PATTERN)?.[1] || null
}

// request.url holds the address the server listens on, so the public protocol
// and host come from the headers.
function needsSecure(request) {
  const url = new URL(request.url)
  const forwarded = request.headers.get('x-forwarded-proto')?.split(',')[0].trim()
  if ((forwarded || url.protocol.replace(':', '')) === 'https') return true

  const host = request.headers.get('host') || url.host
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
  return process.env.NODE_ENV === 'production' && !isLocal
}

function setCookie(response, request, value, maxAge) {
  response.headers.append('Set-Cookie', [
    `${NAME}=${value}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(needsSecure(request) ? ['Secure'] : [])
  ].join('; '))
  return response
}

export const setSessionCookie = (response, request, token) =>
  setCookie(response, request, token, MAX_AGE_SECONDS)

export const clearSessionCookie = (response, request) => setCookie(response, request, '', 0)
