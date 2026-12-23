import { getRestaurants } from '../../../lib/supabase.js'
import { applyCors } from '../../../lib/cors.js'
import { createVisit, errorResponse } from '../../../lib/kjmort-rpc.js'

export const dynamic = 'force-dynamic'

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

// GET /api/restaurants - List all visits, or one country's with ?country_id=XX
export async function GET(request) {
  const countryId = new URL(request.url).searchParams.get('country_id')
  try {
    return applyCors(Response.json(await getRestaurants(countryId)), request)
  } catch (error) {
    return applyCors(errorResponse(error, 'Failed to load restaurants'), request)
  }
}

// POST /api/restaurants - Add a visit, same as POST /api/visit
export async function POST(request) {
  try {
    return applyCors(await createVisit(request), request)
  } catch (error) {
    return applyCors(errorResponse(error, 'Failed to add visit'), request)
  }
}
