import { useSyncExternalStore } from 'react'

/** Phone layout: small screens or touch-first devices. Keep in step with the phone media queries in index.css. */
export const PHONE_QUERY = '(max-width: 760px), (pointer: coarse)'
/** A phone held sideways: too short for a top strip plus a bottom tab bar. */
const LANDSCAPE_QUERY = '(orientation: landscape) and (max-height: 500px)'

function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export function useIsPhone() {
  return useMedia(PHONE_QUERY)
}

/** True on a phone in landscape (the tab bar becomes a left rail). */
export function useIsLandscapePhone() {
  const phone = useIsPhone()
  return useMedia(LANDSCAPE_QUERY) && phone
}
