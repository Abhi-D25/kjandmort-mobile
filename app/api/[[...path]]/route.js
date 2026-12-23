import { getCountriesAggregate, getCountryDetails, getAllCountries, getCuisines, getRestaurantsIndex } from '../../../lib/supabase.js'
import { applyCors } from '../../../lib/cors.js'
import {
  addVisit,
  buildVisitPayload,
  errorResponse,
  readJsonBody,
  withPasscode
} from '../../../lib/kjmort-rpc.js'

export const dynamic = 'force-dynamic'

export async function OPTIONS(request) {
  return applyCors(new Response(null, { status: 204 }), request)
}

async function countryResponse(countryCode) {
  if (!countryCode) {
    return Response.json({ error: 'Country code is required' }, { status: 400 })
  }
  const country = await getCountryDetails(countryCode.toUpperCase())
  return country
    ? Response.json(country)
    : Response.json({ error: 'Country not found' }, { status: 404 })
}

async function createVisit(request) {
  const body = await readJsonBody(request)
  const row = await withPasscode(request, body, passcode =>
    addVisit(passcode, {
      // Defaults, overridden by whatever the request provides
      visit_date: new Date().toISOString().split('T')[0],
      items_devoured: '',
      is_fusion: false,
      ...buildVisitPayload(body)
    }))
  return Response.json({ success: true, data: [row] })
}

// More specific route files (restaurants, visit/[id], places/*) take
// precedence over this catch-all.
async function dispatch(request, path) {
  const route = `/${path.join('/')}`
  const { searchParams } = new URL(request.url)

  if (request.method === 'GET') {
    // GET /api/country/:code
    if (path[0] === 'country' && path.length === 2) return countryResponse(path[1])

    switch (route) {
      case '/':
        return Response.json({ message: "King Julien's World Cuisine Tour API" })
      // All countries with visit counts and latest visit, for the map
      case '/aggregate':
        return Response.json(await getCountriesAggregate())
      // GET /api/country?code=XX
      case '/country':
        return countryResponse(searchParams.get('code'))
      // Dropdown options, with an optional ?cuisine= filter
      case '/countries':
        return Response.json(await getAllCountries(searchParams.get('cuisine')))
      case '/cuisines':
        return Response.json(await getCuisines())
      // All visits with their country, for search and duplicate checks
      case '/restaurants-index':
        return Response.json(await getRestaurantsIndex())
    }
  }

  if (request.method === 'POST' && route === '/visit') return createVisit(request)

  return Response.json({ error: `Route ${route} not found` }, { status: 404 })
}

async function handleRoute(request, { params }) {
  try {
    return applyCors(await dispatch(request, params.path || []), request)
  } catch (error) {
    return applyCors(errorResponse(error, 'Internal server error'), request)
  }
}

export const GET = handleRoute
export const POST = handleRoute
export const PUT = handleRoute
export const DELETE = handleRoute
