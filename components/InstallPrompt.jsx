'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { iconButton, primaryButton } from './shared'

const DISMISSED_KEY = 'pwa-install-dismissed'
const DISMISS_FOR_MS = 7 * 24 * 60 * 60 * 1000

function wasDismissedRecently() {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISSED_KEY)) < DISMISS_FOR_MS
  } catch {
    return false
  }
}

// A normal block in the page's top stack, not a fixed overlay, so it pushes
// "Reset view" down instead of covering it.
export default function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState(null)
  const [showIosHint, setShowIosHint] = useState(false)

  useEffect(() => {
    const isInstalled =
      window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone
    if (isInstalled || wasDismissedRecently()) return

    const handleBeforeInstall = event => {
      event.preventDefault()
      setInstallEvent(event)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)

    // iOS has no install event, so explain the manual step instead
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent)
    const timer = isIos ? setTimeout(() => setShowIosHint(true), 3000) : null

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      clearTimeout(timer)
    }
  }, [])

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, String(Date.now()))
    } catch {
      // Storage blocked: the banner may show again next visit
    }
    setInstallEvent(null)
    setShowIosHint(false)
  }

  const install = async () => {
    installEvent.prompt()
    await installEvent.userChoice
    setInstallEvent(null)
  }

  if (!installEvent && !showIosHint) return null

  return (
    <aside aria-label="Install the app" className="fade-in pointer-events-auto flex min-h-[48px] items-center gap-2 rounded-card border border-coast bg-white pl-3 shadow-sm">
      <p className="flex-1 py-1.5 text-meta">
        {installEvent ? 'Keep the tour on your home screen.' : 'Tap Share, then "Add to Home Screen".'}
      </p>
      {installEvent && (
        <button type="button" onClick={install} className={primaryButton}>Install</button>
      )}
      <button type="button" onClick={dismiss} aria-label="Dismiss install banner" className={iconButton}>
        <X aria-hidden="true" className="h-5 w-5" />
      </button>
    </aside>
  )
}
