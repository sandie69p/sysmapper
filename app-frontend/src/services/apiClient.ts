export function charQuery(characterId: number | null): string {
  return characterId ? `?characterId=${encodeURIComponent(characterId)}` : ''
}

export async function apiJson<T>(url: string, init: RequestInit | undefined, errorLabel: string): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    throw new Error(`${errorLabel} (${res.status})`)
  }
  return (await res.json()) as T
}

export async function apiPostJson<T>(
  url: string,
  body: unknown,
  errorLabel: string,
): Promise<T> {
  return apiJson<T>(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    errorLabel,
  )
}

export async function apiDelete(url: string): Promise<void> {
  await fetch(url, { method: 'DELETE' })
}
