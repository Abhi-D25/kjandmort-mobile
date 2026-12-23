import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findDuplicateRestaurant, haversineMeters } from '../lib/places.js'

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
  const noLocation = { latitude: null, longitude: null }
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
