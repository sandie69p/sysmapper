import type { EveCharacterSession } from '../types/eve'

const SSO_AUTH_URL = 'https://login.eveonline.com/v2/oauth/authorize/'
const SSO_TOKEN_URL = 'https://login.eveonline.com/v2/oauth/token'
const PKCE_STORAGE_KEY = 'eve_oauth_pkce_v1'

interface StoredPkceState {
  verifier: string
  state: string
}

let pendingCallbackPromise: Promise<EveCharacterSession | null> | null = null

function getEnvConfig() {
  const clientId = import.meta.env.VITE_EVE_CLIENT_ID as string | undefined
  const callbackUrl =
    (import.meta.env.VITE_EVE_CALLBACK_URL as string | undefined) || `${window.location.origin}/callback`
  const scopes =
    (import.meta.env.VITE_EVE_SCOPES as string | undefined) ||
    'esi-location.read_location.v1 esi-location.read_online.v1'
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

export async function startEveSsoLogin(): Promise<void> {
  const { clientId, callbackUrl, scopes } = getEnvConfig()
  const { verifier, challenge, state } = await createPkcePair()

  const pkceState: StoredPkceState = { verifier, state }
  sessionStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify(pkceState))

  const authParams = new URLSearchParams({
    response_type: 'code',
    redirect_uri: callbackUrl,
    client_id: clientId,
    scope: scopes,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
  })

  window.location.assign(`${SSO_AUTH_URL}?${authParams.toString()}`)
}

export function hasPendingEveCallback(): boolean {
  return Boolean(pendingCallbackPromise) || window.location.pathname === '/callback'
}

export function completeEveSsoCallback(): Promise<EveCharacterSession | null> {
  if (pendingCallbackPromise) return pendingCallbackPromise
  if (window.location.pathname !== '/callback') return Promise.resolve(null)

  pendingCallbackPromise = (async () => {
    const params = new URLSearchParams(window.location.search)
    const errorParam = params.get('error')
    const errorDescription = params.get('error_description')
    const code = params.get('code')
    const state = params.get('state')

    const rawStored = sessionStorage.getItem(PKCE_STORAGE_KEY)
    sessionStorage.removeItem(PKCE_STORAGE_KEY)
    window.history.replaceState({}, '', '/')

    if (errorParam) {
      throw new Error(errorDescription || errorParam)
    }
    if (!code || !state) {
      throw new Error('Parametri OAuth2 mancanti nella callback EVE')
    }
    if (!rawStored) {
      throw new Error('Sessione PKCE scaduta o mancante')
    }

    let stored: StoredPkceState
    try {
      stored = JSON.parse(rawStored) as StoredPkceState
    } catch {
      throw new Error('Stato PKCE non valido')
    }

    if (stored.state !== state) {
      throw new Error('State OAuth2 non corrispondente')
    }

    const { clientId } = getEnvConfig()
    const tokenData = await postTokenForm({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      code_verifier: stored.verifier,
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
  })()

  return pendingCallbackPromise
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
