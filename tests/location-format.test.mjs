import { test } from 'node:test'
import assert from 'node:assert/strict'
import { displayLocation, formatShortLocation } from '../lib/places.js'

const component = (type, longText, shortText = longText) => ({ longText, shortText, types: [type, 'political'] })
const US = component('country', 'United States', 'US')
const CALIFORNIA = component('administrative_area_level_1', 'California', 'CA')

test('Orange Curry is in Orange, CA, not in its neighborhood', () => {
  assert.equal(formatShortLocation([
    { longText: '4033', shortText: '4033', types: ['street_number'] },
    { longText: 'West Chapman Avenue', shortText: 'W Chapman Ave', types: ['route'] },
    component('neighborhood', 'Anaheim Resort'),
    component('locality', 'Orange'),
    component('administrative_area_level_2', 'Orange County'),
    CALIFORNIA,
    US,
    { longText: '92868', shortText: '92868', types: ['postal_code'] }
  ], '4033 W Chapman Ave, Orange, CA 92868, USA'), 'Orange, CA')
})

test('places outside the US use the country name', () => {
  const ontario = component('administrative_area_level_1', 'Ontario', 'ON')
  const singapore = component('country', 'Singapore', 'SG')
  assert.equal(formatShortLocation(
    [component('locality', 'Toronto'), ontario, component('country', 'Canada', 'CA')]), 'Toronto, Canada')
  assert.equal(formatShortLocation(
    [component('postal_town', 'London'), component('country', 'United Kingdom', 'GB')]), 'London, United Kingdom')
  assert.equal(formatShortLocation([component('locality', 'Singapore'), singapore]), 'Singapore')
})

test('the city falls back by type, then to region, country and full address', () => {
  const brooklyn = component('sublocality_level_1', 'Brooklyn')
  const kings = component('administrative_area_level_2', 'Kings County')
  const newYork = component('administrative_area_level_1', 'New York', 'NY')
  assert.equal(formatShortLocation([kings, brooklyn, newYork, US]), 'Brooklyn, NY')
  assert.equal(formatShortLocation([kings, newYork, US]), 'Kings County, NY')
  assert.equal(formatShortLocation([component('neighborhood', 'Nowhere'), CALIFORNIA, US]), 'California')
  assert.equal(formatShortLocation([US]), 'United States')
  assert.equal(formatShortLocation([], '1 Road, Town'), '1 Road, Town')
  assert.equal(formatShortLocation(undefined, undefined), '')
})

const assertDisplays = cases => {
  for (const [location, expected] of Object.entries(cases)) {
    assert.equal(displayLocation({ location }), expected, location)
  }
}

test('legacy US addresses display as City, ST', () => {
  assertDisplays({
    '413 S Brookhurst St, Anaheim, CA 92804, United States': 'Anaheim, CA',
    '1800 Mason St, San Francisco, CA 94133, USA': 'San Francisco, CA',
    '4313 La Jolla Village Dr Suite 2265, San Diego, CA 92122, United States': 'San Diego, CA',
    '9732 Garden Grove Blvd # 2, Garden Grove, CA 92844, United States': 'Garden Grove, CA',
    '5 Main St, Tustin, CA 92780-1234': 'Tustin, CA',
    '5 Main St, Tustin, CA': 'Tustin, CA',
    '5 Main St, Tustin CA 92780': 'Tustin, CA',
    'Tustin, CA 92780': 'Tustin, CA',
    'Austin, TX, USA': 'Austin, TX',
    'Austin, United States': 'Austin'
  })
})

test('full addresses abroad display as City, Country', () => {
  assertDisplays({
    '290 Bremner Blvd, Toronto, ON M5V 3L9, Canada': 'Toronto, Canada',
    'Toronto, ON, Canada': 'Toronto, Canada',
    '10 Downing St, London SW1A 2AA, UK': 'London, UK',
    '5 Rue Daunou, 75002 Paris, France': 'Paris, France',
    'Via Roma 1, 00184 Roma RM, Italy': 'Roma, Italy',
    '1 George St, Sydney NSW 2000, Australia': 'Sydney, Australia',
    '1-1 Dogenzaka, Shibuya, Tokyo 150-0043, Japan': 'Tokyo, Japan',
    'C. Madero 1, Centro, 06000 Ciudad de M\u00e9xico, CDMX, Mexico': 'Ciudad de M\u00e9xico, Mexico',
    '12 MG Road, Bengaluru, Karnataka 560001, India': 'Bengaluru, India',
    'Bandra, Mumbai, India': 'Mumbai, India',
    '1 Raffles Pl, #01-02, Singapore 048616': 'Singapore'
  })
})

test('short and hand-typed locations display as typed, trimmed', () => {
  for (const location of ['Tustin, CA', 'San Diego', 'westminister, CA', 'Mira Mesa, sd', 'el cajon blvd, san diego', 'United States']) {
    assert.equal(displayLocation({ location }), location)
  }
  assertDisplays({ 'OC ': 'OC', '': '' })
  assert.equal(displayLocation({ location: null }), '')
})
