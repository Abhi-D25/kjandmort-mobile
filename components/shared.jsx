'use client'

import { Loader2, Star } from 'lucide-react'

export const UNVISITED_FILL = '#ECE7DF'
export const HEAT_RAMP = ['#FDE7C8', '#F4B860', '#E88A2E', '#C9601C', '#8E3B12']

export function heatFill(visitCount) {
  return visitCount > 0 ? HEAT_RAMP[Math.min(visitCount, HEAT_RAMP.length) - 1] : UNVISITED_FILL
}

export function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`
}

export const visitsLabel = count => plural(count, 'visit', 'visits')

// Today in the device's timezone. toISOString() would give the UTC day, which
// is already tomorrow on a US evening.
export function todayLocal() {
  const now = new Date()
  const pad = number => String(number).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export async function getJson(url, options) {
  const response = await fetch(url, options)
  if (!response.ok) throw new Error(`Request failed: ${response.status}`)
  return response.json()
}

// Countries with the ids that saves need; /api/aggregate does not return ids
export const countriesQuery = {
  queryKey: ['countries'],
  queryFn: () => getJson('/api/countries'),
  staleTime: 5 * 60_000
}

export function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const button =
  'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 text-action transition-colors disabled:opacity-50'

export const primaryButton = `${button} rounded-card bg-crown px-4 text-ink active:bg-[#D39312]`
export const secondaryButton = `${button} rounded-card border border-coast bg-white px-4 text-ink active:bg-unvisited`
export const textButton = `${button} rounded-card px-2 text-ink underline underline-offset-4`
export const iconButton = `${button} shrink-0 rounded-full text-ink active:bg-unvisited`

// 16px text keeps iOS from zooming into the field on focus
export const inputClass =
  'min-h-[48px] w-full rounded-card border border-coast bg-white px-3 text-body text-ink placeholder:text-ink/60 focus:border-ink focus:outline-none focus:ring-1 focus:ring-ink'

// The live table has held a few ISO alpha-3 codes; flags need alpha-2.
const ALPHA2 = { FRA: 'FR', IND: 'IN', ITA: 'IT', JPN: 'JP', MEX: 'MX', THA: 'TH' }

export function toAlpha2(code) {
  const upper = String(code || '').toUpperCase()
  return ALPHA2[upper] || upper
}

export function Flag({ code, className = 'text-2xl' }) {
  const alpha2 = toAlpha2(code)
  const emoji = /^[A-Z]{2}$/.test(alpha2)
    ? String.fromCodePoint(...[...alpha2].map(letter => 0x1f1a5 + letter.charCodeAt(0)))
    : '🏳️'
  return <span aria-hidden="true" className={`shrink-0 leading-none ${className}`}>{emoji}</span>
}

export function Stars({ rating }) {
  const value = Number(rating) || 0
  if (value <= 0) return null
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map(star => (
        <Star
          key={star}
          aria-hidden="true"
          className={`h-4 w-4 ${star <= Math.round(value) ? 'fill-crown text-crown' : 'fill-unvisited text-coast'}`}
        />
      ))}
    </span>
  )
}

export function Spinner() {
  return <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
}

export function ErrorNote({ children }) {
  if (!children) return null
  return <p role="alert" className="text-meta text-danger">{children}</p>
}

export function EmptyState({ title, children }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-6 text-center">
      <img src="/landing-hero.webp" alt="King Julien and Mort hugging on top of the globe" className="h-36 w-36 rounded-sheet object-cover" />
      <h3 className="font-display text-xl font-semibold">{title}</h3>
      {children}
    </div>
  )
}

export function SkeletonRows({ count = 6, className = 'h-14' }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-2">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={`skeleton rounded-card ${className}`} />
      ))}
    </div>
  )
}
