'use client'

import { useState } from 'react'
import { normalizeItems } from '@/lib/items'
import Sheet from './Sheet'
import VisitForm, { draftToPayload, newDraft } from './VisitForm'

export default function EditVisitSheet({ visit, onSave, onClose }) {
  const [draft, setDraft] = useState(() => newDraft({
    restaurant_name: visit.restaurant_name || '',
    location: visit.location || '',
    country_id: visit.country_id,
    fusion_country_id: visit.fusion_country_id || null,
    visit_date: (visit.visit_date || '').slice(0, 10),
    rating: Number(visit.rating) || 0,
    items: normalizeItems(visit.items),
    items_devoured: visit.items_devoured || '',
    king_julien_favorite: visit.king_julien_favorite || '',
    mort_favorite: visit.mort_favorite || '',
    notes: visit.notes || '',
    // Sent back unchanged: update_visit overwrites every column it is given
    address: visit.address ?? null,
    place_id: visit.place_id ?? null,
    latitude: visit.latitude ?? null,
    longitude: visit.longitude ?? null,
    google_maps_uri: visit.google_maps_uri ?? null
  }))
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState(null)

  const save = async () => {
    setIsSaving(true)
    setError(null)
    try {
      await onSave(visit.id, draftToPayload(draft))
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Sheet title="Edit visit" onClose={onClose}>
      <VisitForm
        draft={draft}
        onChange={patch => setDraft(current => ({ ...current, ...patch }))}
        showPlaceFields
        // Some older visits have no date; do not force one just to fix a typo
        isDateRequired={Boolean(visit.visit_date)}
        submitLabel="Save changes"
        onSubmit={save}
        isSaving={isSaving}
        error={error}
      />
    </Sheet>
  )
}
