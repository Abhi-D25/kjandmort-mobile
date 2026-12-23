'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Cat, ChevronDown, Crown, NotebookPen, Star, UtensilsCrossed, X } from 'lucide-react'
import { formatVisitDate } from '@/lib/dates'
import { emptyItems, hasItems, ITEM_CATEGORIES } from '@/lib/items'
import CountryPicker from './CountryPicker'
import ItemsInput from './ItemsInput'
import {
  countriesQuery, ErrorNote, Flag, iconButton, inputClass, plural, primaryButton, Spinner, textButton, todayLocal
} from './shared'

export function newDraft(values) {
  return {
    restaurant_name: '',
    location: '', // Short form, e.g. "Orange, CA"
    address: null, // Full address, only known for places from Google
    country_id: null,
    fusion_country_id: null,
    visit_date: todayLocal(),
    rating: 0,
    items: emptyItems(),
    items_devoured: '',
    king_julien_favorite: '',
    mort_favorite: '',
    notes: '',
    ...values
  }
}

export function draftToPayload(draft) {
  return {
    ...draft,
    restaurant_name: draft.restaurant_name.trim(),
    location: draft.location.trim(),
    rating: draft.rating || null,
    items: hasItems(draft.items) ? draft.items : null,
    items_devoured: draft.items_devoured.trim(),
    king_julien_favorite: draft.king_julien_favorite.trim() || null,
    mort_favorite: draft.mort_favorite.trim() || null,
    notes: draft.notes.trim() || null,
    is_fusion: Boolean(draft.fusion_country_id)
  }
}

function findErrors(draft, isDateRequired) {
  const errors = {}
  if (!draft.restaurant_name.trim()) errors.restaurant_name = 'Add the restaurant name.'
  if (!draft.location.trim()) errors.location = 'Add a city or location.'
  if (!draft.country_id) errors.country_id = 'Pick the cuisine country.'
  if (!draft.visit_date && isDateRequired) errors.visit_date = 'Pick the date you went.'
  if (draft.visit_date > todayLocal()) errors.visit_date = 'That date is still in the future.'
  return errors
}

const fieldId = field => `visit-${field}`

function TextField({ field, label, error, ...inputProps }) {
  return (
    <div className="space-y-1">
      <label htmlFor={fieldId(field)} className="block text-action">{label}</label>
      <input
        id={fieldId(field)}
        aria-invalid={Boolean(error)}
        autoComplete="off"
        className={inputClass}
        {...inputProps}
      />
      <ErrorNote>{error}</ErrorNote>
    </div>
  )
}

function CountryChip({ id, country, onClick }) {
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      aria-label={country ? `${country.name}, change country` : 'Pick cuisine country'}
      className={`inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-full border bg-white px-3 text-action active:bg-unvisited ${
        country ? 'border-coast' : 'border-dashed border-ink'
      }`}
    >
      {country && <Flag code={country.country_code} className="text-xl" />}
      <span className="truncate">{country ? country.name : 'Pick cuisine country'}</span>
      <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" />
    </button>
  )
}

function OptionalRow({ id, icon: Icon, iconClass = '', label, summary, error, children }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <div>
      <button
        type="button"
        id={id}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
        className="flex min-h-[48px] w-full items-center gap-3 px-3 text-left"
      >
        <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${iconClass}`} />
        <span className="shrink-0 text-action">{label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-meta text-ink/70">{summary}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && <div className="fade-in px-3 pb-3">{children}</div>}
      {error && <div className="px-3 pb-3"><ErrorNote>{error}</ErrorNote></div>}
    </div>
  )
}

function StarPicker({ value, onChange }) {
  return (
    <div role="group" aria-label="Stars" className="flex">
      {[1, 2, 3, 4, 5].map(star => (
        <button
          key={star}
          type="button"
          // Tapping the current rating again clears it
          onClick={() => onChange(star === value ? 0 : star)}
          aria-label={plural(star, 'star', 'stars')}
          aria-pressed={star === value}
          className={iconButton}
        >
          <Star aria-hidden="true" className={`h-7 w-7 ${star <= value ? 'fill-crown text-crown' : 'fill-white text-ink/50'}`} />
        </button>
      ))}
    </div>
  )
}

// The visit fields shared by adding and editing. Errors stay hidden until a
// field was touched or the form was submitted. children render at the top.
export default function VisitForm({
  draft, onChange, showPlaceFields, isDateRequired = true, submitLabel, onSubmit, isSaving, error, children
}) {
  const { data: countries = [] } = useQuery(countriesQuery)
  const [touched, setTouched] = useState({})
  const [picking, setPicking] = useState(null)
  // Older visits hold one line of free text instead of lists
  const [hasLegacyMeal] = useState(Boolean(draft.items_devoured))

  const errors = findErrors(draft, isDateRequired)
  const touch = field => setTouched(current => ({ ...current, [field]: true }))
  const errorFor = field => touched[field] ? errors[field] : null
  const bindInput = field => ({
    value: draft[field],
    onChange: event => onChange({ [field]: event.target.value })
  })
  const bindPlace = field => ({
    field, ...bindInput(field), error: errorFor(field), onBlur: () => touch(field)
  })

  const countryById = id => countries.find(country => country.id === id)
  const fusionCountry = countryById(draft.fusion_country_id)
  const dishCount = ITEM_CATEGORIES.reduce((total, { key }) => total + draft.items[key].length, 0)

  const handlePick = country => {
    if (picking === 'fusion') {
      onChange({ fusion_country_id: country.id })
    } else {
      onChange({
        country_id: country.id,
        ...(country.id === draft.fusion_country_id && { fusion_country_id: null })
      })
    }
    setPicking(null)
  }

  const handleSubmit = event => {
    event.preventDefault()
    if (isSaving) return
    const invalid = Object.keys(errors)
    if (invalid.length > 0) {
      setTouched(Object.fromEntries(invalid.map(field => [field, true])))
      document.getElementById(fieldId(invalid[0]))?.focus()
      return
    }
    onSubmit()
  }

  return (
    <>
      {picking && (
        <CountryPicker
          label={picking === 'fusion' ? 'Second country' : 'Cuisine country'}
          excludeId={picking === 'fusion' ? draft.country_id : null}
          onPick={handlePick}
          onCancel={() => { setPicking(null); if (picking === 'country') touch('country_id') }}
        />
      )}

      {/* Hidden rather than unmounted, so open rows survive the picker */}
      <form onSubmit={handleSubmit} noValidate hidden={Boolean(picking)} className={picking ? '' : 'flex min-h-0 flex-1 flex-col'}>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-4">
          {children}

          {showPlaceFields && (
            <TextField label="Restaurant name" maxLength={200} {...bindPlace('restaurant_name')} />
          )}

          <div className="space-y-1">
            <p className="text-action">Cuisine country</p>
            <div className="flex flex-wrap items-center gap-2">
              <CountryChip
                id={fieldId('country_id')}
                country={countryById(draft.country_id)}
                onClick={() => setPicking('country')}
              />
              {fusionCountry ? (
                <span className="flex max-w-full items-center">
                  <CountryChip country={fusionCountry} onClick={() => setPicking('fusion')} />
                  <button type="button" onClick={() => onChange({ fusion_country_id: null })} aria-label={`Remove ${fusionCountry.name}`} className={iconButton}>
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => setPicking('fusion')} className={textButton}>+ Fusion</button>
              )}
            </div>
            <ErrorNote>{errorFor('country_id')}</ErrorNote>
          </div>

          {showPlaceFields && (
            <TextField label="City or location" maxLength={300} {...bindPlace('location')} />
          )}

          <div className="divide-y divide-coast/60 rounded-card border border-coast bg-white">
            <OptionalRow
              id={fieldId('visit_date')}
              icon={CalendarDays}
              label="Date"
              summary={draft.visit_date === todayLocal() ? 'Today' : formatVisitDate(draft.visit_date)}
              error={errorFor('visit_date')}
            >
              <input
                type="date"
                aria-label="Visit date"
                max={todayLocal()}
                value={draft.visit_date}
                onChange={event => onChange({ visit_date: event.target.value })}
                onBlur={() => touch('visit_date')}
                className={`${inputClass} min-w-0 appearance-none`}
              />
            </OptionalRow>

            <OptionalRow icon={Star} label="Stars" summary={draft.rating ? `${draft.rating} of 5` : 'Optional'}>
              <StarPicker value={draft.rating} onChange={rating => onChange({ rating })} />
            </OptionalRow>

            <OptionalRow
              icon={UtensilsCrossed}
              label="What we ate"
              summary={dishCount ? plural(dishCount, 'item', 'items') : draft.items_devoured || 'Optional'}
            >
              {hasLegacyMeal && (
                <textarea
                  aria-label="What we ate, in your words"
                  rows={2}
                  {...bindInput('items_devoured')}
                  className={`${inputClass} mb-3 py-3`}
                />
              )}
              <ItemsInput value={draft.items} onChange={items => onChange({ items })} />
            </OptionalRow>

            <OptionalRow icon={Crown} iconClass="fill-crown text-crown" label="KJ's pick" summary={draft.king_julien_favorite || 'Optional'}>
              <input aria-label="KJ's pick" placeholder="KJ's favorite dish" autoComplete="off" {...bindInput('king_julien_favorite')} className={inputClass} />
            </OptionalRow>

            <OptionalRow icon={Cat} iconClass="text-mort" label="Mort's pick" summary={draft.mort_favorite || 'Optional'}>
              <input aria-label="Mort's pick" placeholder="Mort's favorite dish" autoComplete="off" {...bindInput('mort_favorite')} className={inputClass} />
            </OptionalRow>

            <OptionalRow icon={NotebookPen} label="Notes" summary={draft.notes || 'Optional'}>
              <textarea aria-label="Notes" rows={3} {...bindInput('notes')} className={`${inputClass} py-3`} />
            </OptionalRow>
          </div>
        </div>

        <div className="shrink-0 space-y-2 border-t border-coast bg-paper px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3">
          <ErrorNote>{error}</ErrorNote>
          <button type="submit" disabled={isSaving} className={`${primaryButton} min-h-[48px] w-full`}>
            {isSaving && <Spinner />}
            {isSaving ? 'Saving' : submitLabel}
          </button>
        </div>
      </form>
    </>
  )
}
