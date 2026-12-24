import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, MapPin, ChevronDown, Search } from 'lucide-react'
import { api, list, type S } from '../api/client'
import {
  kg,
  money,
  decimal,
  paisa,
  weight,
  key,
  expired,
  at,
  local,
  iso,
  demo,
} from '../shared/format'
import {
  Art,
  Scene,
  Button,
  Grid,
  Stack,
  Row,
  Field,
  Tile,
  Note,
  Hero,
  Tabs,
  Title,
  useApp,
  useT,
  useRead,
  useAction,
  Confirm,
} from '../shared/ui'
export function Access({ need }: { need: string }) {
  const { swap } = useApp()
  return (
    <div className="stack">
      <Note>Use an approved {need} account for this action.</Note>
      <Button look="outline" onClick={() => swap(need)}>
        {demo ? 'Switch account' : 'View my roles'}
      </Button>
    </div>
  )
}
export function Landing() {
  const t = useT(),
    { user, role } = useApp()
  const { data, wait } = useRead(async (s) => {
    const [orders, lots, areas] = await Promise.all([
      list('orders', s),
      role === 'seller' ? list('products', s, undefined, { mine: true }) : [],
      list('hubs', s),
    ])
    return { orders, lots, areas }
  })
  const o =
    data?.orders.find((o) => o.mode === 'GROUP' && o.status === 'OPEN') ??
    data?.orders.find((o) => o.mode === 'GROUP')
  const p = data?.lots.find((l) => l.active)
  const choices = [
    ['bags', t('Sell goods', 'سامان بیچیں'), t('Find a buyer', 'خریدار تلاش کریں'), '/market'],
    [
      'basket',
      t('Buy goods', 'سامان خریدیں'),
      t('Browse local sellers', 'مقامی سامان دیکھیں'),
      '/market?view=goods',
    ],
    [
      'truck',
      t('Transport', 'ٹرانسپورٹ'),
      t('Find or offer a truck', 'گاڑی تلاش کریں'),
      '/transport',
    ],
  ]
  return (
    <>
      <div className="between mobile mb-4">
        <Link className="flex items-center gap-1 min-h-11" to="/profile">
          {t('Salam, ', 'سلام، ')}
          <bdi>{user.alias}</bdi>
          <ChevronDown />
        </Link>
        <Link to="/market?filter=1" className="flex items-center gap-1 text-sm">
          <MapPin />
          {data?.areas[0]?.district ?? t('Market', 'منڈی')}
        </Link>
      </div>
      <div className="between mb-7 home-title">
        <h1 tabIndex={-1}>{t('What do you want to do?', 'آپ کیا کرنا چاہتے ہیں؟')}</h1>
        <Link className="desktop chip" to="/market?filter=1">
          <MapPin />
          {data?.areas[0]?.district ?? t('Market', 'منڈی')}
          <ChevronDown />
        </Link>
      </div>
      <div className="choices">
        {choices.map(([art, title, desc, to], i) => (
          <Link className={'choice ' + ['sell', 'buy', 'carry'][i]} key={art} to={to}>
            <div>
              <h2>{title}</h2>
              <p>{desc}</p>
              <span className="circle">
                <ArrowRight />
              </span>
            </div>
            <Art name={art} />
          </Link>
        ))}
      </div>
      {!data ? (
        wait
      ) : (
        <Grid>
          <Stack>
            <div className="between">
              <h2>{t('Group order near you', 'قریبی مشترکہ آرڈر')}</h2>
              <Link to="/market">{t('View all', 'سب دیکھیں')}</Link>
            </div>
            {o ? (
              <div className="card stack featured">
                <Scene />
                <div>
                  <div className="between">
                    <h2>
                      <bdi>{o.buyer}</bdi>
                    </h2>
                    <mark>
                      {o.progress_percent}% {t('reserved', 'محفوظ')}
                    </mark>
                  </div>
                  <p className="mt-1">
                    {t('Grade A wheat', 'گندم گریڈ اے')} ·{' '}
                    <bdi>{money(o.price_per_40kg_paisa)} / 40 kg</bdi>
                  </p>
                </div>
                <progress
                  value={o.progress_percent}
                  max="100"
                  aria-label={t('Reserved', 'محفوظ')}
                />
                <div className="between">
                  <h3>
                    {o.remaining_quantity_kg
                      ? kg(o.remaining_quantity_kg) + t(' left', ' باقی')
                      : t('Fully reserved', 'مکمل محفوظ')}
                  </h3>
                  <Button to={'/orders/' + o.id} className="small">
                    {t('View order', 'آرڈر دیکھیں')}
                  </Button>
                </div>
              </div>
            ) : (
              <Note>No open group orders in this market.</Note>
            )}
          </Stack>
          <Stack>
            <div className="between">
              <h2>{t('Your activity', 'آپ کی سرگرمی')}</h2>
              <Link to="/orders">{t('All orders', 'تمام آرڈر')}</Link>
            </div>
            {p ? (
              <Tile
                art="bags"
                title={t('My wheat', 'میری گندم')}
                desc={kg(p.available_kg) + t(' available', ' دستیاب')}
                to={'/lots/' + p.id}
              />
            ) : (
              <Tile
                art={role === 'buyer' ? 'mill' : 'truck'}
                title={role === 'carrier' ? t('My trips', 'میرے سفر') : t('My orders', 'میرے آرڈر')}
                desc={user.alias}
                to={role === 'carrier' ? '/transport' : '/orders'}
              />
            )}
            <Tile
              art="calc"
              title={
                role === 'seller' && o
                  ? t('Compare my offers', 'پیشکشوں کا موازنہ')
                  : t('My messages', 'میرے پیغامات')
              }
              desc={t('Check offers and terms', 'قیمت اور شرائط دیکھیں')}
              to={role === 'seller' && o ? '/compare/' + o.id : '/deals'}
            />
            <Tile
              art="scale"
              title={t('Local wheat rates', 'مقامی گندم کے نرخ')}
              desc={[data.areas[0]?.district, t('per 40 kg', 'فی 40 کلو')]
                .filter(Boolean)
                .join(' · ')}
              to="/prices"
            />
          </Stack>
        </Grid>
      )}
    </>
  )
}
export const OrderTile = ({ o }: { o: S['Order'] }) => (
  <Tile
    art={o.mode === 'GROUP' ? 'mill' : 'shop'}
    to={'/orders/' + o.id}
    title={o.buyer}
    desc={
      '#' +
      o.id +
      ' · ' +
      (o.status === 'OPEN' ? kg(o.remaining_quantity_kg) + ' left' : o.status.replace('_', ' ')) +
      ' · ' +
      (o.mode === 'DIRECT' ? 'Direct' : 'Group order')
    }
    price={money(o.price_per_40kg_paisa) + ' / 40 kg'}
  />
)
const LotTile = ({ p }: { p: S['Product'] }) => (
  <Tile
    art={p.is_mine ? 'bags' : 'grain'}
    to={'/lots/' + p.id}
    title={p.owner_alias + ' · Lot ' + p.id}
    desc={!p.active ? 'Archived' : kg(p.available_kg) + ' available · Grade ' + p.grade}
    price={money(p.price_per_40kg_paisa) + ' / 40 kg'}
  />
)
export function Market() {
  const { role } = useApp(),
    t = useT(),
    [params, change] = useSearchParams()
  const goods = params.get('view') === 'goods',
    [filter, toggle] = useState(params.has('filter')),
    [district, area] = useState(''),
    [q, search] = useState('')
  const { data, wait } = useRead(async (s) => {
    const [os, ps, h] = await Promise.all([list('orders', s), list('products', s), list('hubs', s)])
    return { os, ps, h }
  })
  const rows = goods
    ? data?.ps
        .filter(
          (p) =>
            p.active &&
            p.available_kg &&
            (!district || district === p.district) &&
            (p.crop + p.owner_alias).toLowerCase().includes(q.toLowerCase()),
        )
        .map((p) => <LotTile key={p.id} p={p} />)
    : data?.os
        .filter(
          (o) =>
            o.status === 'OPEN' &&
            !expired(o.deadline) &&
            (!district || district === o.district) &&
            (o.crop + o.buyer).toLowerCase().includes(q.toLowerCase()),
        )
        .map((o) => <OrderTile key={o.id} o={o} />)
  return (
    <>
      <Title back="/" sub={t('Wheat · Grade A', 'گندم · گریڈ اے')}>
        {goods ? t('Buy from growers', 'کسانوں سے خریدیں') : t('Find a buyer', 'خریدار تلاش کریں')}
      </Title>
      <Grid>
        <Stack>
          <Tabs
            items={[t('Buyers', 'خریدار'), t('Goods for sale', 'فروخت کا سامان')]}
            value={+goods}
            onChange={(i) => change(i ? { view: 'goods' } : {})}
          />
          <div className="between">
            <h2>{goods ? 'Available wheat' : 'Open orders'}</h2>
            <button className="chip" onClick={() => toggle(!filter)} aria-expanded={filter}>
              <Search /> Filters
            </button>
          </div>
          {filter && (
            <div className="card stack">
              <Field label="Crop or name">
                <input value={q} onChange={(e) => search(e.target.value)} />
              </Field>
              <Field label="District">
                <select value={district} onChange={(e) => area(e.target.value)}>
                  <option value="">All districts</option>
                  {Array.from(new Set(data?.h.map((h) => h.district))).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
              <Button
                look="plain"
                onClick={() => {
                  search('')
                  area('')
                }}
              >
                Clear filters
              </Button>
            </div>
          )}
          {!data ? (
            wait
          ) : rows?.length ? (
            rows
          ) : (
            <Note>No matches. Try another name or clear filters.</Note>
          )}
        </Stack>
        <Stack>
          <Scene />
          <Tile
            art="scale"
            to="/prices"
            title={t('Wheat prices', 'گندم کی قیمت')}
            desc="Check recent sales and official rates"
          />
          {role !== 'carrier' && (
            <Button to={role === 'seller' ? '/lots/new' : '/orders/new'}>
              {role === 'seller'
                ? t('List goods for sale', 'سامان بیچیں')
                : t('Create a buying request', 'خریداری کی درخواست')}
            </Button>
          )}
          <Button look="outline" to="/orders">
            My activity
          </Button>
        </Stack>
      </Grid>
    </>
  )
}
export function Dashboard() {
  const { role, user } = useApp(),
    [tab, set] = useState(0)
  const { data, wait } = useRead(async (s) => ({
    os: await list('orders', s, undefined, { mine: true }),
    ps: role === 'seller' ? await list('products', s, undefined, { mine: true }) : [],
  }))
  if (!data) return wait
  const orders = data.os.filter(
    (o) => +['CLOSED', 'DELIVERED', 'CANCELLED', 'EXPIRED'].includes(o.status) === tab,
  )
  return (
    <>
      <Title back="/" sub={user.alias + ' · ' + role}>
        {role === 'seller' ? 'My sales' : role === 'buyer' ? 'Buying for the mill' : 'My trips'}
      </Title>
      <Grid>
        <Stack>
          <Tabs value={tab} items={['In progress', 'Past orders']} onChange={set} />
          {orders.length ? (
            orders.map((o) => <OrderTile key={o.id} o={o} />)
          ) : (
            <Note>No orders in this section.</Note>
          )}
          <Button
            to={role === 'buyer' ? '/orders/new' : role === 'carrier' ? '/transport' : '/market'}
          >
            {role === 'buyer'
              ? 'Create a buying request'
              : role === 'carrier'
                ? 'Find a load'
                : 'Find a buyer'}
          </Button>
        </Stack>
        <Stack>
          {role === 'seller' ? (
            <>
              <h2>My listings</h2>
              {data.ps.map((p) => (
                <LotTile p={p} key={p.id} />
              ))}
              <Button to="/lots/new">List goods for sale</Button>
            </>
          ) : (
            <>
              <Scene />
              <Tile title="Transport" desc="Review loads and quotes" to="/transport" art="truck" />
            </>
          )}
          <Tile title="Review offers" to="/deals" art="calc" />
        </Stack>
      </Grid>
    </>
  )
}
export function Lot() {
  const { role } = useApp(),
    id = Number(useParams().id)
  const { data: p, wait } = useRead((s) => api('product', { id, signal: s }), String(id))
  if (!p) return wait
  return (
    <>
      <Title back="/market?view=goods" label="Market" sub={'Lot ' + p.id + ' · ' + p.district}>
        {p.crop} from {p.owner_alias}
      </Title>
      <Grid>
        <Stack>
          <Hero
            label="Asking price"
            value={money(p.price_per_40kg_paisa)}
            sub="Per 40 kg of wheat"
          />
          <div className="card">
            <Row label="Available">{p.active ? kg(p.available_kg) : 'Archived'}</Row>
            <Row label="Grade">{p.grade} · Seller stated</Row>
            <Row label="Pickup">{at(p.pickup_at)}</Row>
            <Row label="District">{p.district}</Row>
          </div>
        </Stack>
        <Stack>
          <Scene />
          {p.is_mine ? (
            p.active && p.available_kg === p.quantity_kg ? (
              <Button to={'/lots/' + id + '/edit'}>Edit listing</Button>
            ) : (
              <Note>Archived or committed listings cannot be edited.</Note>
            )
          ) : role === 'buyer' ? (
            p.active && p.available_kg > 0 ? (
              <Button to={'/orders/new?lot=' + p.id}>Make a direct request</Button>
            ) : (
              <Note>Stock unavailable.</Note>
            )
          ) : (
            <Access need="buyer" />
          )}
          <Button look="outline" to="/prices">
            Check market prices
          </Button>
        </Stack>
      </Grid>
    </>
  )
}
export function Editor({ order = false }: { order?: boolean }) {
  const { role } = useApp(),
    id = Number(useParams().id),
    target = Number(useSearchParams()[0].get('lot')),
    need = order ? 'buyer' : 'seller'
  const { data, wait } = useRead(async (s) => ({
    h: await list('hubs', s),
    p: id || target ? await api('product', { id: id || target, signal: s }) : undefined,
  }))
  if (role !== need) return <Access need={need} />
  if (!data) return wait
  if (!data.h.length) return <Note>No approved collection slots are available.</Note>
  if (
    data.p &&
    (!data.p.active || (!order && (!data.p.is_mine || data.p.quantity_kg !== data.p.available_kg)))
  )
    return <Note>This listing cannot be changed.</Note>
  return <EditForm {...data} order={order} />
}
function EditForm({ h, p, order }: { h: S['Hub'][]; p?: S['Product']; order: boolean }) {
  const editing = p && !order,
    direct = order && !!p,
    go = useNavigate(),
    a = useAction()
  const [hub, setHub] = useState(p?.hub_id ?? h[0].id),
    slot = h.find((x) => x.id === hub)!,
    [w, setW] = useState(p ? String(p.available_kg) : ''),
    [rate, setRate] = useState(p ? decimal(p.price_per_40kg_paisa) : ''),
    [dest, setDest] = useState(''),
    [deadline, setDeadline] = useState(local(slot.pickup_at, -86400000)),
    [review, set] = useState(false)
  const title = order
    ? direct
      ? 'Buy directly'
      : 'Create a group order'
    : editing
      ? 'Edit wheat listing'
      : 'List your goods'
  function payload() {
    const price_per_40kg_paisa = paisa(rate),
      quantity = weight(w)
    if (!price_per_40kg_paisa) throw Error('Enter a positive price.')
    if (expired(slot.pickup_at)) throw Error('Select a future pickup.')
    if (direct && quantity > p.available_kg)
      throw Error('Only ' + kg(p.available_kg) + ' available.')
    if (
      order &&
      (!dest.trim() ||
        expired(iso(deadline)) ||
        Date.parse(iso(deadline)) >= Date.parse(slot.pickup_at))
    )
      throw Error('Enter a destination and a future deadline before pickup.')
    return {
      common: {
        hub_id: hub,
        district: slot.district,
        pickup_at: slot.pickup_at,
        crop: 'Wheat' as const,
        grade: 'A' as const,
        price_per_40kg_paisa,
      },
      quantity,
    }
  }
  function publish(active = true) {
    const { common, quantity } = payload(),
      body = { ...common, key: key() }
    a.run(async () => {
      const result = order
        ? await api('createOrder', {
            body: {
              ...body,
              mode: direct ? 'DIRECT' : 'GROUP',
              target_lot_id: p?.id ?? null,
              deadline: iso(deadline),
              destination_area: dest.trim(),
              required_quantity_kg: quantity,
            },
          })
        : editing
          ? await api('editLot', {
              id: p.id,
              body: { ...body, quantity_kg: quantity, version: p.version, active },
            })
          : await api('createLot', { body: { ...body, quantity_kg: quantity } })
      go(
        order
          ? '/orders/' + result.resource_id
          : active
            ? '/lots/' + result.resource_id
            : '/orders',
      )
    })
  }
  return (
    <>
      <Title
        back="/orders"
        sub={
          (review ? 'Step 2 of 2 · Check before publishing' : 'Step 1 of 2 · Enter the details') +
          ' · Pakistan time'
        }
      >
        {review ? 'Review ' + (order ? 'buying request' : 'listing') : title}
      </Title>
      <Grid>
        {review ? (
          <div className="card">
            <Row label="Product">Wheat · Grade A</Row>
            <Row label="Quantity">{kg(+w)}</Row>
            <Row label="Per 40 kg">{money(paisa(rate))}</Row>
            <Row label="Pickup">
              {slot.area} · {at(slot.pickup_at)}
            </Row>
            {order && (
              <>
                <Row label="Destination">{dest}</Row>
                <Row label="Deadline">{at(iso(deadline))}</Row>
              </>
            )}
          </div>
        ) : (
          <form
            id="editor"
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              try {
                payload()
                a.show('')
                set(true)
                window.scrollTo(0, 0)
              } catch (err) {
                a.show((err as Error).message)
              }
            }}
          >
            <div className="pair">
              <Field label="Product">
                <select>
                  <option>Wheat</option>
                </select>
              </Field>
              <Field label="Grade">
                <select>
                  <option>Grade A</option>
                </select>
              </Field>
            </div>
            <div className="pair">
              <Field label="Quantity (kg)">
                <input
                  inputMode="numeric"
                  value={w}
                  onChange={(e) => setW(e.target.value)}
                  required
                />
              </Field>
              <Field label="Rs per 40 kg">
                <input
                  inputMode="decimal"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  required
                />
              </Field>
            </div>
            <Field label="Collection point">
              <select
                disabled={direct}
                value={hub}
                onChange={(e) => {
                  const v = +e.target.value
                  setHub(v)
                  setDeadline(local(h.find((s) => s.id === v)!.pickup_at, -86400000))
                }}
              >
                {h.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.area} · {x.district} · {at(x.pickup_at)}
                  </option>
                ))}
              </select>
            </Field>
            {order && (
              <>
                <Field label="Destination area">
                  <input
                    required
                    maxLength={120}
                    value={dest}
                    onChange={(e) => setDest(e.target.value)}
                  />
                </Field>
                <Field label="Reply deadline">
                  <input
                    type="datetime-local"
                    required
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                  />
                </Field>
              </>
            )}
          </form>
        )}
        <Stack>
          <Hero
            label={direct ? 'Lot ' + p.id : 'Wheat · Grade A'}
            value={/^\d+$/.test(w) ? kg(+w) : 'Wheat'}
            sub={slot.area + ' · ' + slot.district}
            art={order ? 'mill' : 'bags'}
          />
          <Note>
            {direct
              ? 'Create a private order first, then send formal terms from its conversation.'
              : 'Only share your collection area. Keep your exact address private.'}
          </Note>
          {a.feedback}
          {review ? (
            <>
              <Button disabled={a.pending} onClick={() => publish()}>
                {order ? 'Publish request' : editing ? 'Save changes' : 'Publish listing'}
              </Button>
              <Button look="plain" onClick={() => set(false)}>
                Edit details
              </Button>
            </>
          ) : (
            <>
              <Button form="editor" type="submit">
                Review {order ? 'request' : 'listing'}
              </Button>
              {editing && (
                <Confirm
                  label="Archive listing"
                  danger
                  submit={() => {
                    const body = {
                      key: key(),
                      version: p.version,
                      active: false,
                      quantity_kg: p.quantity_kg,
                      price_per_40kg_paisa: p.price_per_40kg_paisa,
                      crop: p.crop,
                      grade: p.grade,
                      district: p.district,
                      pickup_at: p.pickup_at,
                      hub_id: p.hub_id,
                    }
                    a.run(async () => {
                      await api('editLot', { id: p.id, body })
                      go('/orders')
                    })
                  }}
                >
                  This removes the listing from the market.
                </Confirm>
              )}
            </>
          )}
        </Stack>
      </Grid>
    </>
  )
}
export function Prices() {
  const [basis, set] = useState(0)
  const { data, wait } = useRead(async (signal) => {
    const h = (await list('hubs', signal))[0]
    if (!h) throw Error('No markets available.')
    return {
      d: h.district,
      p: await api('prices', {
        signal,
        query: {
          district: h.district,
          crop: 'Wheat',
          grade: 'A',
          basis: basis ? 'PICKUP' : 'DELIVERED',
        },
      }),
    }
  }, String(basis))
  const p = data?.p,
    r = p?.reference
  return (
    <>
      <Title back="/market" sub={(data?.d ?? 'Market') + ' · Grade A'}>
        Wheat prices
      </Title>
      <Grid>
        <Stack>
          <Tabs value={basis} items={['Delivered', 'Buyer pickup']} onChange={set} />
          {!p ? (
            wait
          ) : (
            <>
              <Hero
                label="Recent local median"
                art="scale"
                value={p.eligible_count < 3 ? 'Insufficient data' : money(p.median_per_40kg_paisa)}
                sub={'Per 40 kg · ' + p.eligible_count + ' sales in ' + p.window_days + ' days'}
              />
              <p>
                As of {at(p.as_of)} · {p.basis}
              </p>
              {p.eligible_count < 3 && (
                <Note warn>We need at least three comparable sales to show a price.</Note>
              )}
            </>
          )}
        </Stack>
        <Stack>
          <h2>Official mandi reference</h2>
          {r?.available ? (
            <div className="card">
              <Row label="Market">{r.market}</Row>
              <Row label="Published">{r.date}</Row>
              <Row label={r.statistic}>
                {money(r.amount_paisa)} / {r.unit_kg} kg
              </Row>
              {r.source_url?.startsWith('https://') && (
                <a className="textlink" href={r.source_url}>
                  View source
                </a>
              )}
              {r.stale && <Note warn>This is an older reference.</Note>}
            </div>
          ) : (
            r && <Note warn>Unavailable. A buyer’s offer is separate from the official rate.</Note>
          )}
          <Button to="/deals">See my offers</Button>
        </Stack>
      </Grid>
    </>
  )
}
export function Support() {
  return (
    <>
      <Title back="/">How can we help?</Title>
      <Grid>
        <Stack>
          {[
            [
              'How do I sell wheat?',
              'List available wheat, choose a matching group order and reserve only your share.',
            ],
            [
              'What will I keep?',
              'Compare offers after freight, loading and other costs. The buyer owes the gross amount shown on your slip.',
            ],
            [
              'Can I change my mind?',
              'Open the order to withdraw a group hold before final approval. Reject a slip if the terms are wrong.',
            ],
            [
              'Is my payment confirmed?',
              'An approval records terms only. Confirm money independently. If the amount differs, keep the weigh slip and contact the buyer.',
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </Stack>
        <Stack>
          <Scene />
          {demo && <Button to="/practice">Practice payment and dispute screens</Button>}
          <Button to="/deals">Message a trading partner</Button>
          <Button look="outline" to="/profile">
            Language and account
          </Button>
        </Stack>
      </Grid>
    </>
  )
}
