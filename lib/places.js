// Google Places helpers. No secrets here, so this is safe to import from
// client components as well as API routes.
import {
  cuisineCountryFromType,
  cuisineCountryFromTypeLabel,
  cuisineCountryFromName
} from './cuisine-mapping.js'

// Groups autocomplete keystrokes and the final details call into one billed
// session. Create a new token after each details call.
export function createSessionToken() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  // randomUUID only exists in secure contexts, e.g. not on http://<lan-ip>.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const random = Math.floor(Math.random() * 16)
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16)
  })
}

export function isValidSessionToken(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(token)
}

// A visit counts for its CUISINE's country, never where the restaurant is:
// an Indian restaurant in Tustin, CA is India. This function takes no address
// so that it cannot be derived from one. Null means the user should pick.
export function deriveCuisineCountry({ primaryType, primaryTypeDisplayName, types, displayName } = {}) {
  for (const type of [primaryType, ...(types || [])]) {
    const match = cuisineCountryFromType(type)
    if (match) return { ...match }
  }

  // Google returns display names as { text, languageCode }
  const match =
    cuisineCountryFromTypeLabel(primaryTypeDisplayName?.text ?? primaryTypeDisplayName) ||
    cuisineCountryFromName(displayName?.text ?? displayName)
  return match ? { ...match } : { countryName: null, cuisineLabel: null }
}

// "Tustin, CA" or "East Village, New York". Only for the Location field.
export function formatShortLocation(addressComponents, formattedAddress) {
  const find = (...wanted) => {
    for (const type of wanted) {
      const component = addressComponents?.find(c => c.types?.includes(type))
      if (component) return component
    }
    return null
  }

  const neighborhood = find('neighborhood', 'sublocality_level_1', 'sublocality')?.longText
  const city = find('locality', 'postal_town', 'administrative_area_level_2')?.longText
  const region = find('administrative_area_level_1')

  if (neighborhood && city && neighborhood !== city) return `${neighborhood}, ${city}`
  const place = city || neighborhood
  if (!place) return (formattedAddress || '').trim()

  const regionName = region?.shortText || region?.longText
  return regionName && regionName !== place ? `${place}, ${regionName}` : place
}

export function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRadians = degrees => (degrees * Math.PI) / 180
  const dLat = toRadians(lat2 - lat1)
  const dLng = toRadians(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(a)))
}

const DUPLICATE_RADIUS_METERS = 50

// Keeps letters from every script, so non-Latin names stay comparable.
function normalizeRestaurantName(name) {
  return (name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'\u2019]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
}

function getCoordinates({ latitude, longitude }) {
  if (latitude == null || longitude == null || latitude === '' || longitude === '') return null
  const lat = Number(latitude)
  const lng = Number(longitude)
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null
}

// Each row in existingRestaurants is one visit. Returns null, or the most
// recent matching visit with totals across all visits to that restaurant.
export function findDuplicateRestaurant(existingRestaurants, candidate) {
  if (!candidate) return null
  const candidateName = normalizeRestaurantName(candidate.restaurant_name)
  const candidateCoords = getCoordinates(candidate)

  const samePlaceId = row => Boolean(candidate.place_id) && row.place_id === candidate.place_id
  const sameNameNearby = row => {
    if (!candidateName || !candidateCoords) return false
    if (normalizeRestaurantName(row.restaurant_name) !== candidateName) return false
    const coords = getCoordinates(row)
    return coords !== null &&
      haversineMeters(candidateCoords.lat, candidateCoords.lng, coords.lat, coords.lng) <= DUPLICATE_RADIUS_METERS
  }

  // Older visits may have no place_id, so totals include both kinds of match.
  const matches = (existingRestaurants || []).filter(row => samePlaceId(row) || sameNameNearby(row))
  if (matches.length === 0) return null

  const placeIdMatches = matches.filter(samePlaceId)
  const byNewest = (a, b) => (b.visit_date || '').localeCompare(a.visit_date || '')
  return {
    restaurant: (placeIdMatches.length > 0 ? placeIdMatches : matches).sort(byNewest)[0],
    lastVisitDate: matches.sort(byNewest)[0].visit_date || null,
    visitCount: matches.length,
    matchType: placeIdMatches.length > 0 ? 'place_id' : 'name_distance'
  }
}

// Server-side call to Places API (New). The key goes only into a request
// header, and Google's error text is logged by status, never returned.
export async function callPlacesApi(path, { apiKey, fieldMask, body }) {
  let upstreamStatus = null
  try {
    const response = await fetch(`https://places.googleapis.com/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      headers: {
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': fieldMask,
        ...(body && { 'Content-Type': 'application/json' })
      },
      ...(body && { body: JSON.stringify(body) })
    })
    upstreamStatus = response.status
    const data = await response.json()
    if (response.ok) return { data }
    console.error('Places API error:', upstreamStatus, data?.error?.status)
  } catch (error) {
    console.error('Places API request failed:', upstreamStatus, error.name)
  }
  return { failure: { error: placesErrorMessage(upstreamStatus), upstreamStatus } }
}

function placesErrorMessage(upstreamStatus) {
  if (upstreamStatus === 400) return 'Google Places rejected the request.'
  if (upstreamStatus === 401 || upstreamStatus === 403) return 'Google Places API access denied.'
  if (upstreamStatus === 404) return 'Place not found.'
  if (upstreamStatus === 429) return 'Google Places API quota exceeded. Please try again later.'
  return 'Google Places is unavailable right now.'
}
