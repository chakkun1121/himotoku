export type Json = Record<string,unknown>
export const object = (v: unknown): Json => v && typeof v==='object' ? v as Json : {}
export const array = (v: unknown): Json[] => (Array.isArray(v)?v:[v]).filter(Boolean).map(object)
export const id = (v: Json) => String(v.id ?? v['@id'] ?? '')
