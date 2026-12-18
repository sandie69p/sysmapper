import type { EveCharacterSession } from '../types/eve'

const SSO_AUTH_URL = 'https://login.eveonline.com/v2/oauth/authorize/'
const SSO_TOKEN_URL = 'https://login.eveonline.com/v2/oauth/token'

function getEnvConfig() {
  const clientId = import.meta.env.VITE_EVE_CLIENT_ID as string | undefined
  const callbackUrl = (import.meta.env.VITE_EVE_CALLBACK_URL as string | undefined) || 'http://localhost:17444/callback'
  const scopes = (import.meta.env.VITE_EVE_SCOPES as string | undefined) || 'esi-location.read_location.v1 esi-location.read_online.v1'
  if (!clientId) throw new Error('VITE_EVE_CLIENT_ID mancante nella configurazione ambiente')
  return { clientId, callbackUrl, scopes }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string; state: string }> {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32))
  const stateBytes = crypto.getRandomValues(new Uint8Array(16))
  const verifier = toBase64Url(verifierBytes)
  const state = toBase64Url(stateBytes)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: toBase64Url(new Uint8Array(digest)), state }
}

function decodeJwtCharacter(jwt: string): { characterId: number; characterName: string } {
  const [, payload] = jwt.split('.')
  if (!payload) throw new Error('JWT EVE non valido')
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
  const data = JSON.parse(atob(normalized)) as { sub?: string; name?: string }
  const idMatch = data.sub?.match(/CHARACTER:EVE:(\d+)/)
  if (!idMatch) throw new Error('character_id non trovato nel JWT')
  return {
    characterId: Number(idMatch[1]),
    characterName: data.name || `Pilot ${idMatch[1]}`,
  }
}

async function postTokenForm(params: Record<string, string>) {
  const res = await fetch(SSO_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Token exchange fallito (${res.status}): ${text}`)
  }
  return (await res.json()) as {
    access_token: string
    refresh_token: string
    expires_in: number
  }
}

async function waitForOAuthCallback(expectedState: string, timeoutMs = 120_000): Promise<string> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 450))
    const res = await fetch('/api/oauth/poll')
    if (!res.ok) continue
    const data = (await res.json()) as { status: string; code?: string; state?: string; error?: string }
    if (data.status === 'error') throw new Error(data.error || 'Errore callback OAuth2')
    if (data.status === 'done' && data.code) {
      if (data.state !== expectedState) throw new Error('State OAuth2 non corrispondente')
      return data.code
    }
  }
  throw new Error('Timeout autenticazione EVE Online')
}

export async function loginWithEveSso(): Promise<EveCharacterSession> {
  const { clientId, callbackUrl, scopes } = getEnvConfig()
  const { verifier, challenge, state } = await createPkcePair()

  const startRes = await fetch('/api/oauth/start', { method: 'POST' })
  if (!startRes.ok) throw new Error('Impossibile avviare il listener callback su localhost:17444')

  const authParams = new URLSearchParams({
    response_type: 'code',
    redirect_uri: callbackUrl,
    client_id: clientId,
    scope: scopes,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  })

  window.open(`${SSO_AUTH_URL}?${authParams.toString()}`, '_blank')
  const code = await waitForOAuthCallback(state)

  const tokenData = await postTokenForm({
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    code_verifier: verifier,
  })

  const { characterId, characterName } = decodeJwtCharacter(tokenData.access_token)
  return {
    characterId,
    characterName,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token,
    expiresAt: Date.now() + tokenData.expires_in * 1000,
    online: false,
    currentSystemId: null,
    previousSystemId: null,
  }
}

export async function refreshEveSession(session: EveCharacterSession): Promise<EveCharacterSession> {
  const { clientId } = getEnvConfig()
  const tokenData = await postTokenForm({
    grant_type: 'refresh_token',
    refresh_token: session.refreshToken,
    client_id: clientId,
  })

  return {
    ...session,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || session.refreshToken,
    expiresAt: Date.now() + tokenData.expires_in * 1000,
  }
}
