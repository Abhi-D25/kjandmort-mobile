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
const { verifyPasscode } = await import('../lib/kjmort-rpc.js')

after(() => {
  globalThis.fetch = realFetch
  console.error = realConsoleError
})

const pgError = (message, code = 'P0001') => Response.json({ message, code }, { status: 400 })

function fakeDatabase({ url, body }) {
  if (body.p_passcode !== GOOD) return pgError('invalid passcode')
  if (url.pathname.endsWith('/delete_visit')) return Response.json(true)
  if (url.pathname.endsWith('/verify_passcode')) return Response.json(true)
  return Response.json({ id: 'v1', ...body.p_payload })
}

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
})

test('valid writes go only through kjmort RPCs', async () => {
  const body = {
    ...VISIT,
    passcode: 'ignored when the header is set',
    kj_favorite: 'Butter chicken',
    place_id: 'P1',
    latitude: 33.74,
    longitude: -117.82,
    google_maps_uri: 'https://maps.google.com/?cid=1',
    visit_date: '2026-12-20',
    notes: 'Great',
    unknown_column: 'dropped'
  }
  const payload = {
    ...VISIT,
    king_julien_favorite: 'Butter chicken',
    place_id: 'P1',
    latitude: 33.74,
    longitude: -117.82,
    google_maps_uri: 'https://maps.google.com/?cid=1',
    visit_date: '2026-12-20',
    notes: 'Great'
  }

  for (const method of ['POST', 'PUT', 'DELETE']) {
    const response = await write(method, { body, passcode: GOOD })
    assert.equal(response.status, 200, method)
    assert.equal((await response.json()).success, true)
  }

  assert.deepEqual(requests.map(r => r.url.pathname), [
    '/rest/v1/rpc/add_visit', '/rest/v1/rpc/update_visit', '/rest/v1/rpc/delete_visit'
  ])
  for (const request of requests) {
    assert.equal(request.method, 'POST')
    assert.equal(request.headers.get('content-profile'), 'kjmort')
  }
  assert.deepEqual(requests[0].body, {
    p_passcode: GOOD,
    p_payload: { items_devoured: '', is_fusion: false, ...payload }
  })
  assert.deepEqual(requests[1].body, { p_passcode: GOOD, p_id: 'v1', p_payload: payload })
  assert.deepEqual(requests[2].body, { p_passcode: GOOD, p_id: 'v1' })
})

test('the passcode can come from the body and is kept out of the payload', async () => {
  const response = await write('POST', { body: { ...VISIT, passcode: GOOD } })
  assert.equal(response.status, 200)
  assert.equal(requests[0].body.p_passcode, GOOD)
  assert.ok(!('passcode' in requests[0].body.p_payload))
})

test('an update leaves out optional fields the client did not send', async () => {
  await write('PUT', { body: VISIT, passcode: GOOD })
  assert.deepEqual(requests[0].body.p_payload, VISIT)
})

test('invalid visit data gets 400', async () => {
  const bad = [
    { restaurant_name: 'No country' },
    { ...VISIT, latitude: 91 },
    { ...VISIT, visit_date: 'yesterday' },
    { ...VISIT, items: ['not an object'] },
    { ...VISIT, google_maps_uri: 'javascript:alert(1)' }
  ]
  for (const body of bad) {
    assert.equal((await write('POST', { body, passcode: GOOD })).status, 400, JSON.stringify(body))
  }
  assert.equal(requests.length, 0)
})

test('a database throttle error becomes 429, even with code P0001', async () => {
  respond = () => pgError('passcode throttled: too many failed attempts')
  const response = await write('POST', { body: VISIT, passcode: GOOD })
  assert.equal(response.status, 429)
  assert.deepEqual(await response.json(), {
    error: 'Too many failed attempts. Try again in 15 minutes.', code: 'PASSCODE_THROTTLED'
  })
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
  respond = () => Response.json(false)
  assert.equal((await write('DELETE', { passcode: GOOD })).status, 404)
  respond = () => Response.json({ id: null, restaurant_name: null })
  assert.equal((await write('PUT', { body: VISIT, passcode: GOOD })).status, 404)

  respond = () => pgError('relation "secret_table" is broken', 'XX000')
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
  const place = { place_id: 'P1', latitude: 1, longitude: 2, visit_date: '2026-12-01' }
  respond = () => Response.json([
    { id: 'v1', ...VISIT, ...place, countries: { name: 'India', country_code: 'IN' } }
  ])
  assert.deepEqual(await (await read('restaurants-index')).json(), [
    { id: 'v1', ...VISIT, ...place, country_name: 'India', country_code: 'IN' }
  ])
})
