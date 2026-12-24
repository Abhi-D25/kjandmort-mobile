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

// The short form kept in the Location field: "Orange, CA" in the US, "Toronto,
// Canada" elsewhere. Neighborhoods never appear in it. Without a city it falls
// back to the region, the country, then the full address.
export function formatShortLocation(addressComponents, formattedAddress) {
  const find = type => addressComponents?.find(component => component.types?.includes(type))

  const cityType = ['locality', 'postal_town', 'sublocality_level_1', 'administrative_area_level_2'].find(find)
  const city = cityType && find(cityType).longText
  const region = find('administrative_area_level_1')
  const country = find('country')
  if (!city) return region?.longText || country?.longText || (formattedAddress || '').trim()

  const isAbroad = country && country.shortText !== 'US'
  const area = isAbroad ? country.longText : region?.shortText || region?.longText
  return joinPlace(city, area)
}

// City states would otherwise read "Singapore, Singapore"
const joinPlace = (city, area) => (area && area !== city ? `${city}, ${area}` : city)

const US_STATES = new Set((
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM ' +
  'NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR'
).split(' '))
const US_SUFFIX = /(?:[,\s]+(?:United States(?: of America)?|U\.?S\.?A\.?)|,\s*U\.?S\.?)$/i
const US_ZIP = /\b([A-Z]{2})\s+\d{5}(?:-\d{4})?$/i

// The short form of a visit's location, for display. Older visits hold a full
// street address there. Anything already short is shown as it was typed.
export function displayLocation(visit) {
  const location = (visit?.location || '').trim()
  const address = location.replace(US_SUFFIX, '')
  const isUS = address !== location
  const parts = address.split(',').map(part => part.trim()).filter(Boolean)

  const zipState = address.match(US_ZIP)?.[1].toUpperCase()
  if (!isUS && parts.length < 3 && !US_STATES.has(zipState)) return location
  return shortenUSAddress(parts, isUS) || (!isUS && shortenForeignAddress(parts)) || location
}

function shortenUSAddress(parts, isUS) {
  const last = parts.at(-1) || ''
  const withoutZip = last.replace(/\s*\b\d{5}(?:-\d{4})?$/, '')
  // The state has its own part, or follows the city as in "Tustin CA 92780"
  const [, inlineCity, code] = withoutZip.match(/^(?:(.+)\s)?([A-Z]{2})$/i) || []
  const state = code?.toUpperCase()

  let city, area
  if (US_STATES.has(state)) [city, area] = [inlineCity || parts.at(-2), state]
  else if (isUS) [city, area] = parts.length > 1 ? [parts.at(-2), withoutZip] : [last]
  // A number means this is the street, so the city is unknown
  return city && !/\d/.test(city) ? joinPlace(city, area) : null
}

// Reads "street, city, region and postal code, country" from the right. Regions
// are only recognized when abbreviated ("ON", "Jal."), except in India, where
// a postal code always follows the spelled out state.
function shortenForeignAddress(parts) {
  const withoutPostcode = part => part.split(/\s+/).filter(word => !/\d/.test(word)).join(' ')
  const isRegion = part => /^(?:[A-Z]{2,4}|[A-Z][A-Za-z.]{0,5}\.)$/.test(part)

  const country = withoutPostcode(parts.at(-1))
  // The first part is the street, unless it has no number ("Toronto, ON, Canada")
  const places = parts.slice(/\d/.test(parts[0]) ? 1 : 0, -1).map(withoutPostcode).filter(part => part && !isRegion(part))
  if (country === 'India' && /\d/.test(parts.at(-2)) && places.length > 1) places.pop()
  // "Sydney NSW" and "Roma RM" carry the region behind the city
  const city = places.at(-1)?.replace(/\s+[A-Z]{2,3}$/, '')
  return city ? joinPlace(city, country) : country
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
const MIN_PARTIAL_NAME_LENGTH = 4

// Keeps letters from every script, so non-Latin names stay comparable.
function normalizeName(name) {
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

const CITY_ALIASES = { westminister: 'westminster' }
// Too broad to say which city a visit was in
const NOT_CITIES = new Set(['oc', 'orange county', 'california', 'united states', 'usa', 'us'])

// The possible cities in a saved or Places location, plus the US state if
// given. Hand-typed values can hold more than a city ("el cajon blvd, san
// diego"), so every part without a number counts as a possible city.
function parseCity(location) {
  const parts = displayLocation({ location }).split(',').map(part => part.trim()).filter(Boolean)
  let state = null
  const [, inlineCity, code] = parts.at(-1)?.match(/^(?:(.+)\s)?([A-Z]{2})$/i) || []
  if (US_STATES.has(code?.toUpperCase())) {
    parts.splice(-1, 1, inlineCity || '')
    state = code.toUpperCase()
  }
  // Older visits say "clairemont, sd" for San Diego, not South Dakota
  if (state === 'SD') {
    parts.push('San Diego')
    state = null
  }
  const cities = parts
    .filter(part => !/\d/.test(part))
    .map(normalizeName)
    .map(city => CITY_ALIASES[city] || city)
    .filter(city => city && !NOT_CITIES.has(city))
  return { cities, state }
}

// Compares by name and city, for visits saved without coordinates.
function createNameCityMatcher(candidate, candidateName) {
  // Places locations are well formed, so there the city always comes first
  const places = [candidate.short_location, candidate.address].map(parseCity)
  const candidateCities = places.map(({ cities }) => cities[0]).filter(Boolean)
  const candidateState = places.find(({ state }) => state)?.state

  return row => {
    const name = normalizeName(row.restaurant_name)
    if (!name || !candidateName) return false
    const isSameName = name === candidateName
    const isPartialName = Math.min(name.length, candidateName.length) >= MIN_PARTIAL_NAME_LENGTH &&
      (name.includes(candidateName) || candidateName.includes(name))
    if (!isSameName && !isPartialName) return false

    const saved = [row.location, row.address].map(parseCity)
    const savedCities = saved.flatMap(({ cities }) => cities)
    if (savedCities.length === 0) return isSameName
    const savedState = saved.find(({ state }) => state)?.state
    if (savedState && candidateState && savedState !== candidateState) return false
    return candidateCities.some(city => savedCities.includes(city))
  }
}

// Each row in existingRestaurants is one visit. Returns null, or the most
// recent matching visit with totals across all visits to that restaurant.
export function findDuplicateRestaurant(existingRestaurants, candidate) {
  if (!candidate) return null
  const candidateName = normalizeName(candidate.restaurant_name)
  const candidateCoords = getCoordinates(candidate)

  const samePlaceId = row => Boolean(candidate.place_id) && row.place_id === candidate.place_id
  const sameNameNearby = row => {
    if (!candidateName || !candidateCoords) return false
    if (normalizeName(row.restaurant_name) !== candidateName) return false
    const coords = getCoordinates(row)
    return coords !== null &&
      haversineMeters(candidateCoords.lat, candidateCoords.lng, coords.lat, coords.lng) <= DUPLICATE_RADIUS_METERS
  }

  const sameNameAndCity = createNameCityMatcher(candidate, candidateName)

  const getMatchType = row => {
    if (samePlaceId(row)) return 'place_id'
    if (getCoordinates(row)) return sameNameNearby(row) ? 'name_distance' : null
    return sameNameAndCity(row) ? 'name_city' : null
  }

  // Older visits may have no place_id, so totals include every kind of match.
  const typed = (existingRestaurants || [])
    .map(row => ({ row, type: getMatchType(row) }))
    .filter(({ type }) => type)
  if (typed.length === 0) return null

  // The strongest kind of match decides which visit is shown
  const matchType = ['place_id', 'name_distance', 'name_city'].find(kind => typed.some(({ type }) => type === kind))
  const matches = typed.map(({ row }) => row)
  const bestMatches = typed.filter(({ type }) => type === matchType).map(({ row }) => row)
  const byNewest = (a, b) => (b.visit_date || '').localeCompare(a.visit_date || '')
  return {
    restaurant: bestMatches.sort(byNewest)[0],
    lastVisitDate: matches.sort(byNewest)[0].visit_date || null,
    visitCount: matches.length,
    matchType
  }
}

// Google has some names in all caps. If the restaurant was visited before, the
// name saved back then reads better: "Masala Bae" instead of "MASALA BAE".
// Any other name stays exactly as Google has it.
export function preferStoredName(placesName, duplicate) {
  const name = placesName || ''
  // Scripts without upper and lower case are never all caps
  const isAllCaps = name === name.toUpperCase() && name !== name.toLowerCase()
  const storedName = duplicate?.restaurant?.restaurant_name?.trim()
  return isAllCaps && storedName ? storedName : name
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
