const ESI_BASE = 'https://esi.evetech.net/latest'

export async function fetchCharacterOnline(characterId: number, accessToken: string): Promise<boolean> {
  const res = await fetch(`${ESI_BASE}/characters/${characterId}/online/`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new Error(`ESI online error (${res.status})`)
  const data = (await res.json()) as { online?: boolean }
  return Boolean(data.online)
}

export async function fetchCharacterLocation(characterId: number, accessToken: string): Promise<number> {
  const res = await fetch(`${ESI_BASE}/characters/${characterId}/location/`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new Error(`ESI location error (${res.status})`)
  const data = (await res.json()) as { solar_system_id: number }
  return data.solar_system_id
}
