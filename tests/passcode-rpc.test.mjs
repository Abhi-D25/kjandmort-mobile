import { test, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'

// The real Supabase client runs against a fake PostgREST, so these tests see
// the actual schema header and URL of every database request.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://db.example'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'

const GOOD = 'move it'
const VISIT = { country_id: 'c-in', restaurant_name: 'Masala Bae', location: 'Tustin, CA' }

let requests = []
let respond
const realFetch = globalThis.fetch
const realConsoleError = console.error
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
const { mapRpcError, verifyPasscode } = await import('../lib/kjmort-rpc.js')

after(() => {
  globalThis.fetch = realFetch
  console.error = realConsoleError
})

const pgError = (message, code) => Response.json({ message, code }, { status: 400 })
const rpcName = request => request.url.pathname.replace('/rest/v1/rpc/', '')

// Mirrors the live functions: verify_passcode answers false for a wrong
// passcode, while the write functions raise 28P01.
function fakeDatabase(request) {
  const { p_passcode, p_id } = request.body
  const name = rpcName(request)
  if (name === 'verify_passcode') return Response.json(p_passcode === GOOD)
  if (p_passcode !== GOOD) return pgError('invalid_passcode', '28P01')
  if (name === 'delete_visit') return Response.json(true)
  return Response.json({ id: p_id || 'v1', restaurant_name: request.body.p_restaurant_name })
}

// Accepts the passcode, then answers the write itself with `answer`.
const respondToWrite = answer => request =>
  rpcName(request) === 'verify_passcode' ? Response.json(true) : answer()

beforeEach(() => {
  requests = []
  respond = fakeDatabase
})

let nextIp = 0
function write(method, { passcode, body, ip } = {}) {
  nextIp += 1
  const id = method === 'POST' ? null : 'v1'
  const request = new Request(`https://kjandmort-mobile.vercel.app/api/visit${id ? `/${id}` : ''}`, {
    method,
    headers: {
      'x-forwarded-for': ip || `10.1.0.${nextIp}`,
      ...(passcode && { 'x-edit-passcode': passcode })
    },
    ...(body && { body: JSON.stringify(body) })
  })
  const handler = { POST, PUT, DELETE }[method]
  return handler(request, { params: id ? { id } : { path: ['visit'] } })
}
const read = path => GET(
  new Request(`https://kjandmort-mobile.vercel.app/api/${path}`),
  { params: { path: path.split('/') } }
)

test('writes without a passcode get 401 and never reach the database', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await write(method, { body: VISIT })
    assert.equal(response.status, 401, method)
  }
  assert.equal(requests.length, 0)
})

test('writes with a wrong passcode get 401', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await write(method, { body: VISIT, passcode: 'wrong' })
    assert.equal(response.status, 401, method)
    assert.deepEqual(await response.json(), { error: 'Invalid passphrase', code: 'INVALID_PASSCODE' })
  }
  // The failed attempt is logged by verify_passcode, and no write is tried
  assert.deepEqual(requests.map(rpcName), ['verify_passcode', 'verify_passcode', 'verify_passcode'])
})

const FULL_BODY = {
  ...VISIT,
  passcode: 'ignored when the header is set',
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

test('valid writes verify first, then call kjmort RPCs with the exact named parameters', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await write(method, { body: FULL_BODY, passcode: GOOD })
    assert.equal(response.status, 200, method)
    assert.equal((await response.json()).success, true)
  }

  // Only RPC paths: a direct insert, update or delete would hit /rest/v1/restaurants
  assert.deepEqual(requests.map(request => request.url.pathname), [
    '/rest/v1/rpc/verify_passcode', '/rest/v1/rpc/add_visit',
    '/rest/v1/rpc/verify_passcode', '/rest/v1/rpc/update_visit',
    '/rest/v1/rpc/verify_passcode', '/rest/v1/rpc/delete_visit'
  ])
  for (const request of requests) {
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('content-profile'), 'kjmort')
  }
  assert.deepEqual(requests[0].body, { p_passcode: GOOD })
  assert.deepEqual(requests[1].body, { p_passcode: GOOD, ...FULL_ARGS })
  assert.deepEqual(requests[3].body, { p_passcode: GOOD, p_id: 'v1', ...FULL_ARGS, p_update_items: true })
  assert.deepEqual(requests[5].body, { p_passcode: GOOD, p_id: 'v1' })
})

test('POST /api/restaurants adds a visit like POST /api/visit', async () => {
  const post = passcode => restaurants.POST(new Request('https://kjandmort-mobile.vercel.app/api/restaurants', {
    method: 'POST',
    headers: { 'x-edit-passcode': passcode, 'x-forwarded-for': '10.2.0.1' },
    body: JSON.stringify(FULL_BODY)
  }))
  const response = await post(GOOD)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { success: true, data: [{ id: 'v1', restaurant_name: 'Masala Bae' }] })
  assert.deepEqual(requests.map(rpcName), ['verify_passcode', 'add_visit'])
  assert.deepEqual(requests[1].body, { p_passcode: GOOD, ...FULL_ARGS })
  assert.equal((await post('wrong')).status, 401)
})

test('GET /api/restaurants lists all visits, or one country with country_id', async () => {
  respond = () => Response.json([{ id: 'v1' }])
  for (const [query, filter] of [['', null], ['?country_id=c-in', 'eq.c-in']]) {
    const response = await restaurants.GET(
      new Request(`https://kjandmort-mobile.vercel.app/api/restaurants${query}`))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), [{ id: 'v1' }])
    const request = requests.at(-1)
    assert.equal(request.method, 'GET')
    assert.equal(request.headers.get('accept-profile'), 'kjmort')
    assert.equal(request.url.searchParams.get('country_id'), filter)
  }
})

test('the passcode can come from the body', async () => {
  const response = await write('POST', { body: { ...VISIT, passcode: GOOD } })
  assert.equal(response.status, 200)
  assert.deepEqual(requests.map(request => request.body.p_passcode), [GOOD, GOOD])
})

test('a new visit without a date is dated today', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-23T12:00:00Z') })
  await write('POST', { body: VISIT, passcode: GOOD })
  assert.deepEqual(requests[1].body, { p_passcode: GOOD, ...EMPTY_ARGS, p_visit_date: '2026-12-23' })
})

test('an update flags items only when they were sent, and never invents a date', async () => {
  await write('PUT', { body: VISIT, passcode: GOOD })
  assert.deepEqual(requests[1].body, { p_passcode: GOOD, p_id: 'v1', ...EMPTY_ARGS, p_update_items: false })

  await write('PUT', { body: { ...VISIT, items: null }, passcode: GOOD })
  assert.equal(requests[3].body.p_items, null)
  assert.equal(requests[3].body.p_update_items, true, 'null clears the stored items')
})

test('rating is sent as an integer or null', async () => {
  for (const [rating, expected] of [[4, 4], ['4', 4], [0, null], ['', null], [null, null]]) {
    await write('POST', { body: { ...VISIT, rating }, passcode: GOOD })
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
    assert.equal((await write('POST', { body, passcode: GOOD })).status, 400, JSON.stringify(body))
  }
  assert.ok(requests.every(request => rpcName(request) === 'verify_passcode'))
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
      const response = await write(method, { body: { ...VISIT, ...patch }, passcode: GOOD })
      assert.equal(response.status, 400, `${method} ${JSON.stringify(patch)}`)
      assert.deepEqual(await response.json(), { error, code: 'INVALID_DATA' })
    }
  }
  assert.ok(requests.every(request => rpcName(request) === 'verify_passcode'))
})

test('the restaurant name is trimmed before saving', async () => {
  await write('POST', { body: { ...VISIT, restaurant_name: '  Masala Bae ' }, passcode: GOOD })
  assert.equal(requests[1].body.p_restaurant_name, 'Masala Bae')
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

test('a database throttle (SQLSTATE 54000) becomes 429 and stops the write', async () => {
  respond = () => pgError('passcode_throttled', '54000')
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await write(method, { body: VISIT, passcode: GOOD })
    assert.equal(response.status, 429, method)
    assert.deepEqual(await response.json(), {
      error: 'Too many failed attempts. Try again in 15 minutes.', code: 'PASSCODE_THROTTLED'
    })
  }
  assert.ok(requests.every(request => rpcName(request) === 'verify_passcode'))
})

test('RPC errors map by SQLSTATE or by message', () => {
  const cases = [
    [{ code: '54000', message: '' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: 'P0001', message: 'passcode_throttled' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: 'P0001', message: 'Too many attempts' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: 'P0001', message: 'passcode_locked' }, 429, 'PASSCODE_THROTTLED'],
    [{ code: '28P01', message: '' }, 401, 'INVALID_PASSCODE'],
    [{ code: '28000', message: '' }, 401, 'INVALID_PASSCODE'],
    [{ code: 'P0001', message: 'invalid_passcode' }, 401, 'INVALID_PASSCODE'],
    [{ code: 'P0002', message: '' }, 404, 'NOT_FOUND'],
    [{ code: 'P0001', message: 'visit_not_found' }, 404, 'NOT_FOUND'],
    [{ code: '40P01', message: 'deadlock detected', details: 'blocked by process 7' }, 500, 'RPC_FAILED']
  ]
  for (const [error, status, code] of cases) {
    const mapped = mapRpcError(error)
    assert.deepEqual([mapped.status, mapped.code], [status, code], JSON.stringify(error))
  }
})

test('ten wrong passcodes lock an IP for 15 minutes', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const ip = '198.51.100.7'
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await write('DELETE', { passcode: 'wrong', ip })).status, 401)
  }

  const sent = requests.length
  assert.equal((await write('DELETE', { passcode: GOOD, ip })).status, 429)
  assert.equal(requests.length, sent, 'locked requests stay away from the database')
  assert.equal((await write('DELETE', { passcode: GOOD })).status, 200, 'other IPs still work')

  t.mock.timers.tick(15 * 60 * 1000)
  assert.equal((await write('DELETE', { passcode: GOOD, ip })).status, 200)
})

test('a correct passcode resets the failure count', async () => {
  const ip = '198.51.100.8'
  const failNineTimes = async () => {
    for (let i = 0; i < 9; i += 1) await write('DELETE', { passcode: 'wrong', ip })
  }
  await failNineTimes()
  assert.equal((await write('DELETE', { passcode: GOOD, ip })).status, 200)
  await failNineTimes()
  assert.equal((await write('DELETE', { passcode: GOOD, ip })).status, 200)
})

test('writes to a missing visit get 404, and other database errors stay private', async () => {
  respond = respondToWrite(() => pgError('visit_not_found', 'P0002'))
  assert.equal((await write('PUT', { body: VISIT, passcode: GOOD })).status, 404)
  respond = respondToWrite(() => Response.json(false))
  assert.equal((await write('DELETE', { passcode: GOOD })).status, 404)
  respond = respondToWrite(() => Response.json({ id: null, restaurant_name: null }))
  assert.equal((await write('PUT', { body: VISIT, passcode: GOOD })).status, 404)

  respond = respondToWrite(() => pgError('relation "secret_table" is broken', 'XX000'))
  const response = await write('POST', { body: VISIT, passcode: GOOD })
  assert.equal(response.status, 500)
  assert.ok(!(await response.text()).includes('secret_table'))
})

test('verifyPasscode returns the RPC boolean', async () => {
  assert.equal(await verifyPasscode(GOOD), true)
  assert.equal(requests[0].headers.get('content-profile'), 'kjmort')
  respond = () => Response.json(false)
  assert.equal(await verifyPasscode('wrong'), false)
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
      new Request(`https://kjandmort-mobile.vercel.app/api/${path}`),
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
