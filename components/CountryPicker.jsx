'use client'

import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { normalizeCountryName } from '@/lib/country-codes'
import SearchField from './SearchField'
import { countriesQuery, Flag, secondaryButton, SkeletonRows, textButton } from './shared'

// Searchable one-tap country list. Replaces the form inside the same sheet.
export default function CountryPicker({ label, excludeId, onPick, onCancel }) {
  const inputRef = useRef(null)
  const [search, setSearch] = useState('')
  const { data: countries, isError, refetch } = useQuery(countriesQuery)

  useEffect(() => inputRef.current.focus(), [])

  const term = normalizeCountryName(search)
  const matches = (countries || []).filter(country =>
    country.id !== excludeId &&
    [country.name, country.cuisine_style].some(text => normalizeCountryName(text).includes(term)))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 pb-2 pl-4 pr-2">
        <SearchField ref={inputRef} label={label} value={search} onChange={setSearch} />
        <button type="button" onClick={onCancel} className={textButton}>Cancel</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        {isError && !countries ? (
          <div className="space-y-3 py-4 text-center">
            <p>The country list did not load.</p>
            <button type="button" onClick={() => refetch()} className={secondaryButton}>Try again</button>
          </div>
        ) : !countries ? (
          <SkeletonRows className="h-12" />
        ) : matches.length === 0 ? (
          <p className="py-4 text-center">No country matches "{search}".</p>
        ) : (
          <ul className="divide-y divide-coast/60">
            {matches.map(country => (
              <li key={country.id}>
                <button type="button" onClick={() => onPick(country)} className="flex min-h-[48px] w-full items-center gap-3 text-left active:bg-unvisited">
                  <Flag code={country.country_code} />
                  <span className="min-w-0 flex-1 truncate font-display font-semibold">{country.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
