import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCharacterLocation, fetchCharacterOnline } from '../services/esi'
import { loginWithEveSso, refreshEveSession } from '../services/eveAuth'
import { resolveSystemById } from '../services/systemResolver'
import type { EveCharacterSession, ResolvedSystem } from '../types/eve'

const STORAGE_KEY = 'wh_mapper_characters_v1'
const ONLINE_POLL_MS = 12_000
const LOCATION_POLL_MS = 5_000

function loadCharacters(): EveCharacterSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as EveCharacterSession[]) : []
  } catch {
    return []
  }
}

interface UseEveTrackerOptions {
  onSystemVisit: (resolved: ResolvedSystem, previousSystemId: number | null) => void
}

export function useEveTracker({ onSystemVisit }: UseEveTrackerOptions) {
  const [characters, setCharacters] = useState<EveCharacterSession[]>(loadCharacters)
  const [activeId, setActiveId] = useState<number | null>(() => loadCharacters()[0]?.characterId ?? null)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const charactersRef = useRef(characters)
  const onSystemVisitRef = useRef(onSystemVisit)

  useEffect(() => {
    charactersRef.current = characters
    localStorage.setItem(STORAGE_KEY, JSON.stringify(characters))
  }, [characters])

  useEffect(() => {
    onSystemVisitRef.current = onSystemVisit
  }, [onSystemVisit])

  const getValidSession = useCallback(async (char: EveCharacterSession): Promise<EveCharacterSession> => {
    if (Date.now() < char.expiresAt - 60_000) return char
    const refreshed = await refreshEveSession(char)
    setCharacters((prev) => prev.map((c) => (c.characterId === char.characterId ? refreshed : c)))
    return refreshed
  }, [])

  const connect = useCallback(async () => {
    setError(null)
    setConnecting(true)
    try {
      const session = await loginWithEveSso()
      setCharacters((prev) => {
        const filtered = prev.filter((c) => c.characterId !== session.characterId)
        return [...filtered, session]
      })
      setActiveId(session.characterId)
      fetch('/api/tracker/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...session, active: true }),
      }).catch(() => {})
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore connessione EVE')
    } finally {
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

  const activeCharacter = characters.find((c) => c.characterId === activeId) ?? characters[0] ?? null
  const activeCharacterId = activeCharacter?.characterId ?? null

  // Smart ESI polling: check online status, and only poll location (~5s) while online
  useEffect(() => {
    if (!activeCharacterId) return
    const charId = activeCharacterId
    let cancelled = false
    let locationTimer = 0
    let onlineTimer = 0

    const pollLocation = async () => {
      if (cancelled) return
      const current = charactersRef.current.find((c) => c.characterId === charId)
      if (!current || !current.online) return

      try {
        const valid = await getValidSession(current)
        const systemId = await fetchCharacterLocation(charId, valid.accessToken)
        if (cancelled) return

        if (systemId !== valid.currentSystemId) {
          const prevSys = valid.currentSystemId
          setCharacters((prev) =>
            prev.map((c) =>
              c.characterId === charId
                ? { ...c, previousSystemId: prevSys, currentSystemId: systemId }
                : c,
            ),
          )
          const resolved = await resolveSystemById(systemId)
          if (!cancelled) onSystemVisitRef.current(resolved, prevSys)
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Errore ESI location')
      }
    }

    const syncOnlineAndLocation = async () => {
      if (cancelled) return
      const current = charactersRef.current.find((c) => c.characterId === charId)
      if (!current) return

      try {
        const valid = await getValidSession(current)
        const isOnline = await fetchCharacterOnline(charId, valid.accessToken)
        if (cancelled) return

        setCharacters((prev) =>
          prev.map((c) => (c.characterId === charId ? { ...c, online: isOnline } : c)),
        )

        if (isOnline && !locationTimer) {
          await pollLocation()
          locationTimer = window.setInterval(pollLocation, LOCATION_POLL_MS)
        } else if (!isOnline && locationTimer) {
          window.clearInterval(locationTimer)
          locationTimer = 0
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Errore ESI online')
      }
    }

    syncOnlineAndLocation()
    onlineTimer = window.setInterval(syncOnlineAndLocation, ONLINE_POLL_MS)

    return () => {
      cancelled = true
      if (onlineTimer) window.clearInterval(onlineTimer)
      if (locationTimer) window.clearInterval(locationTimer)
    }
  }, [activeCharacterId, getValidSession])

  return {
    characters,
    activeCharacter,
    setActiveId,
    connecting,
    error,
    connect,
    disconnect,
  }
}
