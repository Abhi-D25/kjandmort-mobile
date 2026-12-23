import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { POST as autocomplete } from '../app/api/places/autocomplete/route.js'
import { GET as details } from '../app/api/places/details/route.js'
import { GET as search } from '../app/api/places/search/route.js'
import { deriveCuisineCountry, formatShortLocation } from '../lib/places.js'
import { getAllowedOrigin, applyCors } from '../lib/cors.js'

const API_KEY = 'test-secret-maps-key'
const ORIGIN = 'https://kjandmort-mobile.vercel.app'
const SESSION = '2f1c1d9e-5a0b-4c3d-8e7f-0123456789ab'
const BASE = `${ORIGIN}/api/places`

const MASALA_BAE = {
  id: 'ChIJmasala',
  displayName: { text: 'Masala Bae' },
  formattedAddress: '123 Main St, Tustin, CA 92780, USA',
  addressComponents: [
    { longText: 'Tustin', shortText: 'Tustin', types: ['locality', 'political'] },
    { longText: 'California', shortText: 'CA', types: ['administrative_area_level_1'] },
    { longText: 'United States', shortText: 'US', types: ['country', 'political'] }
  ],
  location: { latitude: 33.74, longitude: -117.82 },
  primaryType: 'indian_restaurant',
  primaryTypeDisplayName: { text: 'Indian restaurant' },
  types: ['indian_restaurant', 'restaurant', 'food'],
  googleMapsUri: 'https://maps.google.com/?cid=1'
}

const realFetch = globalThis.fetch
const realConsoleError = console.error
const realEnv = { ...process.env }
let calls
let logs
let nextIp = 0

function mockGoogle(body, status = 200) {
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init })
    return Response.json(body, { status })
  }
}

// Every request gets its own IP unless a test pins one.
function headers(extra = {}) {
  nextIp += 1
  return { origin: ORIGIN, 'x-forwarded-for': `10.0.0.${nextIp}`, ...extra }
}

const autocompleteRequest = (body, extra) => new Request(`${BASE}/autocomplete`, {
  method: 'POST', headers: headers(extra), body: JSON.stringify(body)
})
const detailsRequest = (query, extra) => new Request(`${BASE}/details?${query}`, { headers: headers(extra) })

beforeEach(() => {
  calls = []
  logs = []
  process.env.GOOGLE_MAPS_API_KEY = API_KEY
  delete process.env.CORS_ORIGINS
  console.error = (...args) => logs.push(args.join(' '))
  mockGoogle({})
})

afterEach(() => {
  globalThis.fetch = realFetch
  console.error = realConsoleError
  process.env = { ...realEnv }
})

test('autocomplete forwards the session token and location bias, and shapes suggestions', async () => {
  mockGoogle({
    suggestions: [{
      placePrediction: {
        placeId: 'ChIJmasala',
        structuredFormat: { mainText: { text: 'Masala Bae' }, secondaryText: { text: 'Tustin, CA, USA' } },
        types: ['indian_restaurant', 'restaurant']
      }
    }, { queryPrediction: { text: { text: 'masala' } } }]
  })
  const center = { latitude: 33.7, longitude: -117.8 }
  const response = await autocomplete(autocompleteRequest({
    input: 'masala', sessionToken: SESSION, locationBias: { center, radius: 5000 }
  }))

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    suggestions: [{
      placeId: 'ChIJmasala',
      mainText: 'Masala Bae',
      secondaryText: 'Tustin, CA, USA',
      types: ['indian_restaurant', 'restaurant'],
      cuisineLabel: 'Indian',
      cuisineCountry: 'India'
    }]
  })

  assert.equal(calls[0].url, 'https://places.googleapis.com/v1/places:autocomplete')
  assert.equal(calls[0].init.headers['X-Goog-Api-Key'], API_KEY)
  const sent = JSON.parse(calls[0].init.body)
  assert.equal(sent.sessionToken, SESSION)
  assert.deepEqual(sent.includedPrimaryTypes, ['restaurant', 'food'])
  assert.deepEqual(sent.locationBias, { circle: { center, radius: 5000 } })
})

test('details forwards the session token and uses the minimal field mask', async () => {
  mockGoogle(MASALA_BAE)
  const response = await details(detailsRequest(`placeId=ChIJmasala&sessionToken=${SESSION}`))

  assert.equal(calls[0].url, `https://places.googleapis.com/v1/places/ChIJmasala?sessionToken=${SESSION}`)
  assert.equal(
    calls[0].init.headers['X-Goog-FieldMask'],
    'id,displayName,formattedAddress,addressComponents,location,primaryType,primaryTypeDisplayName,types,googleMapsUri'
  )
  assert.deepEqual(await response.json(), {
    place_id: 'ChIJmasala',
    name: 'Masala Bae',
    address: '123 Main St, Tustin, CA 92780, USA',
    short_location: 'Tustin, CA',
    cuisine_country: 'India',
    cuisine_label: 'Indian',
    primary_type: 'indian_restaurant',
    types: ['indian_restaurant', 'restaurant', 'food'],
    latitude: 33.74,
    longitude: -117.82,
    google_maps_uri: 'https://maps.google.com/?cid=1'
  })
})

test('details rejects a placeId that could change the upstream path', async () => {
  const response = await details(detailsRequest('placeId=..'))
  assert.equal(response.status, 400)
  assert.equal(calls.length, 0)
})

test('the API key never appears in responses or logs, even if Google echoes it', async () => {
  const run = {
    autocomplete: () => autocomplete(autocompleteRequest({ input: 'pho' })),
    details: () => details(detailsRequest('placeId=abc')),
    search: () => search(new Request(`${BASE}/search?query=pho`, { headers: headers() }))
  }
  const failures = {
    upstream: () => mockGoogle({ error: { status: 'PERMISSION_DENIED', message: `Bad key ${API_KEY}` } }, 403),
    network: () => { globalThis.fetch = async () => { throw new Error(`connect failed ${API_KEY}`) } }
  }

  for (const [kind, fail] of Object.entries(failures)) {
    for (const [name, call] of Object.entries(run)) {
      fail()
      const response = await call()
      const text = await response.text()
      assert.equal(response.status, 502, `${name} ${kind}`)
      assert.ok(!text.includes(API_KEY), `${name} ${kind} body`)
      assert.ok(![...response.headers].flat().join().includes(API_KEY), `${name} ${kind} headers`)
      const body = JSON.parse(text)
      assert.ok(body.error)
      assert.equal(body.upstreamStatus, kind === 'upstream' ? 403 : null)
      if (name === 'autocomplete') assert.equal(body.fallbackAvailable, true)
    }
  }
  assert.ok(logs.length > 0)
  assert.ok(!logs.join().includes(API_KEY), 'logs')
})

test('more than 30 requests a minute from one IP gets 429', async () => {
  const ip = { 'x-forwarded-for': '203.0.113.9, 10.1.1.1' }
  const routes = [
    () => autocomplete(autocompleteRequest({ input: 'pho' }, ip)),
    () => details(detailsRequest('placeId=abc', ip))
  ]
  for (const call of routes) {
    calls = []
    for (let i = 0; i < 30; i += 1) assert.equal((await call()).status, 200)
    const limited = await call()
    assert.equal(limited.status, 429)
    assert.ok(Number(limited.headers.get('retry-after')) > 0)
    assert.equal(calls.length, 30)
  }
  // Another IP is unaffected
  assert.equal((await autocomplete(autocompleteRequest({ input: 'pho' }))).status, 200)
})

test('requests from other origins get 403 before reaching Google', async () => {
  const badOrigin = { origin: 'https://evil.example' }
  const responses = [
    await autocomplete(autocompleteRequest({ input: 'pho' }, badOrigin)),
    await details(detailsRequest('placeId=abc', badOrigin)),
    await search(new Request(`${BASE}/search?query=pho`, { headers: headers(badOrigin) })),
    // No Origin or Referer at all
    await details(new Request(`${BASE}/details?placeId=abc`))
  ]
  for (const response of responses) {
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('access-control-allow-origin'), null)
  }
  assert.equal(calls.length, 0)
})

test('a same-origin Referer or a passcode header passes the gate', async () => {
  const get = extra => details(new Request(`${BASE}/details?placeId=abc`, { headers: extra }))
  assert.equal((await get({ referer: `${ORIGIN}/`, 'x-real-ip': '10.9.0.1' })).status, 200)
  assert.equal((await get({ 'x-edit-passcode': 'x', 'x-real-ip': '10.9.0.2' })).status, 200)
})

test('CORS allows only listed origins and never a wildcard', () => {
  const allowed = origin => getAllowedOrigin(new Request(ORIGIN, { headers: { origin } }))

  process.env.CORS_ORIGINS = '*, https://custom.example/'
  assert.equal(allowed(ORIGIN), ORIGIN)
  assert.ok(allowed('https://kjandmort-mobile-git-feat-abc.vercel.app'))
  assert.ok(allowed('https://custom.example'))
  assert.equal(allowed('https://evil.example'), null)
  assert.equal(allowed('https://kjandmort-mobile-x.vercel.app.evil.example'), null)
  assert.equal(allowed('null'), null)

  process.env.NODE_ENV = 'development'
  assert.ok(allowed('http://localhost:3000'))
  assert.ok(allowed('http://127.0.0.1:4000'))
  process.env.NODE_ENV = 'production'
  assert.equal(allowed('http://localhost:3000'), null)

  const request = new Request(ORIGIN, { headers: { origin: 'https://evil.example' } })
  const response = applyCors(new Response(), request)
  assert.equal(response.headers.get('access-control-allow-origin'), null)
  assert.equal(response.headers.get('vary'), 'Origin')
})

test('cuisine country follows type, then type label, then name, else null', () => {
  const country = place => deriveCuisineCountry(place).countryName

  // 1. Types, with primaryType first
  const byType = {
    thai_restaurant: 'Thailand', ramen_restaurant: 'Japan', dim_sum_restaurant: 'China',
    taco_restaurant: 'Mexico', pizza_restaurant: 'Italy', korean_restaurant: 'South Korea',
    tapas_restaurant: 'Spain', hamburger_restaurant: 'United States', british_restaurant: 'United Kingdom'
  }
  for (const [primaryType, expected] of Object.entries(byType)) {
    assert.equal(country({ primaryType, displayName: 'Orange Curry' }), expected, primaryType)
  }
  assert.equal(country({ primaryType: 'restaurant', types: ['restaurant', 'greek_restaurant'] }), 'Greece')

  // 2. Type label
  assert.equal(country({ primaryTypeDisplayName: { text: 'Peruvian restaurant' }, displayName: 'Taco' }), 'Peru')

  // 3. Name keywords, as whole words
  assert.equal(country({ displayName: 'Orange Curry' }), 'India')
  assert.equal(country({ displayName: { text: 'Ph\u1edf 79' } }), 'Vietnam')
  assert.equal(country({ displayName: 'Taco Stand' }), 'Mexico')
  assert.equal(country({ displayName: 'Thai Curry House' }), 'Thailand')
  assert.equal(country({ displayName: 'Phoenix Grill' }), null)

  // 4. Unknown or ambiguous
  assert.deepEqual(deriveCuisineCountry({ primaryType: 'restaurant', displayName: 'The Corner' }),
    { countryName: null, cuisineLabel: null })
  assert.equal(country({
    primaryType: 'latin_american_restaurant',
    primaryTypeDisplayName: { text: 'Latin American restaurant' }
  }), null)
})

test('cuisine country never comes from the address', async () => {
  // Nothing identifies the cuisine, so the US address must not fill it in
  const { primaryType, primaryTypeDisplayName, ...rest } = MASALA_BAE
  const unknown = { ...rest, displayName: { text: 'The Corner' }, types: ['restaurant'] }

  mockGoogle(unknown)
  const body = await (await details(detailsRequest('placeId=abc'))).json()
  assert.equal(body.cuisine_country, null)
  assert.equal(body.short_location, 'Tustin, CA')

  mockGoogle({ places: [MASALA_BAE, unknown] })
  const results = await (await search(new Request(`${BASE}/search?query=x`, { headers: headers() }))).json()
  assert.deepEqual(results.map(r => r.country), ['India', null])
})

test('formatShortLocation prefers neighborhood and city, then the full address', () => {
  assert.equal(formatShortLocation([
    { longText: 'East Village', types: ['neighborhood'] },
    { longText: 'New York', types: ['locality'] }
  ], 'x'), 'East Village, New York')
  assert.equal(formatShortLocation([], '1 Road, Town'), '1 Road, Town')
  assert.equal(formatShortLocation(undefined, undefined), '')
})
