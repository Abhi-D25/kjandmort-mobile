'use client'

import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff } from 'lucide-react'
import Sheet from './Sheet'
import { ErrorNote, getJson, Spinner, iconButton, inputClass, primaryButton, textButton } from './shared'

const WRONG_PASSPHRASE = 'That passphrase is not right. Check it and try again.'
const LOCKED_OUT = 'Too many wrong tries. Signing in is locked for 15 minutes, then you can try again here.'
const UNREACHABLE = 'Could not reach the server. Check your connection and try again.'
const SOMETHING_WRONG = 'Something went wrong. Please try again.'

// The session itself is an HttpOnly cookie; the page only learns whether there
// is one. Checked once per load, then kept current by the hook below.
const sessionQuery = {
  queryKey: ['session'],
  queryFn: () => getJson('/api/session'),
  staleTime: Infinity,
  retry: false
}

// Resolves to { response, result }, and throws a readable error when offline
async function request(url, { method, body }) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) })
  }).catch(() => {
    throw new Error(UNREACHABLE)
  })
  return { response, result: await response.json().catch(() => ({})) }
}

// Signing in once per device, instead of a passphrase on every edit.
// - requireSignIn(action) runs the action, asking to sign in first if needed.
// - sendWrite resolves to the response body, or null if the user backs out of
//   signing in again after the session ended.
export function useSession() {
  const client = useQueryClient()
  const { data: session } = useQuery(sessionQuery)
  const [prompt, setPrompt] = useState(null)

  const setSignedIn = signedIn => client.setQueryData(sessionQuery.queryKey, { signedIn })

  // Resolves to true once signed in, or false if the sheet was closed
  const askToSignIn = () => new Promise(resolve => {
    setPrompt({
      onSignedIn: () => { setSignedIn(true); setPrompt(null); resolve(true) },
      onClose: () => { setPrompt(null); resolve(false) }
    })
  })

  // Runs the action within the tap when the answer is already known: iOS only
  // opens the keyboard for a field that is focused during a tap.
  const requireSignIn = async action => {
    // If the check fails, go ahead: the server still guards the write itself
    const { signedIn } = session || await client.fetchQuery(sessionQuery).catch(() => ({ signedIn: true }))
    if (signedIn || await askToSignIn()) action()
  }

  const sendWrite = async (url, options) => {
    const needsSignIn = ({ result }) => result.code === 'SIGN_IN_REQUIRED'

    let answer = await request(url, options)
    if (needsSignIn(answer)) {
      setSignedIn(false)
      if (!await askToSignIn()) return null
      answer = await request(url, options)
    }
    // Still signed out right after signing in: the browser dropped the cookie
    if (needsSignIn(answer)) {
      setSignedIn(false)
      throw new Error('This device did not stay signed in. Allow cookies for this site, then try again.')
    }
    if (!answer.response.ok) throw new Error(answer.result.error || SOMETHING_WRONG)
    return answer.result
  }

  const signOut = async () => {
    const { response } = await request('/api/session', { method: 'DELETE' })
    if (!response.ok) throw new Error(SOMETHING_WRONG)
    setSignedIn(false)
  }

  return {
    isSignedIn: Boolean(session?.signedIn),
    requireSignIn,
    sendWrite,
    signOut,
    signInSheet: prompt && <PasscodeSheet {...prompt} />
  }
}

export default function PasscodeSheet({ onSignedIn, onClose }) {
  const inputRef = useRef(null)
  const [passcode, setPasscode] = useState('')
  const [isVisible, setIsVisible] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [message, setMessage] = useState(null)

  const handleSubmit = async event => {
    event.preventDefault()
    if (isBusy) return
    const answer = passcode.trim()
    if (!answer) {
      setMessage('Enter the passphrase')
      inputRef.current.focus()
      return
    }

    setIsBusy(true)
    setMessage(null)
    try {
      const { response } = await request('/api/session', { method: 'POST', body: { passcode: answer } })
      if (response.ok) onSignedIn()
      else if (response.status === 401) setMessage(WRONG_PASSPHRASE)
      else if (response.status === 429) setMessage(LOCKED_OUT)
      else setMessage(SOMETHING_WRONG)
    } catch (error) {
      setMessage(error.message)
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <Sheet title="Sign in to edit" onClose={onClose} initialFocusRef={inputRef}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4 overflow-y-auto px-4 pb-6">
        <p>Changes to the tour need the shared passphrase. Sign in once and this device stays signed in for 90 days after you last use it.</p>
        <div className="space-y-2">
          <label htmlFor="passphrase" className="block text-action">Passphrase</label>
          <div className="relative">
            <input
              ref={inputRef}
              id="passphrase"
              type={isVisible ? 'text' : 'password'}
              value={passcode}
              onChange={event => { setPasscode(event.target.value); setMessage(null) }}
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
          {isBusy ? 'Checking' : 'Sign in'}
        </button>
      </form>
    </Sheet>
  )
}

// Self-contained, so it can move anywhere. Render it only when signed in.
export function SignOutButton({ onSignOut }) {
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState(null)

  const handleClick = async () => {
    setIsBusy(true)
    setError(null)
    try {
      await onSignOut()
    } catch (signOutError) {
      setError(signOutError.message)
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={handleClick} disabled={isBusy} className={`${textButton} shrink-0 text-meta`}>
        {isBusy ? 'Signing out' : 'Sign out'}
      </button>
      <ErrorNote>{error}</ErrorNote>
    </div>
  )
}
