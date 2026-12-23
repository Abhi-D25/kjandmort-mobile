import { applyCors, rejectIfBlocked } from '../../../../lib/cors.js'
import { createRateLimiter } from '../../../../lib/rate-limit.js'
import { callPlacesApi, deriveCuisineCountry, formatShortLocation } from '../../../../lib/places.js'

export const dynamic = 'force-dynamic'

const checkRateLimit = createRateLimiter({ windowMs: 60 * 1000, max: 30 })

const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.addressComponents',
  'places.location',
  'places.primaryType',
  'places.primaryTypeDisplayName',
  'places.types',
  'places.googleMapsUri',
  'places.rating',
  'places.userRatingCount',
  'places.priceLevel',
  'places.businessStatus',
  'places.websiteUri',
  'places.nationalPhoneNumber',
  'places.currentOpeningHours.openNow'
].join(',')

// Google returns an enum; the frontend expects a number from 0 to 4
const PRICE_LEVELS = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4
}

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

// GET /api/places/search?query=restaurant_name&location=city
// Text Search fallback for when autocomplete is unavailable.
export async function GET(request) {
  const blocked = rejectIfBlocked(request, checkRateLimit)
  if (blocked) return blocked

  const respond = (body, status = 200) => applyCors(Response.json(body, { status }), request)

  const { searchParams } = new URL(request.url)
  const query = searchParams.get('query')
  const location = searchParams.get('location')
  if (!query) return respond({ error: 'Query parameter is required' }, 400)

  const apiKey = process.env.GOOGLE_MAPS_API_KEY
  if (!apiKey) return respond({ error: 'Google Maps API not configured' }, 500)

  const { data, failure } = await callPlacesApi('places:searchText', {
    apiKey,
    fieldMask: FIELD_MASK,
    body: {
      textQuery: location ? `${query} in ${location}` : query,
      includedType: 'restaurant',
      pageSize: 5
    }
  })
  if (failure) return respond(failure, 502)

  return respond((data.places || []).map(place => {
    const { countryName, cuisineLabel } = deriveCuisineCountry(place)
    return {
      place_id: place.id,
      name: place.displayName?.text || '',
      formatted_address: place.formattedAddress || '',
      short_location: formatShortLocation(place.addressComponents, place.formattedAddress),
      location: place.location
        ? { lat: place.location.latitude, lng: place.location.longitude }
        : null,
      cuisine_type: cuisineLabel?.toLowerCase() || 'restaurant',
      country: countryName, // The cuisine's country, never the address
      country_code: null,
      google_maps_uri: place.googleMapsUri ?? null,
      rating: place.rating ?? null,
      user_ratings_total: place.userRatingCount ?? null,
      price_level: PRICE_LEVELS[place.priceLevel] ?? null,
      business_status: place.businessStatus ?? null,
      opening_hours: place.currentOpeningHours
        ? { open_now: place.currentOpeningHours.openNow }
        : null,
      website: place.websiteUri ?? null,
      phone: place.nationalPhoneNumber ?? null,
      types: place.types || [],
      photos: []
    }
  }))
}
