import type { components, operations } from './types'
export type S = components['schemas']
export type Op = keyof operations
export type Out<K extends Op> = operations[K]['responses'][200]['content']['application/json']
type Params<K extends Op> = operations[K]['parameters']
export type Body<K extends Op> = NonNullable<
  operations[K]['requestBody']
>['content']['application/json']
type Args<K extends Op> = {
  id?: number
  signal?: AbortSignal
  query?: Params<K>['query']
  body?: Body<K>
}
export type Request = {
  id?: number
  query?: Record<string, unknown>
  body?: unknown
  signal?: AbortSignal
}
export class Problem extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export const offline = () =>
  new Problem(
    'NETWORK',
    'Unable to confirm the request. Check your connection and refresh before trying again.',
  )
const routes: Record<Op, string> = {
  csrf: 'GET /api/auth/csrf/',
  login: 'POST /api/auth/login/',
  me: 'GET /api/auth/me/',
  logout: 'POST /api/auth/logout/',
  register: 'POST /api/auth/register/',
  hubs: 'GET /api/hubs/',
  products: 'GET /api/products/',
  createLot: 'POST /api/products/',
  product: 'GET /api/products/{id}/',
  editLot: 'POST /api/products/{id}/edit/',
  orders: 'GET /api/orders/',
  createOrder: 'POST /api/orders/',
  order: 'GET /api/orders/{id}/',
  pledge: 'POST /api/orders/{id}/pledges/',
  prices: 'GET /api/prices/',
  threads: 'GET /api/conversations/',
  openThread: 'POST /api/conversations/',
  messages: 'GET /api/conversations/{id}/messages/',
  sendMessage: 'POST /api/conversations/{id}/messages/',
  offers: 'GET /api/conversations/{id}/offers/',
  offer: 'POST /api/offers/',
  decideOffer: 'POST /api/offers/{id}/decide/',
  quotes: 'GET /api/orders/{id}/quotes/',
  quote: 'POST /api/orders/{id}/quotes/',
  decideQuote: 'POST /api/quotes/{id}/decide/',
  comparison: 'GET /api/orders/{id}/comparison/',
  review: 'POST /api/orders/{id}/review/',
  agreement: 'GET /api/agreements/{id}/',
  approve: 'POST /api/agreements/{id}/approve/',
  dispatch: 'POST /api/orders/{id}/dispatch/',
}
let csrf = '',
  epoch = 0
const requests = new Set<AbortController>()
export function clearSession() {
  epoch++
  csrf = ''
  requests.forEach((c) => c.abort())
  requests.clear()
}
async function http(op: Op, a: Request) {
  const [method, path] = routes[op].split(' ')
  const url = new URL(path.replace('{id}', String(a.id)), location.origin)
  for (const [k, v] of Object.entries(a.query || {}))
    if (v != null) url.searchParams.set(k, String(v))
  if (method === 'POST' && !csrf) await api('csrf', { signal: a.signal })
  const r = await fetch(url, {
    method,
    signal: a.signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(method === 'POST' ? { 'Content-Type': 'application/json', 'X-CSRFToken': csrf } : {}),
    },
    body: a.body && method === 'POST' ? JSON.stringify(a.body) : undefined,
  })
  if (!r.headers.get('content-type')?.includes('application/json') || r.status >= 500)
    throw offline()
  const data = await r.json()
  if (!r.ok) throw new Problem(data.code || 'INVALID', data.message || 'Request declined.')
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw offline()
  if (op === 'csrf' && !data.csrf_token) throw offline()
  if ((op === 'me' || op === 'login') && (!data.id || !data.alias || !Array.isArray(data.roles)))
    throw offline()
  if (method === 'POST' && op !== 'login' && data.code !== 'OK') throw offline()
  if (
    method === 'POST' &&
    !['login', 'logout', 'register'].includes(op) &&
    (!Number.isSafeInteger(data.resource_id) || !Number.isSafeInteger(data.version))
  )
    throw offline()
  return data
}
export async function api<K extends Op>(op: K, args: Args<K> = {}): Promise<Out<K>> {
  const c = new AbortController(),
    token = epoch
  const cancel = () => c.abort()
  if (args.signal?.aborted) cancel()
  args.signal?.addEventListener('abort', cancel)
  requests.add(c)
  const timer = setTimeout(() => c.abort(), 15000)
  try {
    const a = { ...args, signal: c.signal } as Request
    const data =
      import.meta.env.MODE === 'demo'
        ? await (await import('./mock')).mock(op, a)
        : await http(op, a)
    if (token !== epoch || c.signal.aborted) throw offline()
    if (op === 'csrf') csrf = data.csrf_token
    if (op === 'login') {
      csrf = ''
      await api('csrf', { signal: c.signal })
    }
    return data
  } catch (e) {
    if (token !== epoch || args.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    if (e instanceof Problem) {
      if (e.code === 'CSRF') csrf = ''
      if (e.code === 'UNAUTHENTICATED' && !['login', 'me', 'logout'].includes(op))
        window.dispatchEvent(new Event('expired'))
      throw e
    }
    throw offline()
  } finally {
    clearTimeout(timer)
    requests.delete(c)
    args.signal?.removeEventListener('abort', cancel)
  }
}
type List = 'orders' | 'products' | 'threads' | 'messages' | 'offers' | 'quotes' | 'hubs'
export async function list<K extends List>(
  op: K,
  signal?: AbortSignal,
  id?: number,
  filter: { mine?: boolean; district?: string; after?: number } = {},
): Promise<Out<K>['items']> {
  let after = filter.after ?? 0
  const rows: unknown[] = []
  for (;;) {
    const page = await api(op, { signal, id, query: { ...filter, after } })
    rows.push(...page.items)
    if (page.next_after == null) break
    if (page.next_after <= after) throw new Problem('INVALID', 'Unexpected page order.')
    after = page.next_after
  }
  return rows as Out<K>['items']
}
