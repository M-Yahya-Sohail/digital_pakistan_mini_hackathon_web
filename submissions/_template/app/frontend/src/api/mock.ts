// Synthetic, local rehearsal only. This module is excluded from the live build.
import { Problem, type Op, type Request, type S } from './client'
import initial from '../../../contracts/fixtures/open.json'
import base from '../../../contracts/fixtures/lot.json'
import sample from '../../../contracts/fixtures/offer.json'
import bid from '../../../contracts/fixtures/quote.json'
import prices2 from '../../../contracts/fixtures/prices2.json'
import prices3 from '../../../contracts/fixtures/prices3.json'
import chat from '../../../contracts/fixtures/chat.json'
import { expired, now } from '../shared/format'
const store = 'wheat-walkthrough-v3'
const people: Record<string, S['User']> = {
  ayesha: { id: 9, alias: 'Ayesha', roles: ['seller'], is_demo: true },
  sana: { id: 10, alias: 'Sana', roles: ['seller'], is_demo: true },
  mill: { id: 11, alias: 'Faisalabad Flour Mill', roles: ['buyer'], is_demo: true },
  local: { id: 12, alias: 'Local grain buyer', roles: ['buyer'], is_demo: true },
  truck: { id: 13, alias: 'Truck B', roles: ['carrier'], is_demo: true },
  ravi: { id: 14, alias: 'Truck A', roles: ['carrier'], is_demo: true },
}
const hubs = [
  { id: 3, area: 'Chak 12', district: base.district, pickup_at: base.pickup_at },
  { id: 4, area: 'Chak 27', district: base.district, pickup_at: '2026-12-30T04:00:00Z' },
]
type Thread = Omit<S['Conversation'], 'other_alias'> & {
  messages: (S['Message'] & { author: string })[]
  offers: (S['Offer'] & { author: string })[]
}
type Deal = S['Agreement'] & { votes: Record<string, string>; owners: string[] }
type Order = S['Order'] & { holds: S['Hold'][]; agreement_id: number | null }
function seed() {
  const lots = [
    base,
    { ...base, id: 56, owner_alias: 'Sana', price_per_40kg_paisa: 335000 },
    { ...base, id: 57, owner_alias: 'Ahmad', quantity_kg: 1200, available_kg: 1200 },
  ].map((p) => ({ ...p, is_mine: false })) as S['Product'][]
  const group = {
    ...initial.order,
    buyer: people.mill.alias,
    destination_area: 'Faisalabad Flour Mill',
    holds: [],
    agreement_id: null,
  } as Order
  const orders: Order[] = [
    group,
    {
      ...group,
      id: 102,
      buyer: people.local.alias,
      required_quantity_kg: 500,
      remaining_quantity_kg: 500,
      contributors_count: 0,
      reserved_quantity_kg: 0,
      progress_percent: 0,
      mode: 'DIRECT',
      target_lot_id: 55,
      price_per_40kg_paisa: 330000,
      destination_area: 'Chak 12',
      holds: [],
    },
  ]
  const threads = orders.map((o, i) => ({
    id: 87 + i,
    order_id: o.id,
    lot_id: 55,
    messages: i ? [] : chat.items.map((m) => ({ ...m, author: 'Ayesha' })),
    offers: [
      {
        ...sample,
        previous_id: null,
        id: 22 - i,
        conversation_id: 87 + i,
        price_per_40kg_paisa: o.price_per_40kg_paisa,
        basis: i ? 'PICKUP' : 'DELIVERED',
        loading_paisa: i ? 0 : 25000,
        cost_terms: i ? 'Buyer collects and pays for loading.' : sample.cost_terms,
        author: o.buyer,
        status: 'PENDING',
        version: 1,
        is_mine: false,
      },
    ],
  })) as Thread[]
  const quotes = [
    { ...bid, id: 15, carrier_alias: 'Truck B' },
    { ...bid, id: 14, carrier_alias: 'Truck A', fare_paisa: 2400000 },
  ].map((q) => ({
    ...q,
    destination_area: group.destination_area,
    order_id: group.id,
    status: 'SUBMITTED',
  })) as S['Quote'][]
  return {
    orders,
    lots,
    threads,
    quotes,
    agreements: [] as Deal[],
    seq: 200,
    receipts: {} as Record<string, { input: string; result: S['Result'] }>,
  }
}
type Data = ReturnType<typeof seed>
function fail(message = 'This record is unavailable to this account.', code = 'DENIED'): never {
  throw new Problem(code, message)
}
function check(ok: unknown, msg: string) {
  if (!ok) fail(msg, 'INVALID')
}
function stale(a: number, b: number) {
  if (a !== b) fail('Details changed. Review the latest figures and decide again.', 'STALE')
}
const gross = (rate: number, w: number) => Math.round((rate * w) / 40)
function calculate(
  label: string,
  offer: S['Offer'],
  total: number,
  q?: S['Quote'],
  baseline?: number,
): S['Option'] {
  const fare = q?.fare_paisa ?? 0,
    share = Math.round((fare * offer.quantity_kg) / total),
    g = gross(offer.price_per_40kg_paisa, offer.quantity_kg),
    net = g - share - offer.loading_paisa - offer.other_seller_cost_paisa
  return {
    label,
    quote_id: q?.id ?? null,
    whole_fare_paisa: fare,
    share_paisa: share,
    loading_paisa: offer.loading_paisa,
    other_cost_paisa: offer.other_seller_cost_paisa,
    gross_paisa: g,
    net_paisa: net,
    delta_paisa: baseline === undefined ? 0 : net - baseline,
    payment_due_at: offer.payment_due_at,
  }
}
function execute(d: Data, user: S['User'], op: Op, { id, query = {}, body }: Request) {
  // Dispatch only receives the matching operation's command body from the typed client.
  const b = body as any,
    me = user.alias,
    carrier = user.roles.includes('carrier'),
    seller = user.roles.includes('seller')
  const ot = (i: number) => d.orders.find((x) => x.id === i) ?? fail(),
    lt = (i: number) => d.lots.find((x) => x.id === i) ?? fail()
  const mine = (i: number) => lt(i).owner_alias === me
  const visible = (o: Order) =>
    o.buyer === me || o.mode === 'GROUP' || (seller && mine(o.target_lot_id!))
  const page = (rows: any[]) => ({
    items: rows
      .filter((x) => (x.sequence ?? x.id) > Number(query.after ?? 0))
      .sort((a, b) => (a.sequence ?? a.id) - (b.sequence ?? b.id)),
    next_after: null,
  })
  const own = (o: Order) =>
    o.buyer === me ||
    o.holds.some((h) => mine(h.lot_id)) ||
    (o.target_lot_id && mine(o.target_lot_id)) ||
    d.quotes.some((q) => q.order_id === o.id && q.carrier_alias === me)
  const publicOrder = ({ holds, agreement_id, ...o }: Order) => o
  const usable = (p: S['Product']) =>
    p.owner_alias === me ||
    (p.active && p.available_kg > 0) ||
    d.threads.some((t) => t.lot_id === p.id && ot(t.order_id).buyer === me)
  const product = (p: S['Product']) => ({ ...p, is_mine: p.owner_alias === me })
  const threadOK = (t: Thread) => mine(t.lot_id) || ot(t.order_id).buyer === me
  const thread = (i: number) => d.threads.find((t) => t.id === i && threadOK(t)) ?? fail()
  const result = (resource_id: number, version = 1): S['Result'] => ({
    code: 'OK',
    resource_id,
    version,
  })
  function invalidate(o: Order) {
    if (o.agreement_id) {
      const a = d.agreements.find((a) => a.id === o.agreement_id)!
      a.state = 'SUPERSEDED'
      o.agreement_id = null
    }
    o.status = o.remaining_quantity_kg ? 'OPEN' : 'FULL'
    o.dispatch_allowed = false
    o.version++
  }
  function hold(o: Order, p: S['Product'], w: number, release = false) {
    check(
      !['IN_TRANSIT', 'READY', 'DELIVERED', 'CLOSED', 'CANCELLED'].includes(o.status) &&
        !expired(o.deadline),
      'Reservations closed.',
    )
    const h = o.holds.find((h) => h.lot_id === p.id)
    if (release) {
      if (!h || h.quantity_kg !== w) fail()
      o.holds = o.holds.filter((x) => x !== h)
    } else {
      if (
        h ||
        !p.active ||
        w < 1 ||
        !Number.isInteger(w) ||
        p.available_kg < w ||
        w > o.remaining_quantity_kg ||
        p.hub_id !== o.hub_id
      )
        fail('Space changed. Check the available quantity.', 'CAPACITY')
      o.holds.push({ id: ++d.seq, lot_id: p.id, quantity_kg: w })
    }
    p.available_kg += release ? w : -w
    p.version++
    o.remaining_quantity_kg += release ? w : -w
    o.reserved_quantity_kg = o.required_quantity_kg - o.remaining_quantity_kg
    o.progress_percent = Math.floor((100 * o.reserved_quantity_kg) / o.required_quantity_kg)
    o.contributors_count =
      (o.id === initial.order.id ? 4 : 0) +
      new Set(o.holds.map((h) => lt(h.lot_id).owner_alias)).size
    invalidate(o)
    return result(h?.id ?? d.seq, o.version)
  }
  const clean = () => {
    const { key, ...fields } = b
    return fields
  }
  switch (op) {
    case 'hubs':
      return page(hubs)
    case 'orders':
      return page(
        d.orders
          .filter(
            (o) =>
              visible(o) &&
              (!query.mine || own(o)) &&
              (!query.district || query.district === o.district),
          )
          .map(publicOrder),
      )
    case 'order': {
      const o = ot(id!)
      if (!visible(o)) fail()
      return {
        order: publicOrder(o),
        my_pledges: o.holds.filter((h) => mine(h.lot_id)),
        agreement_id: own(o) ? o.agreement_id : null,
      }
    }
    case 'products':
      return page(
        d.lots
          .filter(
            (p) =>
              usable(p) &&
              (!query.mine || mine(p.id)) &&
              (!query.district || query.district === p.district),
          )
          .map(product),
      )
    case 'product': {
      const p = lt(id!)
      if (!usable(p)) fail()
      return product(p)
    }
    case 'createLot':
    case 'editLot': {
      if (!seller) fail()
      if (op === 'editLot') {
        const p = lt(id!)
        if (!mine(p.id)) fail()
        stale(p.version, b.version)
        check(p.quantity_kg === p.available_kg, 'This lot is committed.')
        Object.assign(p, clean(), { available_kg: b.quantity_kg, version: p.version + 1 })
        return result(p.id, p.version)
      }
      d.lots.push({
        ...clean(),
        available_kg: b.quantity_kg,
        id: ++d.seq,
        owner_alias: me,
        version: 1,
        active: true,
      })
      return result(d.seq)
    }
    case 'createOrder': {
      if (!user.roles.includes('buyer')) fail()
      if (b.mode === 'DIRECT')
        check(lt(b.target_lot_id).available_kg >= b.required_quantity_kg, 'Not enough stock.')
      d.orders.push({
        ...clean(),
        holds: [],
        agreement_id: null,
        id: ++d.seq,
        version: 1,
        status: 'OPEN',
        buyer: me,
        remaining_quantity_kg: b.required_quantity_kg,
        reserved_quantity_kg: 0,
        progress_percent: 0,
        contributors_count: 0,
        is_demo: true,
        dispatch_allowed: false,
      })
      return result(d.seq)
    }
    case 'pledge': {
      const o = ot(id!)
      if (!mine(b.lot_id) || o.mode !== 'GROUP') fail()
      stale(o.version, b.version)
      return hold(o, lt(b.lot_id), b.quantity_kg, b.action === 'release')
    }
    case 'prices':
      return query.basis === 'PICKUP' ? { ...prices2, basis: 'PICKUP' } : prices3
    case 'threads':
      return page(
        d.threads
          .filter(threadOK)
          .map(({ id, order_id, lot_id }) => ({
            id,
            order_id,
            lot_id,
            other_alias: mine(lot_id) ? ot(order_id).buyer : lt(lot_id).owner_alias,
          })),
      )
    case 'openThread': {
      const o = ot(b.order_id)
      if (
        !visible(o) ||
        (!mine(b.lot_id) && o.buyer !== me) ||
        (o.mode === 'DIRECT' && o.target_lot_id !== b.lot_id)
      )
        fail()
      const t = d.threads.find((t) => t.order_id === o.id && t.lot_id === b.lot_id)
      if (t) return result(t.id)
      d.threads.push({ id: ++d.seq, lot_id: b.lot_id, order_id: o.id, messages: [], offers: [] })
      return result(d.seq)
    }
    case 'messages':
    case 'offers':
      return page(thread(id!)[op].map(({ author, ...x }) => ({ ...x, is_mine: author === me })))
    case 'sendMessage': {
      const t = thread(id!)
      t.messages.push({
        author: me,
        id: ++d.seq,
        text: b.text,
        is_mine: true,
        sequence: t.messages.length + 1,
        sent_at: new Date(now()).toISOString(),
      })
      return result(d.seq, t.messages.length)
    }
    case 'offer': {
      const t = thread(b.conversation_id),
        prev = t.offers.at(-1),
        o = ot(t.order_id)
      check(
        ['OPEN', 'FULL'].includes(o.status) && !expired(o.deadline),
        'Order closed for negotiations.',
      )
      stale(prev?.id ?? 0, b.previous_id ?? 0)
      stale(prev?.version ?? 0, b.previous_version ?? 0)
      if (prev?.status === 'PENDING') {
        prev.status = 'SUPERSEDED'
        prev.version++
      }
      t.offers.push({
        ...clean(),
        id: ++d.seq,
        version: 1,
        author: me,
        is_mine: true,
        status: 'PENDING',
      })
      return result(d.seq)
    }
    case 'decideOffer': {
      const t = d.threads.find((t) => threadOK(t) && t.offers.some((a) => a.id === id)) ?? fail(),
        o = ot(t.order_id),
        a = t.offers.find((a) => a.id === id)!
      stale(a.version, b.version)
      stale(o.version, b.order_version)
      if (
        (a.author === me) !== (b.decision === 'WITHDRAW') ||
        a.status !== 'PENDING' ||
        expired(a.expires_at) ||
        !['OPEN', 'FULL'].includes(o.status)
      )
        fail()
      if (b.decision === 'ACCEPT') {
        if (o.mode === 'DIRECT') {
          check(o.required_quantity_kg === a.quantity_kg, 'Match the quantity on the direct order.')
          hold(o, lt(t.lot_id), a.quantity_kg)
        } else {
          check(
            o.holds.some((h) => h.lot_id === t.lot_id && h.quantity_kg === a.quantity_kg),
            'Reserve the matching quantity before accepting the group price.',
          )
          invalidate(o)
        }
        t.offers
          .filter((x) => x.status === 'ACCEPTED')
          .forEach((x) => {
            x.status = 'SUPERSEDED'
            x.version++
          })
      }
      a.status =
        b.decision === 'ACCEPT' ? 'ACCEPTED' : b.decision === 'WITHDRAW' ? 'WITHDRAWN' : 'DECLINED'
      return result(a.id, ++a.version)
    }
    case 'quotes': {
      const o = ot(id!)
      if (!visible(o)) fail()
      return page(
        d.quotes.filter((q) => q.order_id === id && (carrier ? q.carrier_alias === me : own(o))),
      )
    }
    case 'quote': {
      const o = ot(id!)
      if (!carrier) fail()
      stale(o.version, b.version)
      check(
        b.fare_paisa > 0 &&
          b.capacity_kg >= o.required_quantity_kg &&
          ['OPEN', 'FULL'].includes(o.status) &&
          !expired(b.expires_at),
        'Check capacity and expiry.',
      )
      d.quotes.push({
        ...clean(),
        version: 1,
        id: ++d.seq,
        carrier_alias: me,
        order_id: o.id,
        status: 'SUBMITTED',
      })
      return result(d.seq)
    }
    case 'decideQuote': {
      const q = d.quotes.find((q) => q.id === id) ?? fail(),
        o = ot(q.order_id)
      stale(o.version, b.order_version)
      stale(q.version, b.version)
      if (['IN_TRANSIT', 'CLOSED', 'DELIVERED'].includes(o.status) || expired(q.expires_at)) fail()
      if (b.decision === 'SELECT') {
        if (o.buyer !== me || q.status !== 'SUBMITTED') fail()
        d.quotes
          .filter((x) => x.order_id === o.id && ['CONFIRMED', 'SELECTED'].includes(x.status))
          .forEach((x) => {
            x.status = 'SUBMITTED'
            x.version++
          })
        q.status = 'SELECTED'
        invalidate(o)
      } else {
        if (q.carrier_alias !== me) fail()
        if (b.decision === 'CONFIRM') {
          if (q.status !== 'SELECTED') fail()
          q.status = 'CONFIRMED'
          o.version++
        } else {
          if (q.status !== 'SUBMITTED') invalidate(o)
          q.status = 'CANCELLED'
        }
      }
      return result(q.id, ++q.version)
    }
    case 'comparison': {
      const o = ot(id!),
        lot = Number(query.lot_id)
      if (!mine(lot)) fail()
      function findOffer(k: unknown, mill: boolean) {
        const row = d.threads
          .find(
            (t) =>
              t.lot_id === lot &&
              (mill ? t.order_id === id : ot(t.order_id).mode === 'DIRECT') &&
              t.offers.some((a) => a.id === k),
          )
          ?.offers.find((a) => a.id === k)
        if (!row || !['PENDING', 'ACCEPTED'].includes(row.status))
          fail('Matching offers are unavailable.', 'MISMATCH')
        return row
      }
      const m = findOffer(query.mill_offer_id, true),
        l = findOffer(query.local_offer_id, false),
        total = o.required_quantity_kg
      if (l.quantity_kg !== m.quantity_kg || l.payment_due_at !== m.payment_due_at)
        fail('Quantities or payment dates differ.', 'MISMATCH')
      const first = calculate('Local', l, total),
        limit = ((calculate('', m, total).net_paisa - first.net_paisa) * total) / m.quantity_kg
      return {
        ...query,
        version: o.version,
        order_id: id,
        quantity_kg: m.quantity_kg,
        total_kg: total,
        break_even_fare_paisa: limit < 0 ? null : Math.floor(limit),
        is_projection: o.status === 'OPEN',
        is_demo: true,
        options: [
          first,
          ...d.quotes
            .filter((q) => q.order_id === id && q.status !== 'CANCELLED' && !expired(q.expires_at))
            .map((q) => calculate(q.carrier_alias, m, total, q, first.net_paisa)),
        ],
      }
    }
    case 'review': {
      const o = ot(id!)
      if (o.buyer !== me) fail()
      stale(o.version, b.version)
      check(o.status === 'FULL', 'Wait until the load is full.')
      const q = d.quotes.find(
        (x) =>
          x.id === b.quote_id &&
          x.order_id === id &&
          x.status === 'CONFIRMED' &&
          !expired(x.expires_at),
      )
      if (b.mode === 'CARRIER' && !q) fail()
      const rows = o.holds.map((h) => {
        const offer = d.threads
          .find((t) => t.order_id === id && t.lot_id === h.lot_id)
          ?.offers.find((a) => a.status === 'ACCEPTED' && a.quantity_kg === h.quantity_kg)
        if (!offer)
          fail('Accept matching terms for lot ' + h.lot_id + ' in Messages first.', 'INCOMPLETE')
        return { ...h, offer, owner: lt(h.lot_id).owner_alias }
      })
      const votes: Record<string, string> = {}
      if (o.id === initial.order.id)
        [3000, 2500, 2000, 2000].forEach((w, i) => {
          votes['Grower ' + i] = 'APPROVE'
          rows.unshift({
            id: i,
            lot_id: i + 1,
            quantity_kg: w,
            offer: {
              ...rows.at(-1)!.offer,
              quantity_kg: w,
              price_per_40kg_paisa: o.price_per_40kg_paisa,
              loading_paisa: w * 50,
            },
            owner: 'Grower ' + i,
          })
        })
      const owners = rows.map((r) => r.owner)
      const slips = rows.map(({ lot_id, quantity_kg, offer }) => ({
        lot_id,
        quantity_kg,
        grade: o.grade,
        price_per_40kg_paisa: offer.price_per_40kg_paisa,
        selected: calculate(q?.carrier_alias ?? 'Buyer pickup', offer, o.required_quantity_kg, q),
        quality_terms: offer.quality_terms,
        cost_terms: offer.cost_terms,
        pickup_at: o.pickup_at,
        hub_area: hubs.find((h) => h.id === o.hub_id)!.area,
        destination_area: o.destination_area,
      }))
      o.agreement_id = ++d.seq
      o.version++
      o.status = 'REVIEW'
      d.agreements.push({
        id: d.seq,
        order_id: o.id,
        owners,
        votes,
        revision: 1 + d.agreements.filter((a) => a.order_id === id).length,
        version: o.version,
        state: 'PENDING',
        valid_until: q?.expires_at ?? o.pickup_at,
        slips,
        approved_count: Object.keys(votes).length,
        required_count: new Set(owners).size + 1,
        my_decision: 'PENDING',
        is_demo: true,
      })
      return result(d.seq, o.version)
    }
    case 'agreement':
    case 'approve': {
      const a = d.agreements.find((x) => x.id === id) ?? fail(),
        o = ot(a.order_id)
      if (o.buyer !== me && !a.owners.includes(me)) fail()
      if (op === 'agreement') {
        const { owners, votes, ...view } = a
        return {
          ...view,
          version: o.version,
          slips: a.slips.filter((_, i) => o.buyer === me || owners[i] === me),
          my_decision: votes[me] ?? 'PENDING',
        }
      }
      if (o.agreement_id !== id) fail('These terms have been replaced.', 'SUPERSEDED')
      stale(o.version, b.version)
      stale(a.revision, b.revision)
      if (a.votes[me] || a.state !== 'PENDING' || expired(a.valid_until)) fail()
      a.votes[me] = b.decision
      if (b.decision === 'REJECT') {
        a.state = 'REJECTED'
        o.status = 'FULL'
        o.agreement_id = null
      } else if (++a.approved_count === a.required_count) {
        a.state = 'APPROVED'
        o.status = 'READY'
        o.dispatch_allowed = true
      }
      return result(a.id, ++o.version)
    }
    case 'dispatch': {
      const o = ot(id!),
        a = d.agreements.find((x) => x.id === o.agreement_id)
      stale(o.version, b.version)
      if (
        o.buyer !== me ||
        !o.dispatch_allowed ||
        !a ||
        a.id !== b.agreement_id ||
        a.revision !== b.revision ||
        expired(a.valid_until)
      )
        fail()
      o.dispatch_allowed = false
      o.status = 'IN_TRANSIT'
      return result(o.id, ++o.version)
    }
    default:
      fail('This action is not available in the walkthrough.')
  }
}
export function resetDemo() {
  localStorage.removeItem(store)
  sessionStorage.removeItem(store)
}
export async function mock(op: Op, a: Request): Promise<any> {
  const run = () => {
    a.signal?.throwIfAborted()
    const name = sessionStorage.getItem(store) ?? 'ayesha'
    if (op === 'csrf') return { csrf_token: 'example' }
    if (op === 'logout') {
      sessionStorage.setItem(store, '')
      return { code: 'OK' }
    }
    if (op === 'login') {
      const who = (a.body as S['loginInput']).username
      if (!Object.hasOwn(people, who)) fail('Choose a demo account.')
      sessionStorage.setItem(store, who)
      return people[who]
    }
    const user = people[name]
    if (!user) fail('Sign in again.', 'UNAUTHENTICATED')
    if (op === 'me') return user
    const data: Data = JSON.parse(localStorage.getItem(store) ?? 'null') ?? seed()
    const key = (a.body as { key?: string })?.key
    if (!key && a.body) fail('Missing action key.', 'INVALID')
    if (!key) return execute(data, user, op, a)
    const rid = user.id + '-' + key,
      input = JSON.stringify([op, a.id, a.body])
    if (data.receipts[rid]) {
      if (data.receipts[rid].input !== input) fail('Start a new decision.', 'KEY_REUSED')
      return data.receipts[rid].result
    }
    const result = execute(data, user, op, a) as S['Result']
    data.receipts[rid] = { input, result }
    localStorage.setItem(store, JSON.stringify(data))
    return result
  }
  return navigator.locks ? navigator.locks.request(store, run) : run()
}
