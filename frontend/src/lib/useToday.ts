// Today's local date, as YYYY-MM-DD. The page can stay open for days, so it's rechecked every
// minute and whenever the window is used again (spec D8).

import { useEffect, useState } from 'react'
import { isoDate } from './format'

export const RECHECK_MS = 60_000

export function useToday(): string {
  const [today, setToday] = useState(() => isoDate(new Date()))

  useEffect(() => {
    const recheck = () => setToday(isoDate(new Date()))
    const timer = window.setInterval(recheck, RECHECK_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') recheck()
    }
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return today
}
