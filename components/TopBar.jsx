'use client'

import { Crown } from 'lucide-react'
import AccountMenu from './AccountMenu'
import { plural, visitsLabel } from './shared'

export default function TopBar({ visitedCountries, totalVisits, isLoading, isSignedIn, onSignIn, onSignOut }) {
  return (
    <header className="pointer-events-auto border-b border-coast bg-paper pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center justify-between gap-2 px-4 max-[339px]:px-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <Crown aria-hidden="true" className="h-5 w-5 shrink-0 fill-crown text-crown max-[359px]:hidden" />
          <AccountMenu isSignedIn={isSignedIn} onSignIn={onSignIn} onSignOut={onSignOut} />
          <h1 className="whitespace-nowrap font-display text-[17px] font-semibold leading-6 max-[339px]:text-[15px]">KJ &amp; Mort</h1>
        </div>
        {isLoading ? (
          <span role="status" aria-label="Loading totals" className="skeleton h-8 w-40 rounded-full" />
        ) : (
          <p className="shrink-0 whitespace-nowrap rounded-full border border-coast bg-white px-2.5 py-1.5 text-[13px] font-semibold leading-[18px] tabular-nums tracking-tight">
            {plural(visitedCountries, 'country', 'countries')} · {visitsLabel(totalVisits)}
          </p>
        )}
      </div>
    </header>
  )
}
