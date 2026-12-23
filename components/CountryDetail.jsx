'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Cat, Crown, MapPin, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { formatVisitDate } from '@/lib/dates'
import { hasItems, ITEM_CATEGORIES } from '@/lib/items'
import { displayLocation } from '@/lib/places'
import {
  EmptyState, Flag, getJson, iconButton, prefersReducedMotion, primaryButton, secondaryButton, SkeletonRows, Stars, visitsLabel
} from './shared'

const menuItem = 'min-h-[44px] gap-3 px-3 text-action'

function describeMeal({ items, items_devoured }) {
  if (!hasItems(items)) return items_devoured
  return ITEM_CATEGORIES.flatMap(({ key }) => items[key] || []).join(', ')
}

function Pick({ icon: Icon, iconClass, label, dish }) {
  if (!dish) return null
  return (
    <p className="flex items-start gap-1.5 text-meta">
      <Icon aria-hidden="true" className={`mt-px h-4 w-4 shrink-0 ${iconClass}`} />
      <span className="min-w-0 break-words"><span className="font-semibold">{label}:</span> {dish}</span>
    </p>
  )
}

function VisitCard({ visit, isHighlighted, onEdit, onDelete }) {
  const cardRef = useRef(null)
  useEffect(() => {
    if (!isHighlighted) return
    cardRef.current.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [isHighlighted])

  const meal = describeMeal(visit)
  return (
    <li
      ref={cardRef}
      className={`scroll-mb-[calc(var(--sheet-hidden)+96px+env(safe-area-inset-bottom))] rounded-card border bg-white pb-3 pl-3 pr-1 pt-1 ${
        isHighlighted ? 'border-crown ring-1 ring-crown' : 'border-coast'
      }`}
    >
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 pt-2">
          <h3 className="break-words font-semibold">{visit.restaurant_name}</h3>
          <p className="break-words text-meta text-ink/70">
            {[displayLocation(visit), formatVisitDate(visit.visit_date)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger aria-label={`Options for ${visit.restaurant_name}`} className={iconButton}>
            <MoreHorizontal aria-hidden="true" className="h-5 w-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="rounded-card bg-white">
            <DropdownMenuItem onSelect={() => onEdit(visit)} className={menuItem}>
              <Pencil aria-hidden="true" /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onDelete(visit)} className={`${menuItem} text-danger focus:text-danger`}>
              <Trash2 aria-hidden="true" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="space-y-1.5 pr-2 pt-1 empty:hidden">
        <Stars rating={visit.rating} />
        {meal && <p className="line-clamp-2 break-words">{meal}</p>}
        <Pick icon={Crown} iconClass="fill-crown text-crown" label="KJ's pick" dish={visit.king_julien_favorite} />
        <Pick icon={Cat} iconClass="text-mort" label="Mort's pick" dish={visit.mort_favorite} />
        {visit.notes && <p className="line-clamp-2 break-words text-meta text-ink/70">{visit.notes}</p>}
      </div>
    </li>
  )
}

// country is the row from /api/aggregate; the visits load here
export default function CountryDetail({ country, highlightVisitId, onBack, onAdd, onFindNearby, onEdit, onDelete }) {
  const { country_code: code, name } = country
  const { data, isError, refetch } = useQuery({
    queryKey: ['country', code],
    queryFn: () => getJson(`/api/country/${encodeURIComponent(code)}`),
    staleTime: 30_000
  })

  // Newest first across primary and fusion visits, which arrive as two lists
  const visits = useMemo(
    () => [...(data?.restaurants || [])].sort((a, b) => (b.visit_date || '').localeCompare(a.visit_date || '')),
    [data]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div data-sheet-drag="" className="flex shrink-0 items-center gap-2 pb-2 pl-1 pr-4">
        <button type="button" onClick={onBack} aria-label="Back to all countries" className={iconButton}>
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <Flag code={code} className="text-3xl" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-xl font-semibold">{name}</h2>
          <p className="text-meta text-ink/70">{country.visit_count ? visitsLabel(country.visit_count) : 'Not yet visited'}</p>
        </div>
        <button type="button" onClick={onAdd} aria-label="Add a visit" className={`${secondaryButton} shrink-0 px-3`}>
          <Plus aria-hidden="true" className="h-4 w-4" /> Add
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--sheet-hidden)+96px+env(safe-area-inset-bottom))]">
        {!data && !isError && <SkeletonRows count={3} className="h-28" />}
        {!data && isError && (
          <div role="alert" className="space-y-3 py-6 text-center">
            <p>These visits did not load. Check your connection and try again.</p>
            <button type="button" onClick={() => refetch()} className={secondaryButton}>Try again</button>
          </div>
        )}
        {data && visits.length === 0 && (
          <EmptyState title={`${name} is still waiting`}>
            <p>No visits here yet. See what is close by.</p>
            <button type="button" onClick={() => onFindNearby(country)} className={primaryButton}>
              <MapPin aria-hidden="true" className="h-4 w-4" /> Find nearby
            </button>
          </EmptyState>
        )}
        {visits.length > 0 && (
          <ul className="space-y-3 pt-1">
            {visits.map(visit => (
              <VisitCard
                key={visit.id}
                visit={visit}
                isHighlighted={visit.id === highlightVisitId}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
