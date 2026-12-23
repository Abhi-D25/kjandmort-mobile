'use client'

import { useEffect, useMemo, useState } from 'react'
import { ArrowUpDown, ChevronRight, MapPin } from 'lucide-react'
import { normalizeCountryName } from '@/lib/country-codes'
import { getCountryRegion, REGIONS } from '@/lib/country-regions'
import { displayLocation } from '@/lib/places'
import SearchField from './SearchField'
import {
  EmptyState, Flag, primaryButton, secondaryButton, SkeletonRows, textButton, toAlpha2, visitsLabel
} from './shared'

const SORTS = {
  recent: {
    label: 'Most recent',
    compare: (a, b) => (b.last_visit_date || '').localeCompare(a.last_visit_date || '')
  },
  visits: { label: 'Most visits', compare: (a, b) => b.visit_count - a.visit_count }
}

const byName = (a, b) => a.name.localeCompare(b.name)

// The index has one row per visit; keep the newest for each restaurant
function uniqueRestaurants(visits) {
  const newest = new Map()
  for (const visit of visits) {
    const key = visit.place_id || normalizeCountryName(`${visit.restaurant_name} ${visit.location}`)
    const current = newest.get(key)
    if (!current || (visit.visit_date || '') > (current.visit_date || '')) newest.set(key, visit)
  }
  return [...newest.values()]
}

function VisitedRow({ country, onSelect }) {
  return (
    <button type="button" onClick={() => onSelect(country.country_code)} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left active:bg-unvisited">
      <Flag code={country.country_code} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display font-semibold">{country.name}</span>
        {country.last_restaurant && (
          <span className="block truncate text-meta text-ink/70">{country.last_restaurant}</span>
        )}
      </span>
      <span className="shrink-0 rounded-full bg-unvisited px-2.5 py-1 text-meta tabular-nums">{visitsLabel(country.visit_count)}</span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-ink/60" />
    </button>
  )
}

function UnvisitedRow({ country, onFindNearby }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 py-1">
      <Flag code={country.country_code} />
      <span className="min-w-0 flex-1 truncate font-display font-semibold">{country.name}</span>
      <button type="button" onClick={() => onFindNearby(country)} aria-label={`Find nearby ${country.name} restaurants`} className={`${secondaryButton} shrink-0 px-3`}>
        <MapPin aria-hidden="true" className="h-4 w-4" />
        Find nearby
      </button>
    </div>
  )
}

function Section({ title, items, renderItem }) {
  if (items.length === 0) return null
  return (
    <section>
      <h3 className="sticky top-0 z-10 bg-paper py-2 text-meta font-semibold text-ink/70">{title}</h3>
      <ul className="divide-y divide-coast/60">
        {items.map(item => <li key={item.id || item.country_code}>{renderItem(item)}</li>)}
      </ul>
    </section>
  )
}

export default function BrowseList({
  countries, restaurants, isLoading, isError, onRetry, onSearchFocus,
  onSelectCountry, onSelectRestaurant, onFindNearby, onAdd, onTabChange
}) {
  const [tab, setTab] = useState('visited')
  const [sort, setSort] = useState('recent')
  const [search, setSearch] = useState('')

  const visited = useMemo(
    () => countries
      .filter(country => country.visit_count > 0)
      .sort((a, b) => SORTS[sort].compare(a, b) || byName(a, b)),
    [countries, sort]
  )
  const unvisited = useMemo(
    () => countries.filter(country => !country.visit_count).sort(byName),
    [countries]
  )
  const places = useMemo(() => uniqueRestaurants(restaurants), [restaurants])

  const renderVisited = country => <VisitedRow country={country} onSelect={onSelectCountry} />
  const renderUnvisited = country => <UnvisitedRow country={country} onFindNearby={onFindNearby} />

  const term = normalizeCountryName(search)
  // A search covers both lists, so then no tab is showing
  const visibleTab = term ? null : tab
  useEffect(() => { onTabChange(visibleTab) }, [visibleTab, onTabChange])

  const matches = text => normalizeCountryName(text).includes(term)

  const renderSearchResults = () => {
    const foundCountries = [...visited, ...unvisited].filter(country => matches(country.name))
    const foundPlaces = places.filter(({ restaurant_name, location, address }) =>
      matches([restaurant_name, location, address].filter(Boolean).join(' ')))
    if (foundCountries.length + foundPlaces.length === 0) {
      return <p role="status" className="py-6 text-center">Nothing on the tour matches "{search.trim()}".</p>
    }
    return (
      <>
        <Section
          title="Countries"
          items={foundCountries}
          renderItem={country => (country.visit_count > 0 ? renderVisited(country) : renderUnvisited(country))}
        />
        <Section
          title="Restaurants"
          items={foundPlaces}
          renderItem={place => (
            <button type="button" onClick={() => onSelectRestaurant(place)} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left active:bg-unvisited">
              <Flag code={place.country_code} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{place.restaurant_name}</span>
                <span className="block truncate text-meta text-ink/70">
                  {[place.country_name, displayLocation(place)].filter(Boolean).join(' · ')}
                </span>
              </span>
              <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-ink/60" />
            </button>
          )}
        />
      </>
    )
  }

  const renderVisitedTab = () => {
    if (visited.length === 0) {
      return (
        <EmptyState title="The tour starts here">
          <p>Log the first restaurant and its country lights up on the map.</p>
          <button type="button" onClick={onAdd} className={primaryButton}>Add the first visit</button>
        </EmptyState>
      )
    }
    return (
      <>
        <button
          type="button"
          onClick={() => setSort(sort === 'recent' ? 'visits' : 'recent')}
          aria-label={`Sorted by ${SORTS[sort].label.toLowerCase()}. Tap to change.`}
          className={`${textButton} -ml-2`}
        >
          <ArrowUpDown aria-hidden="true" className="h-4 w-4" />
          {SORTS[sort].label}
        </button>
        <ul className="divide-y divide-coast/60">
          {visited.map(country => <li key={country.country_code}>{renderVisited(country)}</li>)}
        </ul>
      </>
    )
  }

  const renderUnvisitedTab = () => {
    if (unvisited.length === 0) return <EmptyState title="Every country visited" />
    return [...REGIONS, 'Other'].map(region => (
      <Section
        key={region}
        title={region}
        items={unvisited.filter(country => getCountryRegion(toAlpha2(country.country_code)) === region)}
        renderItem={renderUnvisited}
      />
    ))
  }

  const renderBody = () => {
    if (isLoading) return <SkeletonRows />
    if (isError) {
      return (
        <div role="alert" className="space-y-3 py-6 text-center">
          <p>The tour did not load. Check your connection and try again.</p>
          <button type="button" onClick={onRetry} className={secondaryButton}>Try again</button>
        </div>
      )
    }
    if (term) return renderSearchResults()
    return tab === 'visited' ? renderVisitedTab() : renderUnvisitedTab()
  }

  const isReady = !isLoading && !isError
  const tabs = [
    { key: 'visited', label: isReady ? `Visited ${visited.length}` : 'Visited' },
    { key: 'unvisited', label: isReady ? `Not yet ${unvisited.length}` : 'Not yet' }
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-2 px-4 pb-2">
        <SearchField
          label="Search countries and restaurants"
          value={search}
          onChange={setSearch}
          onFocus={onSearchFocus}
        />
        {visibleTab && (
          <div role="group" aria-label="Show" className="flex rounded-card border border-coast bg-unvisited">
            {tabs.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}
                className={`min-h-[44px] flex-1 rounded-card text-action tabular-nums ${
                  tab === key ? 'bg-white shadow-sm' : 'text-ink/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        key={visibleTab || 'search'}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--sheet-hidden)+96px+env(safe-area-inset-bottom))]"
      >
        {renderBody()}
      </div>
    </div>
  )
}
