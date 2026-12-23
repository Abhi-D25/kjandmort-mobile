import { getRestaurantsByCountryId } from '../../../lib/supabase.js'
import { applyCors } from '../../../lib/cors.js'
import { errorResponse } from '../../../lib/kjmort-rpc.js'

export const dynamic = 'force-dynamic'

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

// GET /api/restaurants?country_id=XX - Get restaurants for a specific country
export async function GET(request) {
  const countryId = new URL(request.url).searchParams.get('country_id')
  if (!countryId) {
    return applyCors(Response.json({ error: 'Country ID is required' }, { status: 400 }), request)
  }

  try {
    return applyCors(Response.json(await getRestaurantsByCountryId(countryId)), request)
  } catch (error) {
    return applyCors(errorResponse(error, 'Failed to load restaurants'), request)
  }
}
