import { useCallback, useEffect, useState } from 'react'
import { completeEveSsoCallback, hasPendingEveCallback, startEveSsoLogin } from '../services/eveAuth'
import type { EveCharacterSession } from '../types/eve'

const STORAGE_KEY = 'wh_mapper_characters_v1'
const CHARACTER_POLL_MS = 5_000

export interface BetaStatus {
  activeUsers: number
  maxUsers: number
  spotsRemaining: number
}

function loadCharacters(): EveCharacterSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as EveCharacterSession[]) : []
  } catch {
    return []
  }
}

export function useEveTracker() {
  const [characters, setCharacters] = useState<EveCharacterSession[]>(loadCharacters)
  const [activeId, setActiveId] = useState<number | null>(() => loadCharacters()[0]?.characterId ?? null)
  const [connecting, setConnecting] = useState(() => hasPendingEveCallback())
  const [error, setError] = useState<string | null>(null)
  const [betaStatus, setBetaStatus] = useState<BetaStatus | null>(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(characters))
  }, [characters])

  useEffect(() => {
    if (!hasPendingEveCallback()) return
    let cancelled = false

    completeEveSsoCallback()
      .then(async (session) => {
        if (cancelled || !session) return
        const res = await fetch('/api/tracker/characters', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...session, active: true }),
        })
        if (!res.ok) {
          let message = `Errore collegamento personaggio (${res.status})`
          try {
            const payload = (await res.json()) as { error?: string }
            if (payload.error) message = payload.error
          } catch {
            // fallback to default message
          }
          throw new Error(message)
        }
        const saved = (await res.json()) as EveCharacterSession
        if (cancelled) return
        setCharacters((prev) => {
          const filtered = prev.filter((c) => c.characterId !== saved.characterId)
          return [...filtered, saved]
        })
        setActiveId(saved.characterId)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Errore autenticazione EVE')
        }
      })
      .finally(() => {
        if (!cancelled) setConnecting(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const run = async () => {
      try {
        const res = await fetch('/api/tracker/characters', { signal: controller.signal })
        if (!res.ok) return
        const serverChars = (await res.json()) as EveCharacterSession[]
        setCharacters(serverChars)
        setActiveId((curr) => {
          if (curr && serverChars.some((c) => c.characterId === curr)) return curr
          return serverChars[0]?.characterId ?? null
        })
      } catch {
        // ignore transient network errors
      }
    }
    const initialTimer = window.setTimeout(() => void run(), 0)
    const timer = window.setInterval(() => void run(), CHARACTER_POLL_MS)

    return () => {
      controller.abort()
      window.clearTimeout(initialTimer)
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      void fetch('/api/beta/status')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: BetaStatus | null) => {
          if (!cancelled && data) setBetaStatus(data)
        })
        .catch(() => {})
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [characters.length])

  const connect = useCallback(async () => {
    setError(null)
    setConnecting(true)
    try {
      await startEveSsoLogin()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore connessione EVE')
      setConnecting(false)
    }
  }, [])

  const disconnect = useCallback((characterId: number) => {
    setCharacters((prev) => {
      const next = prev.filter((c) => c.characterId !== characterId)
      setActiveId((curr) => (curr === characterId ? (next[0]?.characterId ?? null) : curr))
      return next
    })
    fetch(`/api/tracker/characters/${characterId}`, { method: 'DELETE' }).catch(() => {})
  }, [])

  const connectToMap = useCallback(async (characterId: number, mapId: string) => {
    const res = await fetch(`/api/tracker/characters/${encodeURIComponent(characterId)}/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapId }),
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(text || `Errore connessione mappa (${res.status})`)
    }
    const updated = (await res.json()) as EveCharacterSession
    setCharacters((prev) => prev.map((c) => (c.characterId === characterId ? updated : c)))
    return updated
  }, [])

  const disconnectFromMap = useCallback(async (characterId: number) => {
    const res = await fetch(`/api/tracker/characters/${encodeURIComponent(characterId)}/disconnect`, {
      method: 'POST',
    })
    if (!res.ok) {
      throw new Error(`Errore disconnessione mappa (${res.status})`)
    }
    const updated = (await res.json()) as EveCharacterSession
    setCharacters((prev) => prev.map((c) => (c.characterId === characterId ? updated : c)))
    return updated
  }, [])

  const selectCharacter = useCallback((id: number | null) => {
    setActiveId(id)
    if (id !== null) {
      fetch('/api/tracker/sync-now', { method: 'POST' }).catch(() => {})
    }
  }, [])

  const activeCharacter = characters.find((c) => c.characterId === activeId) ?? characters[0] ?? null

  return {
    characters,
    activeCharacter,
    setActiveId: selectCharacter,
    connecting,
    error,
    betaStatus,
    connect,
    disconnect,
    connectToMap,
    disconnectFromMap,
  }
}
