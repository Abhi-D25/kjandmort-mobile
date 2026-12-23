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

const TOP_BAR_HEIGHT = 56
// Share of the home view kept free on each side of the visited countries
const HOME_MARGIN = 0.03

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

// Bounds of a country's mainland as drawn. Russia's mainland crosses the
// antimeridian, so the projection cuts it in two and its plain bounds span the
// whole world. Only the largest piece counts.
function mainlandBounds(feature, path) {
  const pieces = path(mainPolygon(feature, path)).split('M').slice(1).map(piece => {
    const numbers = piece.match(/-?[\d.]+(?:e-?\d+)?/g).map(Number)
    const xs = numbers.filter((_, index) => index % 2 === 0)
    const ys = numbers.filter((_, index) => index % 2 === 1)
    return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
  })
  const area = ([[left, top], [right, bottom]]) => (right - left) * (bottom - top)
  return pieces.reduce((largest, piece) => (area(piece) > area(largest) ? piece : largest))
}

// Where a stretch of `length` should start along one axis of the home view.
// Centers the visited span, but shows nothing past the edges of the world. A
// world shorter than the stretch is centered whole, so the space is split evenly.
function homeStart(length, [visitedMin, visitedMax], [worldMin, worldMax]) {
  if (worldMax - worldMin <= length) return (worldMin + worldMax - length) / 2
  const start = (visitedMin + visitedMax - length) / 2
  return Math.min(Math.max(start, worldMin), worldMax - length)
}

// Imperative handle: focusCountry(code, { sheetHeight, pulse }) and resetView()
const MapView = forwardRef(function MapView(
  { countries, isLoading, selectedCode, onCountryTap, onBackgroundTap, onMovedChange, onViewportChange },
  ref
) {
  const containerRef = useRef(null)
  const insetProbeRef = useRef(null)
  const [size, setSize] = useState(null)
  const [features, setFeatures] = useState(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [stamp, setStamp] = useState(null)

  useLayoutEffect(() => {
    const element = containerRef.current
    const measure = () => setSize({
      width: element.clientWidth,
      height: element.clientHeight,
      // Space covered by the top bar and by the sheet at Peek
      top: TOP_BAR_HEIGHT + parseFloat(getComputedStyle(insetProbeRef.current).paddingTop),
      peek: insetProbeRef.current.offsetHeight
    })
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

  const { width = 0, height = 0, top: topInset = 0, peek: peekInset = 0 } = size || {}
  const { projection, path } = useMemo(() => {
    if (!width || !height) return {}
    const projection = geoMercator().fitExtent(
      [[0, topInset], [width, Math.max(topInset + 40, height - peekInset)]],
      INHABITED_BOUNDS
    )
    return { projection, path: geoPath(projection) }
  }, [width, height, topInset, peekInset])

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

  // Home frames every visited country between the top bar and the sheet at Peek,
  // zoomed in until the world covers that space or a visited country would leave
  // it. Without visits it is the whole inhabited world, at zoom 1.
  const home = useMemo(() => {
    if (!path) return null
    const [[left, top], [right, bottom]] = path.bounds(INHABITED_BOUNDS)
    const visibleHeight = Math.max(40, height - topInset - peekInset)
    const visited = shapes
      .filter(({ country }) => country?.visit_count > 0)
      .map(({ feature }) => mainlandBounds(feature, path))
    let zoom = 1
    let spanX = [left, right]
    let spanY = [top, bottom]
    if (visited.length) {
      spanX = [Math.min(...visited.map(([min]) => min[0])), Math.max(...visited.map(([, max]) => max[0]))]
      spanY = [Math.min(...visited.map(([min]) => min[1])), Math.max(...visited.map(([, max]) => max[1]))]
      const usable = 1 - 2 * HOME_MARGIN
      const contain = Math.min((width * usable) / (spanX[1] - spanX[0]), (visibleHeight * usable) / (spanY[1] - spanY[0]))
      const cover = Math.max(width / (right - left), visibleHeight / (bottom - top))
      zoom = Math.max(1, Math.min(contain, cover))
    }
    const startX = homeStart(width / zoom, spanX, [left, right])
    const startY = homeStart(visibleHeight / zoom, spanY, [top, bottom])
    return {
      coordinates: projection.invert([
        startX + width / 2 / zoom,
        startY + (height / 2 - topInset) / zoom
      ]),
      zoom
    }
  }, [projection, path, shapes, width, height, topInset, peekInset])

  // null means the home view, so a resize while at home stays at home
  const [position, setPosition] = useState(null)
  const view = position || home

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
    const to = target || toTransform(home)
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
    focusCountry(code, { sheetHeight = peekInset, pulse = false } = {}) {
      const shape = shapes.find(({ country }) => country?.country_code === code)
      if (!shape) return
      const [[left, top], [right, bottom]] = path.bounds(mainPolygon(shape.feature, path))
      const visibleHeight = Math.max(40, height - topInset - sheetHeight)
      const zoom = Math.min((width * 0.55) / (right - left), (visibleHeight * 0.6) / (bottom - top))
      const k = Math.min(MAX_ZOOM, Math.max(1, zoom))
      setStamp(null)
      flyTo(
        {
          k,
          x: width / 2 - (k * (left + right)) / 2,
          y: topInset + visibleHeight / 2 - (k * (top + bottom)) / 2
        },
        () => { if (pulse && !prefersReducedMotion()) setStamp(code) }
      )
    }
  }))

  const isMoved = Boolean(home && position && (
    Math.abs(position.zoom / home.zoom - 1) > 0.01 ||
    geoDistance(position.coordinates, home.coordinates) > 0.01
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
      <div ref={insetProbeRef} aria-hidden="true" className="invisible absolute h-[var(--sheet-peek)] w-0 pt-[env(safe-area-inset-top)]" />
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
