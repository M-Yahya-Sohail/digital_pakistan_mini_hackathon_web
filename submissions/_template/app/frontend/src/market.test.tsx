// @vitest-environment jsdom
import { it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { mock, resetDemo } from './api/mock'
import { api, clearSession, type S } from './api/client'
import { money, paisa, weight, key, at } from './shared/format'
import { Progress, Context } from './shared/ui'
import { merge } from './features/deals/Conversation'
import sample from '../../contracts/fixtures/open.json'
import full from '../../contracts/fixtures/full.json'
import withdrawn from '../../contracts/fixtures/withdrawn.json'
import reserve from '../../contracts/fixtures/reserve.json'
import quote from '../../contracts/fixtures/comparison.json'
import partial from '../../contracts/fixtures/prices2.json'
import ready from '../../contracts/fixtures/prices3.json'
import me from '../../contracts/fixtures/me.json'
beforeEach(() => {
  resetDemo()
  clearSession()
})
afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})
it('reads whole paisa without multiplying a floating point number', () => {
  for (const [v, n] of [
    ['0.01', 1],
    ['0', 0],
    ['12.3', 1230],
    ['3400', 340000],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ] as const)
    expect(paisa(v)).toBe(n)
  expect(money(340000)).toBe('Rs 3,400')
  expect(money(0)).toBe('Rs 0')
  expect(money(null)).toBe('Unavailable')
  expect(money(-1)).toBe('− Rs 0.01')
})
it.each(['-1', '', '.1', '1.000', '45e2', '90071992547409.92'])('rejects invalid price %s', (v) =>
  expect(() => paisa(v)).toThrow(),
)
it('requires whole available units', () => {
  expect(weight('500')).toBe(500)
  for (const v of ['0', '-1', '1000001', '1.0', '']) expect(() => weight(v)).toThrow()
})
it('uses Pakistan time', () => expect(at('2026-12-29T03:00:00Z')).toMatch(/8:00 am/i))
it('announces progress with actual weights', () => {
  render(
    <Context.Provider value={{ ur: false } as React.ContextType<typeof Context>}>
      <Progress o={sample.order as S['Order']} />
    </Context.Provider>,
  )
  expect(screen.getByRole('progressbar').getAttribute('value')).toBe('95')
  expect(screen.getByText('500 kg still needed')).toBeTruthy()
})
const id = sample.order.id
const login = (username: string) => mock('login', { body: { username, password: '' } })
const order = () => mock('order', { id })
const pledge = (body: typeof reserve) => mock('pledge', { id, body })
it('replays a lost response once, rejects key changes, supports withdrawal', async () => {
  const first = await pledge(reserve)
  expect(await pledge(reserve)).toEqual(first)
  expect((await order()).order.reserved_quantity_kg).toBe(full.order.reserved_quantity_kg)
  await expect(pledge({ ...reserve, quantity_kg: 200 })).rejects.toMatchObject({
    code: 'KEY_REUSED',
  })
  await pledge({ ...reserve, key: key(), action: 'release', version: first.version })
  expect((await order()).order.progress_percent).toBe(withdrawn.order.progress_percent)
})
it('protects another seller on stale reserve and hides private messages', async () => {
  await pledge(reserve)
  await login('sana')
  await expect(pledge({ ...reserve, lot_id: 56 })).rejects.toMatchObject({ code: 'STALE' })
  expect((await order()).my_pledges).toHaveLength(0)
  await expect(mock('messages', { id: 87 })).rejects.toMatchObject({ code: 'DENIED' })
  expect((await mock('products', { query: { mine: true } })).items[0].available_kg).toBe(500)
})
it('uses the exact partial quantity on release', async () => {
  const first = await pledge({ ...reserve, quantity_kg: 200 })
  const release = { ...reserve, version: first.version, action: 'release', key: key() }
  await expect(pledge(release)).rejects.toThrow()
  await pledge({ ...release, key: key(), quantity_kg: 200 })
  expect((await order()).order.remaining_quantity_kg).toBe(500)
})
it('does not double-sell through direct acceptance', async () => {
  await pledge(reserve)
  await expect(
    mock('decideOffer', {
      id: 21,
      body: { key: key(), decision: 'ACCEPT', version: 1, order_version: 1 },
    }),
  ).rejects.toMatchObject({ code: 'CAPACITY' })
})
it('compares the signed outcomes to the handoff fixture', async () => {
  const { lot_id, local_offer_id, mill_offer_id } = quote
  const r = await mock('comparison', { id, query: { lot_id, local_offer_id, mill_offer_id } })
  expect(r.break_even_fare_paisa).toBe(quote.break_even_fare_paisa)
  for (const option of quote.options)
    expect(r.options.find((x: S['Option']) => x.quote_id === option.quote_id)).toEqual(option)
  expect((await order()).my_pledges).toHaveLength(0)
})
it('keeps the median absent below three', async () => {
  for (const [basis, p] of [
    ['PICKUP', partial],
    ['DELIVERED', ready],
  ] as const)
    expect((await mock('prices', { query: { basis } })).median_per_40kg_paisa).toEqual(
      p.median_per_40kg_paisa,
    )
})
it('sorts and deduplicates message pages', () => {
  const m = { id: 1, text: '1', sequence: 1, is_mine: true, sent_at: '' },
    n = { ...m, id: 2, sequence: 2 }
  expect(merge([n], [m, n])).toEqual([m, n])
})
it('uses same-origin cookies and refreshes the token after login', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ csrf_token: 'one' }))
    .mockResolvedValueOnce(Response.json(me))
    .mockResolvedValueOnce(Response.json({ csrf_token: 'two' }))
    .mockResolvedValueOnce(Response.json({ code: 'OK' }))
  vi.stubGlobal('fetch', fetch)
  await api('login', { body: { username: 'sample', password: 'fictional' } })
  await api('logout')
  expect(fetch.mock.calls[1][1]).toMatchObject({
    credentials: 'same-origin',
    headers: { 'X-CSRFToken': 'one' },
  })
  expect(fetch.mock.calls[3][1].headers['X-CSRFToken']).toBe('two')
})
it('never substitutes demo data on invalid HTTP responses', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>login</html>')))
  await expect(api('me')).rejects.toMatchObject({ code: 'NETWORK' })
})
it('passes through stale codes without repeating a write', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ csrf_token: 'one' }))
    .mockResolvedValueOnce(Response.json({ code: 'STALE', message: 'Refresh' }, { status: 409 }))
  vi.stubGlobal('fetch', fetch)
  await expect(
    api('pledge', { id, body: { ...reserve, action: 'reserve' } }),
  ).rejects.toMatchObject({ code: 'STALE' })
  expect(fetch).toHaveBeenCalledTimes(2)
})
