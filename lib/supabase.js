import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase environment variables')
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  db: { schema: 'kjmort' }
})

// This module only reads. All writes go through lib/kjmort-rpc.js.

// Get all countries with visit counts and their latest visit, for the map.
// Two queries total: countries + all visits, tallied in JS.
export async function getCountriesAggregate() {
  try {
    const [countriesResult, restaurantsResult] = await Promise.all([
      supabase.from('countries').select('id, name, country_code').order('name'),
      supabase
        .from('restaurants')
        .select('country_id, fusion_country_id, restaurant_name, visit_date')
        .order('visit_date', { ascending: false, nullsFirst: false })
    ])

    if (countriesResult.error) throw countriesResult.error
    if (restaurantsResult.error) throw restaurantsResult.error

    // Rows arrive newest first, so the first one seen for a country is its
    // latest. Fusion visits count for both countries.
    const tallies = new Map()
    for (const visit of restaurantsResult.data || []) {
      for (const countryId of [visit.country_id, visit.fusion_country_id]) {
        if (!countryId) continue
        const tally = tallies.get(countryId)
        if (tally) tally.count += 1
        else tallies.set(countryId, { count: 1, latest: visit })
      }
    }

    return (countriesResult.data || []).map(country => {
      const { count = 0, latest } = tallies.get(country.id) || {}
      return {
        country_code: country.country_code,
        name: country.name,
        visit_count: count,
        color_intensity: Math.min(count / 5, 1),
        last_restaurant: latest?.restaurant_name || null,
        last_visit_date: latest?.visit_date || null
      }
    })
  } catch (error) {
    console.error('Error in getCountriesAggregate:', error)
    throw error
  }
}

// Get a country with all its visits (primary and fusion), or null if the
// code is unknown.
export async function getCountryDetails(countryCode) {
  try {
    const { data: country, error: countryError } = await supabase
      .from('countries')
      .select('*')
      .eq('country_code', countryCode)
      .maybeSingle()

    if (countryError) throw countryError
    if (!country) return null

    const visitsBy = column => supabase
      .from('restaurants')
      .select('*')
      .eq(column, country.id)
      .order('visit_date', { ascending: false })

    const [primary, fusion] = await Promise.all([
      visitsBy('country_id'),
      visitsBy('fusion_country_id')
    ])

    if (primary.error) throw primary.error
    if (fusion.error) {
      // Continue with primary restaurants only
      console.error('Error fetching fusion restaurants:', fusion.error)
    }

    return {
      ...country,
      restaurants: [...(primary.data || []), ...(fusion.data || [])]
    }
  } catch (error) {
    console.error('Error in getCountryDetails:', error)
    throw error
  }
}

// Get all visits, newest first, optionally for one country id
export async function getRestaurants(countryId = null) {
  let query = supabase
    .from('restaurants')
    .select('*')
    .order('visit_date', { ascending: false, nullsFirst: false })
  if (countryId) query = query.eq('country_id', countryId)

  const { data, error } = await query

  if (error) {
    console.error('Error in getRestaurants:', error)
    throw error
  }
  return data || []
}

// Lightweight index of all visits with their country, for search and for
// spotting duplicates
export async function getRestaurantsIndex() {
  const { data, error } = await supabase
    .from('restaurants')
    .select('id, restaurant_name, location, address, country_id, place_id, latitude, longitude, visit_date, countries!restaurants_country_id_fkey(name, country_code)')
    .order('restaurant_name')

  if (error) {
    console.error('Error in getRestaurantsIndex:', error)
    throw error
  }
  return (data || []).map(r => ({
    id: r.id,
    restaurant_name: r.restaurant_name,
    location: r.location,
    address: r.address,
    country_id: r.country_id,
    country_name: r.countries?.name || null,
    country_code: r.countries?.country_code || null,
    place_id: r.place_id,
    latitude: r.latitude,
    longitude: r.longitude,
    visit_date: r.visit_date
  }))
}

// Get all countries for dropdowns
export async function getAllCountries(cuisineFilter = null) {
  try {
    let query = supabase
      .from('countries')
      .select('id, name, country_code, cuisine_style')
      .order('name')
    
    if (cuisineFilter) {
      query = query.eq('cuisine_style', cuisineFilter)
    }
    
    const { data, error } = await query
    
    if (error) throw error
    return data || []
  } catch (error) {
    console.error('Error in getAllCountries:', error)
    throw error
  }
}

// Get distinct cuisines for form dropdown
export async function getCuisines() {
  try {
    const { data, error } = await supabase
      .from('countries')
      .select('cuisine_style')
      .order('cuisine_style')
    
    if (error) throw error
    
    // Create unique cuisine list for dropdowns
    const uniqueCuisines = [...new Set(data.map(item => item.cuisine_style))]
      .filter(Boolean)
      .map(cuisine => ({
        value: cuisine,
        label: cuisine
      }))
    
    return uniqueCuisines
  } catch (error) {
    console.error('Error in getCuisines:', error)
    throw error
  }
}
