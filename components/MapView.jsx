'use client'

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ComposableMap, ZoomableGroup } from 'react-simple-maps'
import { feature as topoFeature } from 'topojson-client'
import { geoDistance, geoMercator, geoPath } from 'd3-geo'
import { loadWorldTopoJson } from '@/lib/geo-cache'
import { buildCountryNameIndex, matchGeoToCountry } from '@/lib/country-codes'
import { heatFill, plural, prefersReducedMotion, secondaryButton } from './shared'

// Corners of the inhabited world: Antarctica is out of frame
const INHABITED_BOUNDS = { type: 'MultiPoint', coordinates: [[-169, -56], [179, 78]] }
const MAX_ZOOM = 24
const FLIGHT_MS = 400
const EARTH_RADIUS_METERS = 6371000

// Space covered by the top bar and by the sheet at Peek
const TOP_INSET = 72
const PEEK_INSET = 136

const allowZoomEvent = event => !event.button
const easeInOut = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

// A country's largest polygon, so overseas territories (France, US) do not
// wreck the framing.
function mainPolygon(feature, path) {
  if (feature.geometry.type !== 'MultiPolygon') return feature
  return feature.geometry.coordinates
    .map(coordinates => ({ type: 'Polygon', coordinates }))
    .reduce((largest, part) => (path.area(part) > path.area(largest) ? part : largest))
}

// Imperative handle: focusCountry(code, { sheetHeight, pulse }) and resetView()
const MapView = forwardRef(function MapView(
  { countries, isLoading, selectedCode, onCountryTap, onBackgroundTap, onMovedChange, onViewportChange },
  ref
) {
  const containerRef = useRef(null)
  const [size, setSize] = useState(null)
  const [features, setFeatures] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [stamp, setStamp] = useState(null)

  useLayoutEffect(() => {
    const element = containerRef.current
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoadFailed(false)
    loadWorldTopoJson()
      .then(topology => {
        if (!cancelled) setFeatures(topoFeature(topology, topology.objects.countries).features)
      })
      .catch(error => {
        console.error('Failed to load map data:', error)
        if (!cancelled) setLoadFailed(true)
      })
    return () => { cancelled = true }
  }, [attempt])

  const { width = 0, height = 0 } = size || {}
  const { projection, path } = useMemo(() => {
    if (!width || !height) return {}
    const projection = geoMercator().fitExtent(
      [[8, TOP_INSET], [width - 8, Math.max(TOP_INSET + 40, height - PEEK_INSET)]],
      INHABITED_BOUNDS
    )
    return { projection, path: geoPath(projection) }
  }, [width, height])

  const home = useMemo(
    () => projection && { coordinates: projection.invert([width / 2, height / 2]), zoom: 1 },
    [projection, width, height]
  )

  // null means the home view, so a resize while at home stays at home
  const [position, setPosition] = useState(null)
  const view = position || home

  const shapes = useMemo(() => {
    if (!features || !path) return []
    const index = buildCountryNameIndex(countries)
    return features.map((feature, key) => ({
      key,
      feature,
      name: feature.properties.name,
      d: path(feature),
      country: matchGeoToCountry(feature.properties.name, index)
    }))
  }, [features, path, countries])

  // Memoized so a pan or flight only moves the group, not 240 paths
  const countryLayer = useMemo(() => shapes.map(({ key, d, name, country }) => (
    <path
      key={key}
      d={d}
      className="map-country"
      data-code={country?.country_code}
      style={{ fill: heatFill(country?.visit_count || 0) }}
    >
      <title>{country?.name || name}</title>
    </path>
  )), [shapes])

  const animationRef = useRef(null)
  const cancelFlight = useCallback(() => cancelAnimationFrame(animationRef.current), [])
  useEffect(() => cancelFlight, [cancelFlight])

  const handleMoveEnd = useCallback(({ coordinates, zoom }) => setPosition({ coordinates, zoom }), [])

  // Glides the pan and zoom together. target is { x, y, k }, or null for home.
  const flyTo = (target, onArrive) => {
    cancelFlight()
    const arrive = () => {
      setPosition(target ? toPosition(target) : null)
      onArrive?.()
    }
    if (prefersReducedMotion()) {
      containerRef.current.animate([{ opacity: 0.3 }, { opacity: 1 }], 200)
      arrive()
      return
    }
    const from = toTransform(view)
    const to = target || { x: 0, y: 0, k: 1 }
    const startedAt = performance.now()
    const step = now => {
      const progress = Math.min(1, Math.max(0, (now - startedAt) / FLIGHT_MS))
      if (progress === 1) return arrive()
      const eased = easeInOut(progress)
      const mix = key => from[key] + (to[key] - from[key]) * eased
      setPosition(toPosition({ x: mix('x'), y: mix('y'), k: mix('k') }))
      animationRef.current = requestAnimationFrame(step)
    }
    animationRef.current = requestAnimationFrame(step)
  }

  const toTransform = ({ coordinates, zoom }) => {
    const [x, y] = projection(coordinates)
    return { x: width / 2 - x * zoom, y: height / 2 - y * zoom, k: zoom }
  }
  const toPosition = ({ x, y, k }) => ({
    coordinates: projection.invert([(width / 2 - x) / k, (height / 2 - y) / k]),
    zoom: k
  })

  useImperativeHandle(ref, () => ({
    resetView: () => flyTo(null),
    focusCountry(code, { sheetHeight = PEEK_INSET, pulse = false } = {}) {
      const shape = shapes.find(({ country }) => country?.country_code === code)
      if (!shape) return
      const [[left, top], [right, bottom]] = path.bounds(mainPolygon(shape.feature, path))
      const visibleHeight = Math.max(80, height - TOP_INSET - sheetHeight)
      const zoom = Math.min((width * 0.55) / (right - left), (visibleHeight * 0.6) / (bottom - top))
      const k = Math.min(MAX_ZOOM, Math.max(1, zoom))
      setStamp(null)
      flyTo(
        {
          k,
          x: width / 2 - (k * (left + right)) / 2,
          y: TOP_INSET + visibleHeight / 2 - (k * (top + bottom)) / 2
        },
        () => { if (pulse && !prefersReducedMotion()) setStamp(code) }
      )
    }
  }))

  const isMoved = Boolean(home && position && (
    Math.abs(position.zoom - 1) > 0.01 ||
    Math.hypot(...projection(position.coordinates).map((value, axis) => value - [width, height][axis] / 2)) > 2
  ))
  useEffect(() => { onMovedChange?.(isMoved) }, [isMoved, onMovedChange])

  useEffect(() => {
    if (!view || !onViewportChange) return
    const [lng, lat] = view.coordinates
    const edge = projection.invert([
      width / 2 + (projection(view.coordinates)[0] - width / 2) + width / 2 / view.zoom,
      projection(view.coordinates)[1]
    ])
    onViewportChange({ lat, lng, radius: geoDistance(view.coordinates, edge) * EARTH_RADIUS_METERS })
  }, [view, projection, width, onViewportChange])

  const handleClick = event => {
    const code = event.target.closest?.('[data-code]')?.dataset.code
    if (code) onCountryTap(code)
    else onBackgroundTap?.()
  }

  const outlineFor = code => shapes.find(({ country }) => country?.country_code === code)
  const selected = selectedCode && outlineFor(selectedCode)
  const stamped = stamp && outlineFor(stamp)
  const visitedCount = countries.filter(country => country.visit_count > 0).length

  return (
    <div ref={containerRef} className="map-surface absolute inset-x-0 top-0 h-[100dvh]">
      {view && features && !isLoading && (
        <ComposableMap
          projection={projection}
          width={width}
          height={height}
          onClick={handleClick}
          role="img"
          aria-label={`World map, ${plural(visitedCount, 'country', 'countries')} visited. Use the list below to browse countries.`}
          className="fade-in block h-full w-full"
        >
          <ZoomableGroup
            key={`${width}x${height}`}
            center={view.coordinates}
            zoom={view.zoom}
            minZoom={1}
            maxZoom={MAX_ZOOM}
            translateExtent={[[-width * 0.3, -height * 0.3], [width * 1.3, height * 1.3]]}
            filterZoomEvent={allowZoomEvent}
            onMoveStart={cancelFlight}
            onMoveEnd={handleMoveEnd}
          >
            {countryLayer}
            {selected && <path d={selected.d} fill="none" className="map-outline fade-in" />}
            {stamped && (
              <path
                d={stamped.d}
                style={{ fill: heatFill(stamped.country.visit_count) }}
                className="map-outline stamp-pulse"
                onAnimationEnd={() => setStamp(null)}
              />
            )}
          </ZoomableGroup>
        </ComposableMap>
      )}

      {(!features || isLoading) && !loadFailed && (
        <div role="status" aria-label="Loading map" className="skeleton h-full w-full" />
      )}

      {loadFailed && (
        <div className="absolute inset-x-4 top-1/4 flex flex-col items-center gap-3 text-center">
          <p>The map did not load. Check your connection and try again.</p>
          <button type="button" onClick={() => setAttempt(count => count + 1)} className={secondaryButton}>
            Reload map
          </button>
        </div>
      )}
    </div>
  )
})

export default MapView
