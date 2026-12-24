import { supabase } from './supabase.js'
import { isFromAllowedOrigin } from './cors.js'
import { sanitizeItems } from './items.js'
import {
  checkPasscodeThrottle,
  clearPasscodeFailures,
  getClientIp,
  recordPasscodeFailure
} from './rate-limit.js'
import { readSessionCookie } from './session-cookie.js'
import { normalizeDashes } from './text.js'

// The visit arguments shared by add_visit and update_visit. Every argument is
// sent explicitly: an omitted p_visit_date would default to today in SQL, which
// would silently date an undated visit when it is edited.
const visitArgs = payload => ({
  p_country_id: payload.country_id,
  p_restaurant_name: payload.restaurant_name,
  p_location: payload.location,
  p_items_devoured: payload.items_devoured ?? '',
  p_notes: payload.notes ?? null,
  p_king_julien_favorite: payload.king_julien_favorite ?? null,
  p_mort_favorite: payload.mort_favorite ?? null,
  p_rating: payload.rating ?? null,
  p_is_fusion: payload.is_fusion ?? false,
  p_fusion_country_id: payload.fusion_country_id ?? null,
  p_visit_date: payload.visit_date ?? null,
  p_items: payload.items ?? null,
  p_place_id: payload.place_id ?? null,
  p_latitude: payload.latitude ?? null,
  p_longitude: payload.longitude ?? null,
  p_google_maps_uri: payload.google_maps_uri ?? null,
  p_address: payload.address ?? null
})

// The database contract: function names and named parameters must match the
// SQL signatures. The schema ('kjmort') is set in lib/supabase.js.
const RPC = {
  signIn: passcode => ['sign_in', { p_passcode: passcode }],
  checkSession: session => ['check_session', { p_session: session }],
  signOut: session => ['sign_out', { p_session: session }],
  addVisit: (session, payload) =>
    ['add_visit', { p_session: session, ...visitArgs(payload) }],
  updateVisit: (session, id, payload) =>
    ['update_visit', {
      p_session: session,
      p_id: id,
      ...visitArgs(payload),
      // Without this flag the database keeps the stored items
      p_update_items: payload.items !== undefined
    }],
  deleteVisit: (session, id) =>
    ['delete_visit', { p_session: session, p_id: id }]
}

// An error whose message is safe to send to the client.
export class ApiError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

const invalidPasscode = () => new ApiError(401, 'Invalid passphrase', 'INVALID_PASSCODE')
const signInRequired = () => new ApiError(401, 'Sign in to edit.', 'SIGN_IN_REQUIRED')
const visitNotFound = () => new ApiError(404, 'Visit not found', 'NOT_FOUND')
const nameRequired = () => new ApiError(400, 'Add the restaurant name.', 'INVALID_DATA')
const countryRequired = () => new ApiError(400, 'Pick the cuisine country.', 'INVALID_DATA')
const passcodeThrottled = () =>
  new ApiError(429, 'Too many failed attempts. Try again in 15 minutes.', 'PASSCODE_THROTTLED')

// Bad input: malformed uuid/date, missing value, unknown country, failed check
const BAD_DATA_CODES = ['22P02', '22007', '22008', '23502', '23503', '23514']

export function mapRpcError(error) {
  const text = [error.message, error.details, error.hint].filter(Boolean).join(' ').toLowerCase()

  // The lookbehind keeps "blocked" and "deadlocked" from reading as a lockout.
  if (error.code === '54000' || /throttl|too many|(?<![a-z])locked/.test(text)) {
    return passcodeThrottled()
  }
  if (error.code === '28000' || text.includes('invalid_session')) return signInRequired()
  if (error.code === 'P0002' || text.includes('visit_not_found')) return visitNotFound()

  if (text.includes('restaurant_name_required')) return nameRequired()
  if (text.includes('country_required')) return countryRequired()

  console.error('Supabase RPC error:', error.code, error.message)
  if (BAD_DATA_CODES.includes(error.code)) return new ApiError(400, 'Invalid visit data', 'INVALID_DATA')
  return new ApiError(500, 'Could not save changes', 'RPC_FAILED')
}

async function callRpc([name, args]) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw mapRpcError(error)
  return data
}

// Functions declared "returns setof" answer with an array, others with a row.
const firstRow = data => (Array.isArray(data) ? data[0] : data)

export async function addVisit(session, payload) {
  const row = firstRow(await callRpc(RPC.addVisit(session, payload)))
  if (!row) throw new ApiError(500, 'Could not save changes', 'RPC_FAILED')
  return row
}

export async function updateVisit(session, id, payload) {
  const row = firstRow(await callRpc(RPC.updateVisit(session, id, payload)))
  // A null composite can also arrive as a row whose fields are all null.
  if (!row?.id) throw visitNotFound()
  return row
}

export async function deleteVisit(session, id) {
  const deleted = await callRpc(RPC.deleteVisit(session, id))
  if (deleted === false) throw visitNotFound()
  return true
}

export async function checkSession(session) {
  return (await callRpc(RPC.checkSession(session))) === true
}

export async function signOut(session) {
  await callRpc(RPC.signOut(session))
}

// Trades the shared passphrase for a session token, counting wrong guesses per
// IP. The database keeps its own count, which is the hard limit.
export async function signIn(request, passcode) {
  const ip = getClientIp(request)
  if (!checkPasscodeThrottle(ip).allowed) throw passcodeThrottled()
  if (!passcode || typeof passcode !== 'string') throw invalidPasscode()

  const token = await callRpc(RPC.signIn(passcode))
  if (!token) {
    recordPasscodeFailure(ip)
    throw invalidPasscode()
  }
  clearPasscodeFailures(ip)
  return token
}

// Browsers attach the session cookie on their own, so a request that changes
// something must also come from one of our pages.
export function assertAllowedOrigin(request) {
  if (!isFromAllowedOrigin(request)) {
    throw new ApiError(403, 'Origin not allowed', 'ORIGIN_NOT_ALLOWED')
  }
}

// Runs a write with the session token from the cookie. The write RPC itself
// decides whether that session is still valid.
export async function withSession(request, write) {
  assertAllowedOrigin(request)
  const session = readSessionCookie(request)
  if (!session) throw signInRequired()
  return write(session)
}

// Turns any thrown error into a response without exposing internals. The text
// is sent as both error and message, so API clients can read either.
export function errorResponse(error, fallbackMessage) {
  if (error instanceof ApiError) {
    const { status, code, message } = error
    return Response.json({ error: message, message, code }, { status })
  }
  console.error(fallbackMessage, error)
  return Response.json({ error: fallbackMessage }, { status: 500 })
}

// The JSON body, or null when it is missing or malformed.
export async function readJsonBody(request) {
  const body = await request.json().catch(() => null)
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null
}

function parseCoordinate(value, field, limit) {
  if (value === null || value === '') return null
  const number = typeof value === 'boolean' ? NaN : Number(value)
  if (!Number.isFinite(number) || Math.abs(number) > limit) {
    throw new ApiError(400, `${field} is out of range`, 'INVALID_DATA')
  }
  return number
}

function parseRating(value) {
  if (!value) return null
  const rating = typeof value === 'boolean' ? NaN : Number(value)
  if (!Number.isInteger(rating)) {
    throw new ApiError(400, 'rating must be a whole number', 'INVALID_DATA')
  }
  return rating || null
}

function parseItems(items) {
  try {
    return sanitizeItems(items)
  } catch (error) {
    throw new ApiError(400, error.message, 'INVALID_DATA')
  }
}

function parseVisitDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, 'visit_date must be YYYY-MM-DD', 'INVALID_DATA')
  }
  return value
}

// Stored and later rendered as a link, so only web URLs are accepted.
function parseMapsUri(value) {
  if (!value) return null
  if (!/^https:\/\//i.test(value)) {
    throw new ApiError(400, 'google_maps_uri must be an https URL', 'INVALID_DATA')
  }
  return value
}

// Validates a request body and keeps only known visit columns. Optional fields
// are included only when the request has them.
export function buildVisitPayload(body) {
  const { country_id, location } = body || {}
  const restaurant_name = typeof body?.restaurant_name === 'string' ? normalizeDashes(body.restaurant_name) : ''
  if (!restaurant_name) throw nameRequired()
  if (!country_id) throw countryRequired()
  if (!location) throw new ApiError(400, 'Add a city or location.', 'INVALID_DATA')

  const payload = { country_id, restaurant_name, location }
  const copy = (field, parse, value = body[field]) => {
    if (value !== undefined) payload[field] = parse(value)
  }
  const orNull = value => value || null

  copy('items', parseItems)
  copy('items_devoured', value => value || '') // Legacy free-text field
  copy('notes', value => normalizeDashes(value) || null)
  copy('king_julien_favorite', orNull, body.king_julien_favorite ?? body.kj_favorite)
  copy('mort_favorite', orNull)
  copy('rating', parseRating)
  copy('is_fusion', Boolean)
  copy('fusion_country_id', orNull)
  copy('place_id', orNull)
  copy('latitude', value => parseCoordinate(value, 'latitude', 90))
  copy('longitude', value => parseCoordinate(value, 'longitude', 180))
  copy('google_maps_uri', parseMapsUri)
  copy('address', orNull)
  if (body.visit_date) payload.visit_date = parseVisitDate(body.visit_date)

  return payload
}

// Shared by POST /api/visit and POST /api/restaurants.
export async function createVisit(request) {
  const row = await withSession(request, async session =>
    addVisit(session, {
      visit_date: new Date().toISOString().split('T')[0],
      ...buildVisitPayload(await readJsonBody(request))
    }))
  return Response.json({ success: true, data: [row] })
}
