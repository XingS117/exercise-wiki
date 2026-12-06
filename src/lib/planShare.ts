export interface SharedPlanPayload {
  ids: string[]
  name?: string
}

export function buildPlanShareUrl(ids: string[], name?: string, origin = 'https://fitness.xingshuwen.com'): string {
  const uniqueIds = [...new Set(ids.filter(Boolean))]
  const params = new URLSearchParams()
  if (uniqueIds.length > 0) params.set('plan', uniqueIds.join(','))
  if (name && name.trim()) params.set('planName', name.trim().slice(0, 40))
  const query = params.toString()
  return query ? `${origin}/?${query}` : `${origin}/`
}

export function parsePlanFromSearch(search: string, validIds?: Set<string>): SharedPlanPayload | null {
  const params = new URLSearchParams(search)
  const raw = params.get('plan')
  if (!raw) return null
  const ids = [...new Set(raw.split(',').map((id) => id.trim()).filter(Boolean))]
  const filtered = validIds ? ids.filter((id) => validIds.has(id)) : ids
  if (filtered.length === 0) return null
  const name = params.get('planName')?.trim() || undefined
  return { ids: filtered, name }
}
