import { applyCors, rejectIfBlocked } from '../../../../lib/cors.js'
import { createRateLimiter } from '../../../../lib/rate-limit.js'
import {
  callPlacesApi,
  deriveCuisineCountry,
  formatShortLocation,
  isValidSessionToken
} from '../../../../lib/places.js'
import { normalizeDashes } from '../../../../lib/text.js'

export const dynamic = 'force-dynamic'

const checkRateLimit = createRateLimiter({ windowMs: 60 * 1000, max: 30 })

const FIELD_MASK = 'id,displayName,formattedAddress,addressComponents,location,primaryType,primaryTypeDisplayName,types,googleMapsUri'

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

// GET /api/places/details?placeId=...&sessionToken=...
// Passing the autocomplete session token here ends that billing session.
export async function GET(request) {
  const blocked = rejectIfBlocked(request, checkRateLimit)
  if (blocked) return blocked

  const respond = (body, status = 200) => applyCors(Response.json(body, { status }), request)

  const { searchParams } = new URL(request.url)
  const placeId = searchParams.get('placeId')
  const sessionToken = searchParams.get('sessionToken')
  if (!placeId || !/^[A-Za-z0-9_-]+$/.test(placeId)) {
    return respond({ error: 'A valid placeId is required' }, 400)
  }
  if (sessionToken && !isValidSessionToken(sessionToken)) {
    return respond({ error: 'Invalid sessionToken' }, 400)
  }

  const apiKey = process.env.GOOGLE_MAPS_API_KEY
  if (!apiKey) return respond({ error: 'Google Maps API not configured' }, 500)

  const query = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}` : ''
  const { data: place, failure } = await callPlacesApi(
    `places/${encodeURIComponent(placeId)}${query}`,
    { apiKey, fieldMask: FIELD_MASK }
  )
  if (failure) return respond({ ...failure, fallbackAvailable: true }, 502)

  const { countryName, cuisineLabel } = deriveCuisineCountry(place)
  return respond({
    place_id: place.id,
    name: normalizeDashes(place.displayName?.text || ''),
    address: place.formattedAddress || '',
    short_location: formatShortLocation(place.addressComponents, place.formattedAddress),
    cuisine_country: countryName,
    cuisine_label: cuisineLabel,
    primary_type: place.primaryType ?? null,
    types: place.types || [],
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
    google_maps_uri: place.googleMapsUri ?? null
  })
}
