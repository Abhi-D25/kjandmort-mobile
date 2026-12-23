'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { ITEM_CATEGORIES, normalizeItems } from '@/lib/items'
import { iconButton, inputClass } from './shared'

// Controlled input for categorized "what we ate" lists.
// value: { appetizers: [], entrees: [], drinks: [], dessert: [] }
export default function ItemsInput({ value, onChange }) {
  const items = normalizeItems(value)
  const [drafts, setDrafts] = useState({})

  const addItem = key => {
    const draft = (drafts[key] || '').trim()
    if (!draft) return
    onChange({ ...items, [key]: [...items[key], draft] })
    setDrafts(current => ({ ...current, [key]: '' }))
  }

  const removeItem = (key, index) => {
    onChange({ ...items, [key]: items[key].filter((_, itemIndex) => itemIndex !== index) })
  }

  return (
    <div className="space-y-3">
      {ITEM_CATEGORIES.map(({ key, label, emoji }) => (
        <div key={key} className="space-y-1">
          <label htmlFor={`items-${key}`} className="block text-meta font-semibold">
            <span aria-hidden="true">{emoji}</span> {label}
          </label>
          {items[key].length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {items[key].map((item, index) => (
                <li key={`${item}-${index}`} className="flex max-w-full items-center rounded-card bg-unvisited pl-3">
                  <span className="min-w-0 break-words text-meta">{item}</span>
                  <button type="button" onClick={() => removeItem(key, index)} aria-label={`Remove ${item}`} className={iconButton}>
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-1">
            <input
              id={`items-${key}`}
              value={drafts[key] || ''}
              onChange={event => setDrafts(current => ({ ...current, [key]: event.target.value }))}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                event.preventDefault()
                addItem(key)
              }}
              // Saving without tapping + must not lose the last dish
              onBlur={() => addItem(key)}
              placeholder="Add a dish or drink"
              autoComplete="off"
              enterKeyHint="done"
              className={inputClass}
            />
            <button type="button" onClick={() => addItem(key)} aria-label={`Add to ${label.toLowerCase()}`} className={iconButton}>
              <Plus aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
