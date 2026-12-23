// In-memory limits, scoped to one server instance. On serverless this slows
// abuse down rather than stopping it; the DB RPC throttle is the hard limit.

const MAX_TRACKED_KEYS = 5000

// Drop stale entries once the map gets large so it cannot grow forever.
function prune(map, isStale) {
  if (map.size < MAX_TRACKED_KEYS) return
  for (const [key, value] of map) {
    if (isStale(value)) map.delete(key)
  }
}

// Fixed-window limiter: up to `max` calls per key in each `windowMs`.
export function createRateLimiter({ windowMs, max }) {
  const windows = new Map()

  return function check(key) {
    const now = Date.now()
    prune(windows, entry => entry.resetAt <= now)

    let entry = windows.get(key)
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs }
      windows.set(key, entry)
    }

    if (entry.count >= max) {
      return { allowed: false, remaining: 0, resetAt: entry.resetAt }
    }
    entry.count += 1
    return { allowed: true, remaining: max - entry.count, resetAt: entry.resetAt }
  }
}

export function getClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0].trim()
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown'
}

const FAILURE_WINDOW_MS = 60 * 60 * 1000
const MAX_FAILURES = 10
const LOCK_MS = 15 * 60 * 1000

// ip -> { failures: timestamps[], lockedUntil }
const passcodeAttempts = new Map()

export function checkPasscodeThrottle(ip) {
  const lockedUntil = passcodeAttempts.get(ip)?.lockedUntil || 0
  const remainingMs = lockedUntil - Date.now()
  return remainingMs > 0
    ? { allowed: false, retryAfterSeconds: Math.ceil(remainingMs / 1000) }
    : { allowed: true, retryAfterSeconds: 0 }
}

export function recordPasscodeFailure(ip) {
  const now = Date.now()
  const isRecent = timestamp => now - timestamp < FAILURE_WINDOW_MS
  prune(passcodeAttempts, entry => entry.lockedUntil <= now && !entry.failures.some(isRecent))

  const entry = passcodeAttempts.get(ip) || { failures: [], lockedUntil: 0 }
  entry.failures = [...entry.failures.filter(isRecent), now]
  if (entry.failures.length >= MAX_FAILURES) {
    entry.failures = []
    entry.lockedUntil = now + LOCK_MS
  }
  passcodeAttempts.set(ip, entry)
  return checkPasscodeThrottle(ip)
}

export function clearPasscodeFailures(ip) {
  passcodeAttempts.delete(ip)
}
