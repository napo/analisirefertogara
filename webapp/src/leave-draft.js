// Guard of the match being verified: changes not saved are lost only after a confirmation. It covers the
// buttons that close or replace the draft, the browser's back button (the app has a single address, so it
// would leave the page) and, where the browser allows it, closing or reloading the page.
import { useCallback, useEffect, useRef, useState } from 'react'

export function useLeaveDraft(changed, discard) {
  const [request, setRequest] = useState(null)
  const discardRef = useRef(discard)
  useEffect(() => { discardRef.current = discard })

  // Runs the action at once when there is nothing to lose, otherwise asks first
  const leaveDraft = useCallback(action => {
    if (changed) setRequest({ action })
    else action()
  }, [changed])
  const stay = useCallback(() => setRequest(null), [])
  const leave = () => {
    const { action } = request
    setRequest(null)
    action()
  }

  useEffect(() => {
    if (!changed) return undefined
    const guard = () => { if (!history.state?.draftGuard) history.pushState({ draftGuard: true }, '') }
    const onBack = () => {
      guard()
      setRequest({ action: () => discardRef.current() })
    }
    const onUnload = event => { event.preventDefault() }
    guard()
    window.addEventListener('popstate', onBack)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('popstate', onBack)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [changed])

  return { request, leaveDraft, stay, leave }
}
