const GEO_URL = '/geo/countries-50m.json'

let topologyPromise = null

// Fetches and parses the world TopoJSON once per page load. Every caller shares
// the same promise, so remounting the map never triggers another request.
export function loadWorldTopoJson() {
  if (!topologyPromise) {
    topologyPromise = fetch(GEO_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load map data: ${res.status}`)
        return res.json()
      })
      .catch((error) => {
        // Do not cache failures, so the next caller can retry.
        topologyPromise = null
        throw error
      })
  }
  return topologyPromise
}
