import { test, beforeEach, afterEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

// The real Supabase client runs against a fake PostgREST, so these tests see
// the actual schema header and URL of every database request.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.example'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'

const SITE = 'https://kjandmort-mobile.vercel.app'
const GOOD = 'move it'
const TOKEN = 'Abc-123_'.repeat(5) + 'xyz' // base64url, 43 characters like the real ones
const NINETY_DAYS = 7776000
const VISIT = { country_id: 'c-in', restaurant_name: 'Masala Bae', location: 'Tustin, CA' }

let requests = []
let sessions // Tokens the fake database accepts
let respond
const realFetch = globalThis.fetch
const realConsoleError = console.error
const realNodeEnv = process.env.NODE_ENV
console.error = () => {}

// Installed before importing: supabase-js may capture fetch at creation.
globalThis.fetch = async (url, init = {}) => {
  const request = {
    url: new URL(url),
    method: init.method,
    headers: new Headers(init.headers),
    body: init.body ? JSON.parse(init.body) : null
  }
  requests.push(request)
  return respond(request)
}

const { GET, POST } = await import('../app/api/[[...path]]/route.js')
const { PUT, DELETE } = await import('../app/api/visit/[id]/route.js')
const restaurants = await import('../app/api/restaurants/route.js')
const session = await import('../app/api/session/route.js')
const { buildVisitPayload, mapRpcError } = await import('../lib/kjmort-rpc.js')

const pgError = (message, code) => Response.json({ message, code }, { status: 400 })
const rpcName = request => request.url.pathname.replace('/rest/v1/rpc/', '')

// Mirrors the live functions: sign_in answers null for a wrong passphrase,
// while the write functions raise 28000 for a session they do not know.
function fakeDatabase(request) {
  const { p_passcode, p_session, p_id, p_restaurant_name } = request.body
  switch (rpcName(request)) {
    case 'sign_in':
      if (p_passcode !== GOOD) return Response.json(null)
      sessions.add(TOKEN)
      return Response.json(TOKEN)
    case 'check_session': return Response.json(sessions.has(p_session))
    case 'sign_out': return Response.json(sessions.delete(p_session))
  }
  if (!sessions.has(p_session)) return pgError('invalid_session', '28000')
  if (rpcName(request) === 'delete_visit') return Response.json(true)
  return Response.json({ id: p_id || 'v1', restaurant_name: p_restaurant_name })
}

beforeEach(() => {
  requests = []
  sessions = new Set([TOKEN])
  respond = fakeDatabase
})

afterEach(() => {
  if (realNodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = realNodeEnv
})

after(() => {
  globalThis.fetch = realFetch
  console.error = realConsoleError
})

const cookieHeader = token => ({ cookie: `theme=dark; kjm_session=${token}; other=1` })

function write(method, { token = TOKEN, body, headers = { origin: SITE } } = {}) {
  const id = method === 'POST' ? null : 'v1'
  const request = new Request(`${SITE}/api/visit${id ? `/${id}` : ''}`, {
    method,
    headers: { ...headers, ...(token && cookieHeader(token)) },
    ...(body && { body: JSON.stringify(body) })
  })
  const handler = { POST, PUT, DELETE }[method]
  return handler(request, { params: id ? { id } : { path: ['visit'] } })
}

const postRestaurant = ({ token, headers = { origin: SITE } } = {}) => restaurants.POST(
  new Request(`${SITE}/api/restaurants`, {
    method: 'POST',
    headers: { ...headers, ...(token && cookieHeader(token)) },
    body: JSON.stringify(FULL_BODY)
  })
)

const read = path => GET(new Request(`${SITE}/api/${path}`), { params: { path: path.split('/') } })

// Every request gets its own IP unless a test pins one
let nextIp = 0
function callSession(method, { token, passcode, ip, url = SITE, headers = { origin: SITE } } = {}) {
  nextIp += 1
  return session[method](new Request(`${url}/api/session`, {
    method,
    headers: {
      'x-forwarded-for': ip || `10.1.0.${nextIp}`,
      ...headers,
      ...(token && cookieHeader(token))
    },
    ...(passcode !== undefined && { body: JSON.stringify({ passcode }) })
  }))
}

// { value, attributes } of the session cookie a response sets, or null
function sessionCookie(response) {
  const cookies = response.headers.getSetCookie()
  if (cookies.length === 0) return null
  assert.equal(cookies.length, 1)
  const [pair, ...attributes] = cookies[0].split('; ')
  assert.ok(pair.startsWith('kjm_session='))
  return { value: pair.slice('kjm_session='.length), attributes }
}

async function assertSignInRequired(response, label) {
  assert.equal(response.status, 401, label)
  assert.equal((await response.json()).code, 'SIGN_IN_REQUIRED', label)
}

// Writes

test('writes without a session cookie get 401 and never reach the database', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    await assertSignInRequired(await write(method, { token: null, body: VISIT }), method)
  }
  await assertSignInRequired(await postRestaurant(), 'restaurants')
  assert.equal(requests.length, 0)
})

test('the passphrase no longer authorizes a write', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    await assertSignInRequired(await write(method, {
      token: null,
      headers: { origin: SITE, 'x-edit-passcode': GOOD },
      body: { ...VISIT, passcode: GOOD }
    }), method)
  }
  assert.equal(requests.length, 0)
})

test('writes with an expired session get 401', async () => {
  sessions.clear() // The database treats an expired session as unknown
  for (const method of ['POST', 'PUT', 'DELETE']) {
    await assertSignInRequired(await write(method, { body: VISIT }), method)
  }
  await assertSignInRequired(await postRestaurant({ token: TOKEN }), 'restaurants')
  assert.equal(requests.length, 4)
  assert.ok(requests.every(request => request.body.p_session === TOKEN))
})

test('writes with a tampered token get 401', async () => {
  const tampered = `${TOKEN.slice(0, -1)}A`
  for (const token of [tampered, '%00', 'a b', '"quoted"']) {
    for (const method of ['POST', 'PUT', 'DELETE']) {
      await assertSignInRequired(await write(method, { token, body: VISIT }), `${method} ${token}`)
    }
  }
  // Only a well-formed token is worth asking the database about
  assert.deepEqual(requests.map(request => request.body.p_session), [tampered, tampered, tampered])
})

test('writes after signing out get 401', async () => {
  assert.equal((await write('DELETE')).status, 200)
  assert.equal((await callSession('DELETE', { token: TOKEN })).status, 200)
  for (const method of ['POST', 'PUT', 'DELETE']) {
    await assertSignInRequired(await write(method, { body: VISIT }), method)
  }
})

test('writes need an allowed Origin, or a same-origin Referer when there is none', async () => {
  const rejected = [
    { origin: 'https://evil.example' },
    { origin: 'null' },
    { origin: 'https://evil.example', referer: `${SITE}/` },
    { referer: 'https://evil.example/' },
    {}
  ]
  for (const headers of rejected) {
    const responses = [
      await write('POST', { headers, body: VISIT }),
      await write('PUT', { headers, body: VISIT }),
      await write('DELETE', { headers }),
      await postRestaurant({ token: TOKEN, headers }),
      await callSession('POST', { headers, passcode: GOOD }),
      await callSession('DELETE', { headers, token: TOKEN })
    ]
    for (const response of responses) {
      assert.equal(response.status, 403, JSON.stringify(headers))
      assert.equal((await response.json()).code, 'ORIGIN_NOT_ALLOWED')
      assert.equal(sessionCookie(response), null)
    }
  }
  assert.equal(requests.length, 0)

  assert.equal((await write('DELETE', { headers: { referer: `${SITE}/` } })).status, 200)
})

const FULL_BODY = {
  ...VISIT,
  passcode: 'dropped',
  items: { appetizers: ['Samosa'], entrees: [], drinks: [], dessert: [] },
  items_devoured: 'Everything',
  notes: 'Ask for the corner booth',
  kj_favorite: 'Butter chicken',
  mort_favorite: 'Naan',
  rating: 5,
  is_fusion: true,
  fusion_country_id: 'c-mx',
  visit_date: '2026-12-20',
  place_id: 'P1',
  latitude: 33.74,
  longitude: -117.82,
  google_maps_uri: 'https://maps.google.com/?cid=1',
  address: '123 Main St, Tustin, CA 92780, USA',
  unknown_column: 'dropped'
}
const FULL_ARGS = {
  p_country_id: 'c-in',
  p_restaurant_name: 'Masala Bae',
  p_location: 'Tustin, CA',
  p_items_devoured: 'Everything',
  p_notes: 'Ask for the corner booth',
  p_king_julien_favorite: 'Butter chicken',
  p_mort_favorite: 'Naan',
  p_rating: 5,
  p_is_fusion: true,
  p_fusion_country_id: 'c-mx',
  p_visit_date: '2026-12-20',
  p_items: { appetizers: ['Samosa'], entrees: [], drinks: [], dessert: [] },
  p_place_id: 'P1',
  p_latitude: 33.74,
  p_longitude: -117.82,
  p_google_maps_uri: 'https://maps.google.com/?cid=1',
  p_address: '123 Main St, Tustin, CA 92780, USA'
}
const EMPTY_ARGS = {
  p_country_id: 'c-in',
  p_restaurant_name: 'Masala Bae',
  p_location: 'Tustin, CA',
  p_items_devoured: '',
  p_notes: null,
  p_king_julien_favorite: null,
  p_mort_favorite: null,
  p_rating: null,
  p_is_fusion: false,
  p_fusion_country_id: null,
  p_visit_date: null,
  p_items: null,
  p_place_id: null,
  p_latitude: null,
  p_longitude: null,
  p_google_maps_uri: null,
  p_address: null
}

test('writes with a valid session call kjmort RPCs with the exact named parameters', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await write(method, { body: FULL_BODY })
    assert.equal(response.status, 200, method)
    const text = await response.text()
    assert.equal(JSON.parse(text).success, true)
    assert.ok(!text.includes(TOKEN))
  }

  // Only RPC paths: a direct insert, update or delete would hit /rest/v1/restaurants
  assert.deepEqual(requests.map(request => request.url.pathname), [
    '/rest/v1/rpc/add_visit', '/rest/v1/rpc/update_visit', '/rest/v1/rpc/delete_visit'
  ])
  for (const request of requests) {
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('content-profile'), 'kjmort')
  }
  assert.deepEqual(requests[0].body, { p_session: TOKEN, ...FULL_ARGS })
  assert.deepEqual(requests[1].body, { p_session: TOKEN, p_id: 'v1', ...FULL_ARGS, p_update_items: true })
  assert.deepEqual(requests[2].body, { p_session: TOKEN, p_id: 'v1' })
})

test('POST /api/restaurants adds a visit like POST /api/visit', async () => {
  const response = await postRestaurant({ token: TOKEN })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { success: true, data: [{ id: 'v1', restaurant_name: 'Masala Bae' }] })
  assert.deepEqual(requests.map(rpcName), ['add_visit'])
  assert.deepEqual(requests[0].body, { p_session: TOKEN, ...FULL_ARGS })
})

test('a new visit without a date is dated today', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T12:00:00Z') })
  await write('POST', { body: VISIT })
  assert.deepEqual(requests[0].body, { p_session: TOKEN, ...EMPTY_ARGS, p_visit_date: '2026-12-23' })
})

test('an update flags items only when they were sent, and never invents a date', async () => {
  await write('PUT', { body: VISIT })
  assert.deepEqual(requests[0].body, { p_session: TOKEN, p_id: 'v1', ...EMPTY_ARGS, p_update_items: false })

  await write('PUT', { body: { ...VISIT, items: null } })
  assert.equal(requests[1].body.p_items, null)
  assert.equal(requests[1].body.p_update_items, true, 'null clears the stored items')
})

test('rating is sent as an integer or null', async () => {
  for (const [rating, expected] of [[4, 4], ['4', 4], [0, null], ['', null], [null, null]]) {
    await write('POST', { body: { ...VISIT, rating } })
    assert.equal(requests.at(-1).body.p_rating, expected, JSON.stringify(rating))
  }
})

test('invalid visit data gets 400', async () => {
  const bad = [
    { restaurant_name: 'No country' },
    { ...VISIT, latitude: 91 },
    { ...VISIT, rating: 4.5 },
    { ...VISIT, visit_date: 'yesterday' },
    { ...VISIT, items: ['not an object'] },
    { ...VISIT, google_maps_uri: 'javascript:alert(1)' }
  ]
  for (const body of bad) {
    assert.equal((await write('POST', { body })).status, 400, JSON.stringify(body))
  }
  assert.equal(requests.length, 0)
})

test('a visit needs a real name and a country', async () => {
  const cases = [
    [{ restaurant_name: undefined }, 'Add the restaurant name.'],
    [{ restaurant_name: '' }, 'Add the restaurant name.'],
    [{ restaurant_name: ' \t ' }, 'Add the restaurant name.'],
    [{ country_id: null }, 'Pick the cuisine country.'],
    [{ country_id: undefined }, 'Pick the cuisine country.']
  ]
  for (const method of ['POST', 'PUT']) {
    for (const [patch, error] of cases) {
      const response = await write(method, { body: { ...VISIT, ...patch } })
      assert.equal(response.status, 400, `${method} ${JSON.stringify(patch)}`)
      assert.deepEqual(await response.json(), { error, message: error, code: 'INVALID_DATA' })
    }
  }
  assert.equal(requests.length, 0)
})

test('the restaurant name is trimmed before saving', async () => {
  await write('POST', { body: { ...VISIT, restaurant_name: '  Masala Bae ' } })
  assert.equal(requests[0].body.p_restaurant_name, 'Masala Bae')
})

test('en and em dashes in the name and notes are saved as hyphens', () => {
  const build = fields => buildVisitPayload({ ...VISIT, ...fields })
  assert.equal(build({ restaurant_name: 'Chubby Dumplings\u2014MICHELIN' }).restaurant_name, 'Chubby Dumplings - MICHELIN')
  assert.equal(build({ restaurant_name: ' Cafe  \u2013  Bar ' }).restaurant_name, 'Cafe - Bar')
  assert.equal(build({ restaurant_name: 'SHABU-WORKS' }).restaurant_name, 'SHABU-WORKS')
  assert.equal(build({ notes: 'Great \u2014 go back\n\u2013 try the naan' }).notes, 'Great - go back\n - try the naan')
  assert.equal(build({ notes: '' }).notes, null)
  assert.equal('notes' in build({}), false)
})

test('missing name and country errors from the database stay clear', () => {
  for (const [message, expected] of [
    ['restaurant_name_required', 'Add the restaurant name.'],
    ['country_required', 'Pick the cuisine country.']
  ]) {
    const { status, code, message: shown } = mapRpcError({ code: '23514', message })
    assert.deepEqual([status, code, shown], [400, 'INVALID_DATA', expected])
  }
})

test('RPC errors map by SQLSTATE or by message', () => {
  const cases = [
    [{ code: '54000', message: '' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: 'P0001', message: 'passcode_throttled' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: 'P0001', message: 'Too many attempts' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: 'P0001', message: 'passcode_locked' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: '28000', message: '' }, 401, 'SIGN_IN_REQUIRED'],
    [{ code: 'P0001', message: 'invalid_session' }, 401, 'SIGN_IN_REQUIRED'],
    [{ code: 'P0002', message: '' }, 404, 'NOT_FOUND'],
    [{ code: 'P0001', message: 'visit_not_found' }, 404, 'NOT_FOUND'],
    [{ code: '40P01', message: 'deadlock detected', details: 'blocked by process 7' }, 500, 'RPC_FAILED']
  ]
  for (const [error, status, code] of cases) {
    const mapped = mapRpcError(error)
    assert.deepEqual([mapped.status, mapped.code], [status, code], JSON.stringify(error))
  }
})

test('writes to a missing visit get 404, and other database errors stay private', async () => {
  respond = () => pgError('visit_not_found', 'P0002')
  assert.equal((await write('PUT', { body: VISIT })).status, 404)
  respond = () => Response.json(false)
  assert.equal((await write('DELETE')).status, 404)
  respond = () => Response.json({ id: null, restaurant_name: null })
  assert.equal((await write('PUT', { body: VISIT })).status, 404)

  respond = () => pgError('relation "secret_table" is broken', 'XX000')
  const response = await write('POST', { body: VISIT })
  assert.equal(response.status, 500)
  assert.ok(!(await response.text()).includes('secret_table'))
})

// Signing in and out

test('signing in sets an HttpOnly cookie and keeps the token out of the body', async () => {
  const response = await callSession('POST', { passcode: GOOD })
  assert.equal(response.status, 200)
  assert.deepEqual(sessionCookie(response), {
    value: TOKEN,
    attributes: ['Path=/', `Max-Age=${NINETY_DAYS}`, 'HttpOnly', 'SameSite=Lax', 'Secure']
  })
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { signedIn: true })

  assert.deepEqual(requests.map(rpcName), ['sign_in'])
  assert.deepEqual(requests[0].body, { p_passcode: GOOD })
  assert.equal(requests[0].headers.get('content-profile'), 'kjmort')
})

test('a wrong or missing passphrase gets 401 and no cookie', async () => {
  for (const passcode of ['wrong', '', null, 7, undefined]) {
    const response = await callSession('POST', { passcode })
    assert.equal(response.status, 401, JSON.stringify(passcode))
    assert.equal((await response.json()).code, 'INVALID_PASSCODE')
    assert.equal(sessionCookie(response), null)
  }
  assert.deepEqual(requests.map(request => request.body.p_passcode), ['wrong'])
})

test('a database throttle (SQLSTATE 54000) on sign-in becomes 429', async () => {
  respond = () => pgError('passcode_throttled', '54000')
  const response = await callSession('POST', { passcode: GOOD })
  assert.equal(response.status, 429)
  const { code, message } = await response.json()
  assert.equal(code, 'PASSCODE_THROTTLED')
  assert.equal(message, 'Too many failed attempts. Try again in 15 minutes.')
  assert.equal(sessionCookie(response), null)
})

test('ten wrong passphrases lock an IP for 15 minutes', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const ip = '198.51.100.7'
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await callSession('POST', { passcode: 'wrong', ip })).status, 401)
  }

  const sent = requests.length
  assert.equal((await callSession('POST', { passcode: GOOD, ip })).status, 429)
  assert.equal(requests.length, sent, 'locked requests stay away from the database')
  assert.equal((await callSession('POST', { passcode: GOOD })).status, 200, 'other IPs still work')

  t.mock.timers.tick(15 * 60 * 1000)
  assert.equal((await callSession('POST', { passcode: GOOD, ip })).status, 200)
})

test('signing in resets the failure count', async () => {
  const ip = '198.51.100.8'
  for (let round = 0; round < 2; round += 1) {
    for (let i = 0; i < 9; i += 1) await callSession('POST', { passcode: 'wrong', ip })
    assert.equal((await callSession('POST', { passcode: GOOD, ip })).status, 200)
  }
})

test('GET /api/session renews the cookie of a valid session', async () => {
  const response = await callSession('GET', { token: TOKEN, headers: {} })
  const { value, attributes } = sessionCookie(response)
  assert.equal(value, TOKEN)
  assert.ok(attributes.includes(`Max-Age=${NINETY_DAYS}`))
  assert.ok(attributes.includes('HttpOnly'))
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { signedIn: true })
  assert.deepEqual(requests.map(rpcName), ['check_session'])
  assert.deepEqual(requests[0].body, { p_session: TOKEN })
})

test('GET /api/session clears the cookie of an invalid session', async () => {
  sessions.clear()
  const response = await callSession('GET', { token: TOKEN })
  const { value, attributes } = sessionCookie(response)
  assert.equal(value, '')
  assert.ok(attributes.includes('Max-Age=0'))
  assert.deepEqual(await response.json(), { signedIn: false })
})

test('GET /api/session without a cookie is signed out, without a database call', async () => {
  assert.deepEqual(await (await callSession('GET')).json(), { signedIn: false })
  assert.equal(requests.length, 0)
})

test('DELETE /api/session ends the session and clears the cookie', async () => {
  const response = await callSession('DELETE', { token: TOKEN })
  assert.deepEqual(await response.json(), { signedIn: false })
  assert.equal(sessionCookie(response).value, '')
  assert.ok(sessionCookie(response).attributes.includes('Max-Age=0'))
  assert.deepEqual(requests.map(rpcName), ['sign_out'])
  assert.deepEqual(requests[0].body, { p_session: TOKEN })
  assert.equal(sessions.size, 0)
})

test('a database failure keeps the cookie, so nobody is signed out by an outage', async () => {
  respond = () => pgError('down', 'XX000')
  for (const method of ['GET', 'DELETE']) {
    const response = await callSession(method, { token: TOKEN })
    assert.equal(response.status, 500, method)
    assert.equal(sessionCookie(response), null, method)
  }
})

test('the cookie is Secure everywhere except on plain http localhost', async () => {
  const isSecure = async (url, headers = {}) => {
    const response = await callSession('GET', { url, headers })
    return sessionCookie(response).attributes.includes('Secure')
  }
  process.env.NODE_ENV = 'production'
  assert.equal(await isSecure(SITE), true)
  assert.equal(await isSecure('http://kjandmort.example'), true)
  assert.equal(await isSecure('http://localhost:3000', { 'x-forwarded-proto': 'https' }), true)
  assert.equal(await isSecure('http://0.0.0.0:3000', { host: 'kjandmort.example' }), true)
  assert.equal(await isSecure('http://localhost:3000'), false)
  assert.equal(await isSecure('http://127.0.0.1:3000', { 'x-forwarded-proto': 'http' }), false)
  process.env.NODE_ENV = 'development'
  assert.equal(await isSecure('http://192.168.1.20:3000'), false)
})

test('no client code stores the passphrase or handles the token', () => {
  const root = new URL('../', import.meta.url)
  const files = ['app', 'components', 'hooks', 'lib'].flatMap(folder =>
    readdirSync(new URL(folder, root), { recursive: true })
      .filter(name => /\.(js|jsx|mjs|ts|tsx)$/.test(name))
      .map(name => `${folder}/${name}`))
  assert.ok(files.includes('components/PasscodeSheet.jsx'))

  // The one exception: app load deletes the passphrase older versions stored
  const cleanup = "localStorage.removeItem('kjmort_edit_passcode')"
  assert.equal(readFileSync(new URL('app/page.js', root), 'utf8').split(cleanup).length, 2)

  for (const file of files) {
    const text = readFileSync(new URL(file, root), 'utf8')
    const source = file === 'app/page.js' ? text.replace(cleanup, '') : text
    assert.doesNotMatch(source, /kjmort_edit_passcode|x-edit-passcode|(get|save|clear)SavedPasscode/i, file)
    if (/passcode|passphrase|session-cookie/i.test(source)) {
      assert.doesNotMatch(source, /localStorage|sessionStorage|document\.cookie/, file)
    }
    if (source.includes("'use client'")) assert.doesNotMatch(source, /kjm_session|session-cookie/, file)
  }
})

// Reads

test('reads stay open to anyone', async () => {
  respond = () => Response.json([])
  for (const path of ['aggregate', 'countries', 'restaurants-index']) {
    assert.equal((await read(path)).status, 200, path)
  }
})

test('GET /api/restaurants lists all visits, or one country with country_id', async () => {
  respond = () => Response.json([{ id: 'v1' }])
  for (const [query, filter] of [['', null], ['?country_id=c-in', 'eq.c-in']]) {
    const response = await restaurants.GET(new Request(`${SITE}/api/restaurants${query}`))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), [{ id: 'v1' }])
    const request = requests.at(-1)
    assert.equal(request.method, 'GET')
    assert.equal(request.headers.get('accept-profile'), 'kjmort')
    assert.equal(request.url.searchParams.get('country_id'), filter)
  }
})

test('aggregate reads schema kjmort and reports the latest visit per country', async () => {
  respond = ({ url }) => Response.json(url.pathname.endsWith('/countries')
    ? [
        { id: 'c-in', name: 'India', country_code: 'IN' },
        { id: 'c-mx', name: 'Mexico', country_code: 'MX' },
        { id: 'c-fr', name: 'France', country_code: 'FR' }
      ]
    : [
        { country_id: 'c-in', fusion_country_id: 'c-mx', restaurant_name: 'Curry Taco', visit_date: '2026-12-01' },
        { country_id: 'c-in', fusion_country_id: null, restaurant_name: 'Masala Bae', visit_date: '2026-01-01' }
      ])
  const response = await read('aggregate')
  const summary = (await response.json()).map(c =>
    [c.country_code, c.visit_count, c.last_restaurant, c.last_visit_date])
  assert.deepEqual(summary, [
    ['IN', 2, 'Curry Taco', '2026-12-01'],
    ['MX', 1, 'Curry Taco', '2026-12-01'],
    ['FR', 0, null, null]
  ])
  for (const request of requests) assert.equal(request.headers.get('accept-profile'), 'kjmort')
})

test('country details work by path and query, and 404 when unknown', async () => {
  respond = ({ url }) => {
    if (!url.pathname.endsWith('/countries')) {
      return Response.json(url.searchParams.has('country_id') ? [{ id: 'v1', place_id: 'P1' }] : [])
    }
    return Response.json(url.searchParams.get('country_code') === 'eq.IN' ? [{ id: 'c-in', name: 'India' }] : [])
  }
  for (const path of ['country/in', 'country?code=IN']) {
    const response = await GET(
      new Request(`${SITE}/api/${path}`),
      { params: { path: path.split('?')[0].split('/') } }
    )
    assert.equal(response.status, 200, path)
    assert.deepEqual((await response.json()).restaurants, [{ id: 'v1', place_id: 'P1' }])
  }
  assert.equal((await read('country/ZZ')).status, 404)
})

test('restaurants-index flattens the country and includes place fields', async () => {
  const place = { address: '123 Main St', place_id: 'P1', latitude: 1, longitude: 2, visit_date: '2026-12-01' }
  respond = () => Response.json([
    { id: 'v1', ...VISIT, ...place, countries: { name: 'India', country_code: 'IN' } }
  ])
  assert.deepEqual(await (await read('restaurants-index')).json(), [
    { id: 'v1', ...VISIT, ...place, country_name: 'India', country_code: 'IN' }
  ])
})
