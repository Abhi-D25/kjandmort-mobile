'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { LocateFixed, Plus } from 'lucide-react'
import AddVisitSheet from '@/components/AddVisitSheet'
import BottomSheet from '@/components/BottomSheet'
import BrowseList from '@/components/BrowseList'
import CountryDetail from '@/components/CountryDetail'
import DeleteConfirmModal from '@/components/DeleteConfirmModal'
import EditVisitSheet from '@/components/EditVisitSheet'
import InstallPrompt from '@/components/InstallPrompt'
import Legend from '@/components/Legend'
import MapView from '@/components/MapView'
import { useSession } from '@/components/PasscodeSheet'
import TopBar from '@/components/TopBar'
import { countriesQuery, getJson, secondaryButton } from '@/components/shared'
import { invalidateVisitData } from '@/lib/query-keys'

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 30_000 } }
})

const NONE = []

// Beyond this the viewport says nothing useful about where the user is
const MAX_BIAS_RADIUS_METERS = 1_500_000

// Where to look for restaurants when the device location is unavailable. The
// latest visit beats the map: the map shows cuisine countries, and looking at
// Japan does not mean eating there.
function getFallbackBias(restaurants, viewport) {
  const latest = restaurants
    .filter(({ latitude, longitude }) => latitude != null && longitude != null)
    .sort((a, b) => (b.visit_date || '').localeCompare(a.visit_date || ''))[0]
  if (latest) {
    return { center: { latitude: Number(latest.latitude), longitude: Number(latest.longitude) }, radius: 50000 }
  }
  if (!viewport || viewport.radius > MAX_BIAS_RADIUS_METERS) return null
  return { center: { latitude: viewport.lat, longitude: viewport.lng }, radius: viewport.radius }
}

function CuisineTour() {
  const client = useQueryClient()
  const mapRef = useRef(null)
  const sheetRef = useRef(null)
  const viewportRef = useRef(null)
  const [snap, setSnap] = useState('peek')
  // 'visited' or 'unvisited', or null while the list shows search results
  const [browseTab, setBrowseTab] = useState('visited')
  const [isMapMoved, setIsMapMoved] = useState(false)
  // { code, visitId } of the open country, with an optional visit to point out
  const [selected, setSelected] = useState(null)
  // { type: 'add', query } | { type: 'edit' | 'delete', visit }
  const [dialog, setDialog] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const { isSignedIn, requireSignIn, sendWrite, signIn, signOut, signInSheet } = useSession()

  // One-time cleanup: older versions kept the passphrase on the device
  useEffect(() => {
    try {
      localStorage.removeItem('kjmort_edit_passcode')
    } catch {
      // Storage is blocked, so there is nothing to remove
    }
  }, [])

  const aggregate = useQuery({ queryKey: ['countries-aggregate'], queryFn: () => getJson('/api/aggregate') })
  const restaurantsIndex = useQuery({
    queryKey: ['restaurants-index'],
    queryFn: () => getJson('/api/restaurants-index')
  })
  const restaurants = restaurantsIndex.data || NONE
  const countries = aggregate.data || NONE
  const visitedCount = countries.filter(country => country.visit_count > 0).length
  // One index row per visit. Country counts add up to more, because a fusion
  // visit counts for both of its countries.
  const totalVisits = restaurantsIndex.data
    ? restaurants.length
    : countries.reduce((total, country) => total + (country.visit_count || 0), 0)
  const selectedCountry = selected && countries.find(country => country.country_code === selected.code)

  // Every row in Not yet has its own button, and the + would cover them
  const showAddButton = Boolean(selectedCountry) || snap === 'peek' || browseTab !== 'unvisited'

  // Opens at Half: Full would leave only a sliver of map to show the country in
  const openCountry = (code, visitId = null) => {
    setSelected({ code, visitId })
    setSnap('half')
    mapRef.current?.focusCountry(code, { sheetHeight: sheetRef.current.getSnapHeight('half') })
  }

  // Every way into editing goes through here, so viewing never asks to sign in
  const openDialog = nextDialog => requireSignIn(() => {
    setAnnouncement('')
    setDialog(nextDialog)
  })
  const openAdd = (query = '') => openDialog({
    type: 'add',
    query,
    bias: getFallbackBias(restaurants, viewportRef.current)
  })
  const findNearby = country => openAdd(`${country.name} restaurant`)
  const closeDialog = () => setDialog(null)

  // From the menu there is nothing to open next: just stay in view mode
  const handleSignIn = async () => {
    setAnnouncement('')
    if (await signIn()) setAnnouncement('Signed in.')
  }

  const handleSignOut = async () => {
    await signOut()
    closeDialog()
    setAnnouncement('Signed out.')
  }

  const handleBackgroundTap = () => {
    setSelected(null)
    setSnap('peek')
  }

  const handleViewportChange = useCallback(viewport => { viewportRef.current = viewport }, [])

  const addVisit = async payload => {
    const result = await sendWrite('/api/visit', { method: 'POST', body: payload })
    if (!result) return

    // Count the visit right away so the fill steps up as the map arrives
    const allCountries = client.getQueryData(countriesQuery.queryKey) || NONE
    const codeOf = id => id && allCountries.find(country => country.id === id)?.country_code
    const code = codeOf(payload.country_id)
    const codes = [code, codeOf(payload.fusion_country_id)].filter(Boolean)
    client.setQueryData(['countries-aggregate'], current => current?.map(country => (
      codes.includes(country.country_code)
        ? { ...country, visit_count: (country.visit_count || 0) + 1 }
        : country
    )))
    invalidateVisitData(client)

    closeDialog()
    setSelected(null)
    setSnap('peek')
    setAnnouncement(`Saved ${payload.restaurant_name}.`)
    navigator.vibrate?.(15)
    if (code) mapRef.current?.focusCountry(code, { pulse: true })
  }

  const updateVisit = async (id, payload) => {
    const result = await sendWrite(`/api/visit/${id}`, { method: 'PUT', body: payload })
    if (!result) return
    invalidateVisitData(client)
    closeDialog()
    setAnnouncement(`Updated ${payload.restaurant_name}.`)
  }

  const deleteVisit = async id => {
    const result = await sendWrite(`/api/visit/${id}`, { method: 'DELETE' })
    if (!result) return
    invalidateVisitData(client)
    closeDialog()
    setAnnouncement('Visit deleted.')
  }

  return (
    <main className="fixed inset-0 overflow-hidden">
      <MapView
        ref={mapRef}
        countries={countries}
        isLoading={aggregate.isPending}
        selectedCode={selected?.code}
        onCountryTap={code => openCountry(code)}
        onBackgroundTap={handleBackgroundTap}
        onMovedChange={setIsMapMoved}
        onViewportChange={handleViewportChange}
      />

      {/* Above the sheet, so the account menu is not covered at Full */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40">
        <TopBar
          visitedCountries={visitedCount}
          totalVisits={totalVisits}
          isLoading={!aggregate.data || restaurantsIndex.isPending}
          isSignedIn={isSignedIn}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
        />
      </div>
      {/* Starts below the 57px top bar */}
      <div className="pointer-events-none fixed inset-x-0 top-[calc(57px+env(safe-area-inset-top))] z-20 flex flex-col items-start gap-2 px-4 pt-2 [&>aside]:w-full">
        <InstallPrompt />
        {isMapMoved && snap !== 'full' && (
          <button
            type="button"
            onClick={() => mapRef.current?.resetView()}
            className={`${secondaryButton} fade-in pointer-events-auto rounded-full shadow-sm`}
          >
            <LocateFixed aria-hidden="true" className="h-4 w-4" /> Reset view
          </button>
        )}
      </div>

      <BottomSheet
        ref={sheetRef}
        snap={snap}
        onSnapChange={setSnap}
        header={!selectedCountry && (
          <span className="block font-display text-xl font-semibold">
            {aggregate.data ? `${visitedCount} of ${countries.length} countries` : 'The world cuisine tour'}
          </span>
        )}
        peekContent={!selectedCountry && (
          // Padded so the list starts below the edge of the screen at Peek
          <div className="pb-[calc(24px+env(safe-area-inset-bottom))]"><Legend /></div>
        )}
        floatingAction={showAddButton && (
          <button
            type="button"
            onClick={() => openAdd()}
            aria-label="Add a visit"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-crown text-ink shadow-lg active:bg-[#D39312]"
          >
            <Plus aria-hidden="true" className="h-7 w-7" />
          </button>
        )}
      >
        {selectedCountry && (
          <CountryDetail
            key={selectedCountry.country_code}
            country={selectedCountry}
            highlightVisitId={selected.visitId}
            onBack={() => setSelected(null)}
            onAdd={() => openAdd()}
            onFindNearby={findNearby}
            onEdit={visit => openDialog({ type: 'edit', visit })}
            onDelete={visit => openDialog({ type: 'delete', visit })}
          />
        )}
        {/* Stays mounted under a country, so Back keeps the search and scroll.
            Inert at Peek, where it is below the edge of the screen. */}
        <div
          inert={snap === 'peek' ? '' : undefined}
          className={selectedCountry ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}
        >
          <BrowseList
            countries={countries}
            restaurants={restaurants}
            isLoading={aggregate.isPending}
            isError={!aggregate.data && aggregate.isError}
            onRetry={() => aggregate.refetch()}
            onSearchFocus={() => setSnap('full')}
            onSelectCountry={code => openCountry(code)}
            onSelectRestaurant={visit => openCountry(visit.country_code, visit.id)}
            onFindNearby={findNearby}
            onAdd={() => openAdd()}
            onTabChange={setBrowseTab}
          />
        </div>
      </BottomSheet>

      {dialog?.type === 'add' && (
        <AddVisitSheet
          initialQuery={dialog.query}
          fallbackBias={dialog.bias}
          restaurants={restaurants}
          onSave={addVisit}
          onViewVisit={visit => { closeDialog(); openCountry(visit.country_code, visit.id) }}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'edit' && (
        <EditVisitSheet visit={dialog.visit} onSave={updateVisit} onClose={closeDialog} />
      )}
      {dialog?.type === 'delete' && (
        <DeleteConfirmModal visit={dialog.visit} onDelete={deleteVisit} onClose={closeDialog} />
      )}
      {signInSheet}

      <p role="status" className="sr-only">{announcement}</p>
    </main>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <CuisineTour />
    </QueryClientProvider>
  )
}
