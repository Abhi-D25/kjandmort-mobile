'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { normalizeCountryName } from '@/lib/country-codes'
import { formatVisitDate } from '@/lib/dates'
import { createSessionToken, findDuplicateRestaurant, preferStoredName } from '@/lib/places'
import SearchField from './SearchField'
import Sheet from './Sheet'
import VisitForm, { draftToPayload, newDraft } from './VisitForm'
import {
  countriesQuery, ErrorNote, getJson, primaryButton, secondaryButton, SkeletonRows, Spinner, textButton
} from './shared'

const DEBOUNCE_MS = 300
const MIN_QUERY_LENGTH = 2
const NEARBY_RADIUS_METERS = 50000

const nearby = (latitude, longitude) => ({ center: { latitude, longitude }, radius: NEARBY_RADIUS_METERS })

// "Find nearby" may ask for the location. A plain search only uses it when it
// was already allowed, so opening the sheet never triggers a system prompt.
async function getDeviceBias(mayAsk) {
  if (!navigator.geolocation) return null
  if (!mayAsk) {
    const permission = await navigator.permissions?.query({ name: 'geolocation' }).catch(() => null)
    if (permission?.state !== 'granted') return null
  }
  return new Promise(resolve => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(nearby(coords.latitude, coords.longitude)),
      () => resolve(null),
      { maximumAge: 10 * 60_000, timeout: 8000 }
    )
  })
}

export default function AddVisitSheet({ initialQuery = '', fallbackBias, restaurants, onSave, onViewVisit, onClose }) {
  const queryClient = useQueryClient()
  const inputRef = useRef(null)
  const sessionTokenRef = useRef(null)

  const [step, setStep] = useState('search')
  const [query, setQuery] = useState(initialQuery)
  const [attempt, setAttempt] = useState(0)
  const [bias, setBias] = useState(fallbackBias)
  const [results, setResults] = useState({ status: 'idle', suggestions: [] })
  const [openingId, setOpeningId] = useState(null)
  const [openError, setOpenError] = useState(null)

  const [place, setPlace] = useState(null)
  const [enteredDraft, setDraft] = useState(null)
  const [isNameEdited, setIsNameEdited] = useState(false)
  const [isEditingPlace, setIsEditingPlace] = useState(false)
  const [isRepeatVisit, setIsRepeatVisit] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  // Load the countries early so a tapped result can show its flag right away
  useEffect(() => { queryClient.prefetchQuery(countriesQuery) }, [queryClient])

  useEffect(() => {
    let cancelled = false
    getDeviceBias(Boolean(initialQuery)).then(deviceBias => {
      if (deviceBias && !cancelled) setBias(deviceBias)
    })
    return () => { cancelled = true }
  }, [initialQuery])

  useEffect(() => {
    const input = query.trim()
    if (input.length < MIN_QUERY_LENGTH) {
      setResults({ status: 'idle', suggestions: [] })
      return
    }
    const controller = new AbortController()
    setResults(current => ({ ...current, status: 'loading' }))
    const timer = setTimeout(async () => {
      sessionTokenRef.current ||= createSessionToken()
      try {
        const { suggestions } = await getJson('/api/places/autocomplete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input, sessionToken: sessionTokenRef.current, locationBias: bias || undefined }),
          signal: controller.signal
        })
        if (!controller.signal.aborted) setResults({ status: 'done', suggestions })
      } catch {
        if (!controller.signal.aborted) setResults({ status: 'error', suggestions: [] })
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, bias, attempt])

  const duplicate = useMemo(() => place && findDuplicateRestaurant(restaurants, {
    place_id: place.place_id,
    restaurant_name: place.name,
    short_location: place.short_location,
    address: place.address,
    latitude: place.latitude,
    longitude: place.longitude
  }), [place, restaurants])

  // Worked out here instead of saved in the draft, because the visits may still
  // be loading when a place is picked
  const draft = place && !isNameEdited
    ? { ...enteredDraft, restaurant_name: preferStoredName(enteredDraft.restaurant_name, duplicate) }
    : enteredDraft

  const updateDraft = patch => {
    if ('restaurant_name' in patch) setIsNameEdited(true)
    setDraft(current => ({ ...current, ...patch }))
  }

  const startForm = (nextStep, nextPlace, values) => {
    setPlace(nextPlace)
    setDraft(newDraft(values))
    setIsNameEdited(false)
    setIsEditingPlace(nextStep === 'manual' || !values.restaurant_name || !values.location)
    setIsRepeatVisit(false)
    setSaveError(null)
    setStep(nextStep)
  }

  const openSuggestion = async ({ placeId }) => {
    setOpeningId(placeId)
    setOpenError(null)
    const params = new URLSearchParams({ placeId })
    if (sessionTokenRef.current) params.set('sessionToken', sessionTokenRef.current)
    // The details call ends the billing session, so the next search starts anew
    sessionTokenRef.current = null
    try {
      const [details, countries] = await Promise.all([
        getJson(`/api/places/details?${params}`),
        queryClient.ensureQueryData(countriesQuery).catch(() => [])
      ])
      // The country comes from the cuisine only, never from the address
      const cuisineCountry = details.cuisine_country && countries.find(country =>
        normalizeCountryName(country.name) === normalizeCountryName(details.cuisine_country))
      startForm('confirm', details, {
        restaurant_name: details.name,
        location: details.short_location || details.address,
        address: details.address || null,
        country_id: cuisineCountry?.id || null,
        place_id: details.place_id,
        latitude: details.latitude,
        longitude: details.longitude,
        google_maps_uri: details.google_maps_uri
      })
    } catch {
      setOpenError('That place did not open. Tap it again, or add it by hand.')
    } finally {
      setOpeningId(null)
    }
  }

  const addByHand = () => {
    // "Japan restaurant" from Find nearby is a search, not a name
    startForm('manual', null, { restaurant_name: query === initialQuery ? '' : query.trim() })
  }

  const confirmRepeatVisit = () => {
    if (!draft.country_id) updateDraft({ country_id: duplicate.restaurant.country_id })
    setIsRepeatVisit(true)
  }

  const save = async () => {
    setIsSaving(true)
    setSaveError(null)
    try {
      await onSave(draftToPayload(draft))
    } catch (error) {
      setSaveError(error.message)
    } finally {
      setIsSaving(false)
    }
  }

  const { status, suggestions } = results
  const placeCard = place && (
    <div className="flex items-start gap-2 rounded-card border border-coast bg-white py-1 pl-3 pr-1">
      <div className="min-w-0 flex-1 py-2">
        <h3 className="break-words font-semibold">{draft.restaurant_name}</h3>
        <p className="break-words text-meta text-ink/70">{place.address || draft.location}</p>
      </div>
      <button type="button" onClick={() => setIsEditingPlace(true)} aria-label="Edit name and location" className={textButton}>Edit</button>
    </div>
  )

  return (
    <Sheet
      title={step === 'manual' ? 'Add by hand' : 'Add a visit'}
      onClose={onClose}
      onBack={step === 'search' ? null : () => setStep('search')}
      initialFocusRef={inputRef}
    >
      {step === 'search' && (
        <>
          <div className="mx-4 mb-2 flex shrink-0">
            <SearchField
              ref={inputRef}
              label="Search for a restaurant"
              value={query}
              onChange={value => { setQuery(value); setOpenError(null) }}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
            <ErrorNote>{openError}</ErrorNote>

            {status === 'idle' && (
              <p className="py-3 text-ink/70">Type the restaurant name. Add the city if the name is common.</p>
            )}
            {status === 'loading' && suggestions.length === 0 && <SkeletonRows count={4} />}
            {status === 'error' && (
              <div className="space-y-3 py-3">
                <p role="alert">Restaurant search is not responding.</p>
                <button type="button" onClick={() => setAttempt(count => count + 1)} className={secondaryButton}>Try again</button>
              </div>
            )}
            {status === 'done' && suggestions.length === 0 && (
              <p role="status" className="py-3">No restaurants found for "{query.trim()}". Try adding the city.</p>
            )}

            {suggestions.length > 0 && (
              <ul className="divide-y divide-coast/60">
                {suggestions.map(suggestion => (
                  <li key={suggestion.placeId} className="fade-in">
                    <button
                      type="button"
                      disabled={Boolean(openingId)}
                      onClick={() => openSuggestion(suggestion)}
                      className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left active:bg-unvisited"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{suggestion.mainText}</span>
                        <span className="block truncate text-meta text-ink/70">{suggestion.secondaryText}</span>
                      </span>
                      {openingId === suggestion.placeId ? <Spinner /> : suggestion.cuisineLabel && (
                        <span className="shrink-0 rounded-full bg-unvisited px-2.5 py-1 text-meta">{suggestion.cuisineLabel}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button type="button" onClick={addByHand} className={`${textButton} -ml-2 mt-2`}>
              Can't find it? Add by hand
            </button>
          </div>
        </>
      )}

      {step !== 'search' && duplicate && !isRepeatVisit && (
        <div className="space-y-4 overflow-y-auto px-4 pb-6">
          <div className="rounded-card border border-coast bg-white px-3 py-3">
            <h3 className="break-words font-semibold">{draft.restaurant_name}</h3>
            <p className="break-words text-meta text-ink/70">{place.address}</p>
          </div>
          <section role="status" className="space-y-3 rounded-card border border-crown bg-[#FDE7C8] p-3">
            <p>
              You've been here.
              {duplicate.lastVisitDate && ` Last visit ${formatVisitDate(duplicate.lastVisitDate)}.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={confirmRepeatVisit} className={primaryButton}>Add another visit</button>
              <button type="button" onClick={() => onViewVisit(duplicate.restaurant)} className={secondaryButton}>View visit</button>
            </div>
          </section>
        </div>
      )}

      {step !== 'search' && (!duplicate || isRepeatVisit) && (
        <VisitForm
          draft={draft}
          onChange={updateDraft}
          showPlaceFields={isEditingPlace}
          submitLabel="Save visit"
          onSubmit={save}
          isSaving={isSaving}
          error={saveError}
        >
          {!isEditingPlace && placeCard}
        </VisitForm>
      )}
    </Sheet>
  )
}
