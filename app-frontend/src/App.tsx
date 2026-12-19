import { useEffect } from 'react'
import { MapperCanvas } from './components/MapperCanvas'

export function App() {
  useEffect(() => {
    let lastTrigger = 0
    const triggerSync = () => {
      const now = Date.now()
      if (now - lastTrigger < 1500) return
      lastTrigger = now
      fetch('/api/tracker/sync-now', { method: 'POST' }).catch(() => {})
    }

    triggerSync()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerSync()
      }
    }

    window.addEventListener('focus', triggerSync)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', triggerSync)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <MapperCanvas initialNodes={[]} initialConnections={[]} />
}

export default App
