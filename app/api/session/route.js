import { applyCors } from '../../../lib/cors.js'
import {
  assertAllowedOrigin,
  checkSession,
  errorResponse,
  readJsonBody,
  signIn,
  signOut
} from '../../../lib/kjmort-rpc.js'
import { clearSessionCookie, readSessionCookie, setSessionCookie } from '../../../lib/session-cookie.js'

export const dynamic = 'force-dynamic'

// Every response is about one device, so none may be cached.
function respond(request, response) {
  response.headers.set('Cache-Control', 'no-store')
  return applyCors(response, request)
}

const sessionState = signedIn => Response.json({ signedIn })

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

// GET /api/session - Is this device signed in? Restarts the 90 days if so.
export async function GET(request) {
  try {
    const token = readSessionCookie(request)
    if (token && await checkSession(token)) {
      return respond(request, setSessionCookie(sessionState(true), request, token))
    }
    return respond(request, clearSessionCookie(sessionState(false), request))
  } catch (error) {
    return respond(request, errorResponse(error, 'Failed to check the session'))
  }
}

// POST /api/session { passcode } - Sign in. The token only goes in the cookie.
export async function POST(request) {
  try {
    assertAllowedOrigin(request)
    const body = await readJsonBody(request)
    const token = await signIn(request, body?.passcode)
    return respond(request, setSessionCookie(sessionState(true), request, token))
  } catch (error) {
    return respond(request, errorResponse(error, 'Failed to sign in'))
  }
}

// DELETE /api/session - Sign out. If the database call fails the cookie stays,
// so the user can try again instead of leaving a live session behind.
export async function DELETE(request) {
  try {
    assertAllowedOrigin(request)
    const token = readSessionCookie(request)
    if (token) await signOut(token)
    return respond(request, clearSessionCookie(sessionState(false), request))
  } catch (error) {
    return respond(request, errorResponse(error, 'Failed to sign out'))
  }
}
