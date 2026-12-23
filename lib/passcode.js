// Browser-side storage for the shared edit passphrase. Safe to import during
// server rendering, and when localStorage is blocked (private browsing).

const STORAGE_KEY = 'kjmort_edit_passcode'

export function getSavedPasscode() {
  try {
    return globalThis.window?.localStorage.getItem(STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function savePasscode(passcode) {
  try {
    globalThis.window?.localStorage.setItem(STORAGE_KEY, passcode)
  } catch {
    // Storage unavailable: the user will be asked again next time.
  }
}

export function clearSavedPasscode() {
  try {
    globalThis.window?.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage unavailable: nothing was saved.
  }
}

// Pass an override to try a passphrase before saving it.
export function getPasscodeHeaders(passcodeOverride) {
  const passcode = passcodeOverride || getSavedPasscode()
  return passcode ? { 'X-Edit-Passcode': passcode } : {}
}
