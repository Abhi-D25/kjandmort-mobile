import { applyCors, rejectIfBlocked } from '../../../../lib/cors.js'
import { createRateLimiter } from '../../../../lib/rate-limit.js'
import { callPlacesApi, deriveCuisineCountry, isValidSessionToken } from '../../../../lib/places.js'

export const dynamic = 'force-dynamic'

const checkRateLimit = createRateLimiter({ windowMs: 60 * 1000, max: 30 })

const INCLUDED_PRIMARY_TYPES = ['restaurant', 'food']
const MAX_BIAS_RADIUS_METERS = 50000

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

function parsePoint(point) {
  const { latitude, longitude } = point || {}
  const valid =
    Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180
  return valid ? { latitude, longitude } : null
}

// Accepts { center, radius }, { circle: {...} } or { rectangle: { low, high } }.
// The bias is only a ranking hint, so a malformed one is dropped.
function parseLocationBias(bias) {
  const circle = bias?.circle || bias
  const center = parsePoint(circle?.center)
  if (center && Number.isFinite(circle.radius) && circle.radius >= 0) {
    return { circle: { center, radius: Math.min(circle.radius, MAX_BIAS_RADIUS_METERS) } }
  }
  const low = parsePoint(bias?.rectangle?.low)
  const high = parsePoint(bias?.rectangle?.high)
  return low && high ? { rectangle: { low, high } } : null
}

// POST /api/places/autocomplete { input, sessionToken, locationBias }
export async function POST(request) {
  const blocked = rejectIfBlocked(request, checkRateLimit)
  if (blocked) return blocked

  const respond = (body, status = 200) => applyCors(Response.json(body, { status }), request)

  const { input, sessionToken, locationBias } = (await request.json().catch(() => null)) || {}
  const query = typeof input === 'string' ? input.trim() : ''
  if (!query || query.length > 200) {
    return respond({ error: 'input must be 1 to 200 characters' }, 400)
  }
  if (sessionToken && !isValidSessionToken(sessionToken)) {
    return respond({ error: 'Invalid sessionToken' }, 400)
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY
  if (!apiKey) return respond({ error: 'Google Maps API not configured' }, 500)

  const bias = parseLocationBias(locationBias)
  const { data, failure } = await callPlacesApi('places:autocomplete', {
    apiKey,
    fieldMask: [
      'suggestions.placePrediction.placeId',
      'suggestions.placePrediction.structuredFormat',
      'suggestions.placePrediction.types'
    ].join(','),
    body: {
      input: query,
      includedPrimaryTypes: INCLUDED_PRIMARY_TYPES,
      ...(sessionToken && { sessionToken }),
      ...(bias && { locationBias: bias })
    }
  })
  if (failure) return respond({ ...failure, fallbackAvailable: true }, 502)

  const suggestions = (data.suggestions || [])
    .map(suggestion => suggestion.placePrediction)
    .filter(Boolean)
    .map(({ placeId, structuredFormat, types = [] }) => {
      const mainText = structuredFormat?.mainText?.text || ''
      const { countryName, cuisineLabel } = deriveCuisineCountry({ types, displayName: mainText })
      return {
        placeId,
        mainText,
        secondaryText: structuredFormat?.secondaryText?.text || '',
        types,
        cuisineLabel,
        cuisineCountry: countryName
      }
    })
  return respond({ suggestions })
}
