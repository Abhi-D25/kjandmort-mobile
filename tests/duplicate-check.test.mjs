import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findDuplicateRestaurant, haversineMeters, preferStoredName } from '../lib/places.js'

const LAT = 33.7455
const LNG = -117.8677
// One degree of latitude is about 111,195 m
const metersNorth = meters => LAT + meters / 111195

const visit = overrides => ({
  id: 'v1',
  restaurant_name: 'Masala Bae',
  place_id: null,
  latitude: LAT,
  longitude: LNG,
  visit_date: '2026-01-10',
  ...overrides
})
const candidate = overrides => ({
  place_id: 'P1', restaurant_name: 'Masala Bae', latitude: LAT, longitude: LNG, ...overrides
})

test('haversineMeters measures distance', () => {
  assert.equal(haversineMeters(LAT, LNG, LAT, LNG), 0)
  assert.ok(Math.abs(haversineMeters(LAT, LNG, metersNorth(100), LNG) - 100) < 0.5)
})

test('matches on place_id even when name and location differ', () => {
  const existing = visit({ place_id: 'P1', restaurant_name: 'Old Name', latitude: null, longitude: null })
  const result = findDuplicateRestaurant([existing], candidate())
  assert.equal(result.matchType, 'place_id')
  assert.equal(result.restaurant, existing)
})

test('empty place_ids do not match each other', () => {
  const existing = visit({ place_id: '', restaurant_name: 'Other' })
  assert.equal(findDuplicateRestaurant([existing], candidate({ place_id: '' })), null)
})

test('matches the same name within 50m, ignoring case and punctuation', () => {
  const existing = visit({ restaurant_name: 'MASALA  BAE!', latitude: metersNorth(45) })
  assert.equal(findDuplicateRestaurant([existing], candidate()).matchType, 'name_distance')
})

test('does not match the same name beyond 50m', () => {
  assert.equal(findDuplicateRestaurant([visit({ latitude: metersNorth(55) })], candidate()), null)
})

test('does not match a different name within 50m', () => {
  assert.equal(findDuplicateRestaurant([visit({ restaurant_name: 'Orange Curry' })], candidate()), null)
})

test('a missing location is not treated as 0,0', () => {
  // Different cities, so only the coordinates could make these match
  const noLocation = { latitude: null, longitude: null, location: 'Irvine', short_location: 'Tustin, CA' }
  assert.equal(findDuplicateRestaurant([visit(noLocation)], candidate(noLocation)), null)
  assert.equal(findDuplicateRestaurant([visit(noLocation)], candidate({ latitude: 0, longitude: 0 })), null)
})

test('different non-Latin names are not equal', () => {
  const existing = visit({ restaurant_name: '\u5bff\u53f8' })
  assert.equal(findDuplicateRestaurant([existing], candidate({ restaurant_name: '\u62c9\u9eba' })), null)
})

test('reports the latest visit date and count across all matching visits', () => {
  const visits = [
    visit({ id: 'old', place_id: 'P1', visit_date: '2025-03-01' }),
    visit({ id: 'newest', place_id: 'P1', visit_date: '2026-11-20' }),
    visit({ id: 'undated', place_id: 'P1', visit_date: null }),
    visit({ id: 'before-place-ids', visit_date: '2024-01-01' }),
    visit({ id: 'other', place_id: 'P2', restaurant_name: 'Other', visit_date: '2026-12-01' })
  ]
  const result = findDuplicateRestaurant(visits, candidate())
  assert.equal(result.lastVisitDate, '2026-11-20')
  assert.equal(result.restaurant.id, 'newest')
  assert.equal(result.visitCount, 4)
})

test('no visits means no duplicate', () => {
  assert.equal(findDuplicateRestaurant([], candidate()), null)
  assert.equal(findDuplicateRestaurant(undefined, candidate()), null)
})

// Visits saved without a place_id or coordinates

const legacy = (restaurant_name, location, overrides) =>
  visit({ restaurant_name, location, latitude: null, longitude: null, ...overrides })
const picked = (restaurant_name, short_location, address) =>
  candidate({ restaurant_name, short_location, address })
const matchType = (row, place) => findDuplicateRestaurant([row], place)?.matchType ?? null

test('MASALA BAE in Tustin matches the saved Masala Bae', () => {
  const place = picked('MASALA BAE', 'Tustin, CA', '13812 Red Hill Ave, Tustin, CA 92780, USA')
  const existing = legacy('Masala Bae', 'Tustin, CA')
  const result = findDuplicateRestaurant([existing], place)
  assert.equal(result.matchType, 'name_city')
  assert.equal(result.restaurant, existing)
  assert.equal(matchType(legacy('Masala Bae', 'Tustin'), place), 'name_city')
  assert.equal(matchType(legacy('Masala Bae', '13812 Red Hill Ave, Tustin, CA 92780, United States'), place), 'name_city')
})

test('the same name in a different city does not match', () => {
  assert.equal(matchType(legacy('Masala Bae', 'Tustin, CA'), picked('Masala Bae', 'Irvine, CA')), null)
  assert.equal(matchType(legacy('Masala Bae', 'Portland, ME'), picked('Masala Bae', 'Portland, OR')), null)
  assert.equal(matchType(legacy('Masala Bae', 'Toronto, Canada'), picked('Masala Bae', 'Ottawa, Canada')), null)
})

test('one name may contain the other, either way', () => {
  assert.equal(matchType(legacy('Otoro', 'Irvine'), picked('Otoro Sushi', 'Irvine, CA')), 'name_city')
  assert.equal(matchType(legacy('Kashiwa Ramen House', 'Costa Mesa'), picked('Kashiwa', 'Costa Mesa, CA')), 'name_city')
  assert.equal(matchType(legacy('Orange Curry', 'Tustin'), picked('Masala Bae', 'Tustin, CA')), null)
})

test('names under 4 characters only match when equal', () => {
  assert.equal(matchType(legacy('Pho', 'Tustin'), picked('Pho 79', 'Tustin, CA')), null)
  assert.equal(matchType(legacy('Bun Bo Hue', 'Tustin'), picked('Bun', 'Tustin, CA')), null)
  assert.equal(matchType(legacy('Pho', 'Tustin'), picked('PHO', 'Tustin, CA')), 'name_city')
})

test('punctuation, case, accents and ampersands do not matter', () => {
  assert.equal(matchType(legacy('Caf\u00e9  Smith & Co.', 'TUSTIN, ca'), picked("CAFE Smith and Co", 'Tustin, CA')), 'name_city')
  assert.equal(matchType(legacy('Lynda\u2019s Kitchen', 'Tustin'), picked("LYNDA'S KITCHEN", 'Tustin, CA')), 'name_city')
})

test('legacy city spellings match', () => {
  assert.equal(matchType(legacy('Charminar', 'clairemont, sd'), picked('Charminar', 'San Diego, CA')), 'name_city')
  assert.equal(matchType(legacy('Gihon Ethiopian Kitchen', 'Mira Mesa, sd'), picked('Gihon Ethiopian Kitchen', 'San Diego, CA')), 'name_city')
  assert.equal(matchType(legacy('Pomegranate ', 'el cajon blvd, san diego'), picked('Pomegranate', 'San Diego, CA')), 'name_city')
  assert.equal(matchType(legacy('Banh Khot Lady', 'westminister, CA'), picked('Banh Khot Lady', 'Westminster, CA')), 'name_city')
})

test('without a known saved city only equal names match', () => {
  for (const location of ['OC ', '', null]) {
    assert.equal(matchType(legacy('Masala Bae', location), picked('MASALA BAE', 'Tustin, CA')), 'name_city')
    assert.equal(matchType(legacy('Masala Bae', location), picked('Masala Bae Grill', 'Tustin, CA')), null)
  }
})

test('the city fallback never overrides saved coordinates', () => {
  const farAway = visit({ location: 'Tustin, CA', latitude: metersNorth(500) })
  assert.equal(matchType(farAway, picked('Masala Bae', 'Tustin, CA')), null)
})

// The name shown and saved for a picked place

const storedAs = restaurant_name => ({ restaurant: visit({ restaurant_name }) })

test('an all caps Places name gives way to the stored name', () => {
  assert.equal(preferStoredName('MASALA BAE', storedAs('Masala Bae')), 'Masala Bae')
  assert.equal(preferStoredName('CAF\u00c9 85\u00b0C', storedAs('Caf\u00e9 85\u00b0C ')), 'Caf\u00e9 85\u00b0C')
  const duplicate = findDuplicateRestaurant([visit()], candidate({ restaurant_name: 'MASALA BAE' }))
  assert.equal(preferStoredName('MASALA BAE', duplicate), 'Masala Bae')
})

test('an all caps Places name stays without a stored name', () => {
  assert.equal(preferStoredName('MASALA BAE', null), 'MASALA BAE')
  for (const name of ['', ' ', null, undefined]) assert.equal(preferStoredName('MASALA BAE', storedAs(name)), 'MASALA BAE')
})

test('any other Places name stays as it is', () => {
  for (const name of ['Masala Bae', 'masala bae', 'MASALA Bae', '1886', '\u5bff\u53f8']) {
    assert.equal(preferStoredName(name, storedAs('Old Name')), name)
  }
  assert.equal(preferStoredName('', storedAs('Old Name')), '')
  assert.equal(preferStoredName(undefined, storedAs('Old Name')), '')
})
