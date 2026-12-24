'use client'

import { useEffect, useRef, useState } from 'react'
import { ErrorNote } from './shared'

const popover = 'fade-in absolute left-0 top-full mt-2 z-10 w-max min-w-[208px] max-w-[260px] rounded-card border border-coast bg-white shadow-[0_8px_24px_rgba(22,24,29,0.16)]'

// The avatar in the header, and the menu under it. Everything here also works
// signed out, so signing in never has to start from an edit.
export default function AccountMenu({ isSignedIn, onSignIn, onSignOut }) {
  const buttonRef = useRef(null)
  const menuRef = useRef(null)
  const [isOpen, setIsOpen] = useState(false)
  const [error, setError] = useState(null)

  const getItems = () => [...menuRef.current.querySelectorAll('[role="menuitem"]')]

  useEffect(() => {
    if (isOpen) getItems()[0].focus()
  }, [isOpen])

  const close = () => {
    buttonRef.current.focus()
    setIsOpen(false)
  }

  const toggle = () => {
    setError(null)
    setIsOpen(open => !open)
  }

  const signIn = async () => {
    close()
    await onSignIn()
    // The sheet drops focus as it closes, so hand it back once it is gone
    setTimeout(() => buttonRef.current?.focus())
  }

  const signOut = async () => {
    close()
    try {
      await onSignOut()
    } catch (signOutError) {
      setError(signOutError.message)
    }
  }

  const handleKeyDown = event => {
    // Tab moves on from the avatar, as if the menu had not been there
    if (event.key === 'Tab') return close()
    if (event.key === 'Escape') {
      event.preventDefault()
      return close()
    }
    const items = getItems()
    const index = items.indexOf(document.activeElement)
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    items[next].focus()
  }

  const itemProps = {
    type: 'button',
    role: 'menuitem',
    tabIndex: -1,
    className: 'flex min-h-[44px] w-full items-center px-4 text-left text-action active:bg-unvisited'
  }

  return (
    <div className="relative shrink-0">
      {/* Takes the tap outside, so closing the menu never also opens a country */}
      {isOpen && <div aria-hidden="true" onClick={close} className="fixed inset-0" />}

      {/* A 44px target around the 32px avatar, without taking up more room */}
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        className="relative -m-1.5 block rounded-full p-1.5"
      >
        {/* Zoomed in on the two faces */}
        <span
          aria-hidden="true"
          className="block h-8 w-8 rounded-full bg-[url('/landing-hero.webp')] bg-[length:240%] bg-[position:47%_24%]"
        />
      </button>

      {isOpen && (
        <div onKeyDown={handleKeyDown} className={`${popover} overflow-hidden py-1`}>
          {isSignedIn && (
            <p id="account-status" className="border-b border-coast/60 px-4 py-2 text-meta text-ink/70">Signed in on this phone</p>
          )}
          <div
            ref={menuRef}
            role="menu"
            aria-label="Account menu"
            aria-describedby={isSignedIn ? 'account-status' : undefined}
          >
            {isSignedIn
              ? <button {...itemProps} onClick={signOut}>Sign out</button>
              : <button {...itemProps} onClick={signIn}>Sign in to edit</button>}
          </div>
        </div>
      )}

      {error && !isOpen && (
        <div className={`${popover} px-4 py-3`}><ErrorNote>{error}</ErrorNote></div>
      )}
    </div>
  )
}
