'use client'

import { forwardRef, useImperativeHandle, useRef } from 'react'
import { Search, X } from 'lucide-react'
import { iconButton, inputClass } from './shared'

// Search input with a full-size clear button. The browser's own clear button is
// too small to tap and is hidden in globals.css.
const SearchField = forwardRef(function SearchField({ label, value, onChange, ...inputProps }, ref) {
  const inputRef = useRef(null)
  useImperativeHandle(ref, () => inputRef.current)

  const clear = () => {
    onChange('')
    inputRef.current.focus()
  }

  return (
    <div className="relative min-w-0 flex-1">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-ink/60" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={event => onChange(event.target.value)}
        maxLength={200}
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="search"
        className={`${inputClass} pl-10 ${value ? 'pr-12' : ''}`}
        {...inputProps}
      />
      {value && (
        <button type="button" onClick={clear} aria-label="Clear search" className={`${iconButton} absolute right-0.5 top-0.5`}>
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      )}
    </div>
  )
})

export default SearchField
