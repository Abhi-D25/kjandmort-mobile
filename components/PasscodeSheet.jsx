'use client'

import { useCallback, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { clearSavedPasscode, getPasscodeHeaders, getSavedPasscode, savePasscode } from '@/lib/passcode'
import Sheet from './Sheet'
import { ErrorNote, Spinner, iconButton, inputClass, primaryButton } from './shared'

const WRONG_PASSPHRASE = 'That passphrase is not right. Check it and try again.'
const LOCKED_OUT = 'Too many wrong tries. Saving is locked for 15 minutes, then you can try again here.'

// Request headers only carry plain characters, so anything else cannot match
const isSendable = passcode => /^[\x20-\x7e]+$/.test(passcode)

// Sends writes with the shared passphrase. Asks for it when none is saved or
// the saved one is rejected, and remembers it after the first success.
// sendWrite resolves to the response body, or null if the user backs out.
export function usePasscodeGate() {
  const [prompt, setPrompt] = useState(null)

  const sendWrite = useCallback(async (url, { method, body }) => {
    const ask = (error, initialValue) => new Promise(resolve => {
      setPrompt({ error, initialValue, isBusy: false, onAnswer: resolve })
    })

    let passcode = getSavedPasscode()
    let problem = null
    try {
      for (;;) {
        if (!passcode || problem) {
          passcode = await ask(problem, passcode)
          if (passcode === null) return null
          setPrompt(current => ({ ...current, error: null, isBusy: true }))
        }
        if (!isSendable(passcode)) {
          problem = WRONG_PASSPHRASE
          continue
        }

        const response = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json', ...getPasscodeHeaders(passcode) },
          ...(body && { body: JSON.stringify(body) })
        }).catch(() => {
          throw new Error('Could not reach the server. Check your connection and try again.')
        })
        const result = await response.json().catch(() => ({}))

        if (response.ok) {
          savePasscode(passcode)
          return result
        }
        if (response.status === 401) {
          clearSavedPasscode()
          problem = WRONG_PASSPHRASE
        } else if (response.status === 429) {
          problem = LOCKED_OUT
        } else {
          throw new Error(result.error || 'Something went wrong. Please try again.')
        }
      }
    } finally {
      setPrompt(null)
    }
  }, [])

  return { sendWrite, passcodeSheet: prompt && <PasscodeSheet {...prompt} /> }
}

export default function PasscodeSheet({ error, initialValue, isBusy, onAnswer }) {
  const inputRef = useRef(null)
  const [passcode, setPasscode] = useState(initialValue || '')
  const [isVisible, setIsVisible] = useState(false)
  const [wasEmpty, setWasEmpty] = useState(false)

  const handleSubmit = event => {
    event.preventDefault()
    if (isBusy) return
    const answer = passcode.trim()
    setWasEmpty(!answer)
    if (answer) onAnswer(answer)
    else inputRef.current.focus()
  }

  const message = wasEmpty ? 'Enter the passphrase to save.' : error

  return (
    <Sheet title="Enter the passphrase" onClose={() => onAnswer(null)} initialFocusRef={inputRef}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4 overflow-y-auto px-4 pb-6">
        <p>Changes to the tour need the shared passphrase. This device will remember it after the first save.</p>
        <div className="space-y-2">
          <label htmlFor="passphrase" className="block text-action">Passphrase</label>
          <div className="relative">
            <input
              ref={inputRef}
              id="passphrase"
              type={isVisible ? 'text' : 'password'}
              value={passcode}
              onChange={event => { setPasscode(event.target.value); setWasEmpty(false) }}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={Boolean(message)}
              className={`${inputClass} pr-14`}
            />
            <button
              type="button"
              onClick={() => setIsVisible(visible => !visible)}
              aria-label={isVisible ? 'Hide passphrase' : 'Show passphrase'}
              className={`${iconButton} absolute right-1 top-0.5`}
            >
              {isVisible
                ? <EyeOff aria-hidden="true" className="h-5 w-5" />
                : <Eye aria-hidden="true" className="h-5 w-5" />}
            </button>
          </div>
          <ErrorNote>{message}</ErrorNote>
        </div>
        <button type="submit" disabled={isBusy} className={`${primaryButton} min-h-[48px] w-full`}>
          {isBusy && <Spinner />}
          {isBusy ? 'Checking' : 'Continue'}
        </button>
      </form>
    </Sheet>
  )
}
