import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Minus, Plus } from 'lucide-react'
import { api, list } from '../../api/client'
import { at, expired, key, kg, money, weight } from '../../shared/format'
import {
  Button,
  Confirm,
  Field,
  Grid,
  Hero,
  Note,
  Progress,
  Row,
  Scene,
  Stack,
  Title,
  useAction,
  useApp,
  useRead,
  useT,
} from '../../shared/ui'
export function OrderDetail() {
  const id = Number(useParams().id),
    { role } = useApp(),
    t = useT(),
    go = useNavigate()
  const seen = useRef(0)
  const { data, wait, reload } = useRead(async (signal) => {
    const [detail, products, hubs, myOrders] = await Promise.all([
      api('order', { id, signal }),
      role === 'seller' ? list('products', signal, undefined, { mine: true }) : [],
      list('hubs', signal),
      role === 'buyer' ? list('orders', signal, undefined, { mine: true }) : [],
    ])
    const o = detail.order
    if (!signal.aborted && o.version < seen.current)
      throw Error('An older update arrived. Refresh this order.')
    if (!signal.aborted) seen.current = o.version
    return {
      ...detail,
      products,
      hub: hubs.find((h) => h.id === o.hub_id),
      owner: myOrders.some((x) => x.id === id),
    }
  }, String(id))
  const [selected, select] = useState(0),
    [qty, set] = useState(''),
    [editing, edit] = useState(false),
    a = useAction(reload)
  if (!data) return wait
  const { order: o, my_pledges: holds, agreement_id: agreement, owner } = data
  const closed = expired(o.deadline) || !['OPEN', 'FULL', 'REVIEW'].includes(o.status),
    group = o.mode === 'GROUP'
  const eligible = data.products.filter(
    (p) =>
      p.is_mine &&
      p.active &&
      p.available_kg > 0 &&
      p.hub_id === o.hub_id &&
      p.crop === o.crop &&
      p.grade === o.grade &&
      Date.parse(p.pickup_at) === Date.parse(o.pickup_at) &&
      !holds.some((h) => h.lot_id === p.id),
  )
  const p = eligible.find((x) => x.id === selected) ?? eligible[0],
    max = p ? Math.min(p.available_kg, o.remaining_quantity_kg) : 0
  const can = group && role === 'seller' && !closed && o.status === 'OPEN' && max > 0
  function pledge(action: 'reserve' | 'release', lot_id: number, quantity_kg: number) {
    const body = { action, lot_id, quantity_kg, version: o.version, key: key() }
    a.run(async () => {
      try {
        await api('pledge', { id, body })
      } finally {
        edit(false)
        set('')
      }
    }, 'Request recorded. Check your current reservation below.')
  }
  function start(lot_id: number) {
    const body = { lot_id, order_id: id, key: key() }
    a.run(async () => {
      const r = await api('openThread', { body })
      go('/deals/' + r.resource_id)
    })
  }
  const title =
    editing && can
      ? t('How much can you add?', 'آپ کتنا شامل کریں گے؟')
      : holds.length
        ? kg(holds.reduce((s, h) => s + h.quantity_kg, 0)) + t(' reserved', ' محفوظ')
        : !group
          ? 'Direct purchase'
          : owner
            ? 'Your group order'
            : t('Join a group order', 'مشترکہ آرڈر میں شامل ہوں')
  return (
    <>
      <Title
        back="/orders"
        label={t('Orders', 'آرڈر')}
        sub={o.buyer + ' · ' + t('Order ', 'آرڈر ') + o.id}
      >
        {title}
      </Title>
      <Grid>
        <Stack>
          <Scene />
          <Progress o={o} />
          <div className="card">
            <Row label={t('Status', 'حالت')}>{o.status.replace('_', ' ')}</Row>
            <Row label={t('Wheat needed', 'گندم')}>Grade {o.grade}</Row>
            <Row label={t('Buyer price', 'قیمت')}>{money(o.price_per_40kg_paisa)} / 40 kg</Row>
            <Row label={t('Collection', 'جگہ')}>{data.hub?.area ?? o.district}</Row>
            <Row label={t('Pickup', 'پک اپ')}>{at(o.pickup_at)}</Row>
            <Row label={t('Join before', 'آخری تاریخ')}>{at(o.deadline)}</Row>
          </div>
          {o.status === 'FULL' && (
            <Note warn>
              {t(
                'All stock reserved. Wait for transport and final approvals before dispatch.',
                'گندم محفوظ ہے۔ روانگی سے پہلے منظوری کا انتظار کریں۔',
              )}
            </Note>
          )}
        </Stack>
        <Stack>
          {a.feedback}
          {agreement && role !== 'carrier' && (
            <Button to={'/agreements/' + agreement}>{t('Review deal slip', 'پرچی دیکھیں')}</Button>
          )}
          {owner && (
            <>
              <h2>Next steps</h2>
              <Button to="/deals" look="outline">
                Review grower offers
              </Button>
              <Button to={'/transport?order=' + id}>Choose transport</Button>
            </>
          )}
          {role === 'carrier' && <Button to={'/transport?order=' + id}>Review load</Button>}
          {holds.map((h) => (
            <div key={h.id} className="stack">
              <Hero
                label={'Your lot ' + h.lot_id}
                value={kg(h.quantity_kg)}
                sub="Reserved for this order"
                color="mint"
              />
              <Button onClick={() => start(h.lot_id)} disabled={a.pending}>
                {t('Review offer and messages', 'پیشکش اور پیغامات دیکھیں')}
              </Button>
              {group && (
                <Button look="outline" to={'/compare/' + id + '?lot=' + h.lot_id}>
                  {t('Compare what I keep', 'باقی رقم کا موازنہ کریں')}
                </Button>
              )}
              {group && !closed && (
                <Confirm
                  disabled={a.pending}
                  label={t('Withdraw ' + kg(h.quantity_kg), kg(h.quantity_kg) + ' واپس لیں')}
                  danger
                  submit={() => pledge('release', h.lot_id, h.quantity_kg)}
                >
                  <Note warn>
                    {kg(h.quantity_kg)} will return to lot {h.lot_id}. Any affected approvals will
                    need review.
                  </Note>
                </Confirm>
              )}
            </div>
          ))}
          {role === 'seller' && group && o.status === 'OPEN' && !closed && !eligible.length && (
            <>
              <Note>You need available wheat matching this grade and pickup slot.</Note>
              <Button to="/lots/new">List wheat</Button>
            </>
          )}
          {!group && o.target_lot_id && role !== 'carrier' && !holds.length && (
            <Button onClick={() => start(o.target_lot_id!)}>Open private negotiation</Button>
          )}
          {can && (
            <>
              <h2>{t('Your contribution', 'آپ کا حصہ')}</h2>
              {eligible.length > 1 && (
                <Field label="Choose your lot">
                  <select
                    value={p.id}
                    onChange={(e) => {
                      select(+e.target.value)
                      edit(false)
                    }}
                  >
                    {eligible.map((l) => (
                      <option value={l.id} key={l.id}>
                        Lot {l.id} · {kg(l.available_kg)}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Hero
                label={'Lot ' + p.id + ' / Grade ' + p.grade}
                value={kg(p.available_kg)}
                sub={p.crop + ' in ' + p.district}
              />
              {!editing ? (
                <>
                  <Note>
                    {t('You can add up to ', 'آپ شامل کر سکتے ہیں ')}
                    {kg(max)}. {t('Check costs before you agree to sell.', 'پہلے خرچ دیکھیں۔')}
                  </Note>
                  <Button
                    onClick={() => {
                      edit(true)
                      set(String(max))
                    }}
                  >
                    {t('Choose my quantity', 'مقدار منتخب کریں')}
                  </Button>
                  <Button look="plain" onClick={() => start(p.id)}>
                    {t('Message the buyer', 'خریدار کو پیغام بھیجیں')}
                  </Button>
                </>
              ) : (
                <>
                  <div className="between">
                    <button
                      aria-label="Decrease quantity"
                      className="circle"
                      disabled={+qty <= 1}
                      onClick={() => set(String(Math.max(1, +qty - 1)))}
                    >
                      <Minus />
                    </button>
                    <Field label={t('Whole kg', 'مقدار کلو میں')}>
                      <input
                        inputMode="numeric"
                        value={qty}
                        onChange={(e) => set(e.target.value)}
                      />
                    </Field>
                    <button
                      className="circle"
                      aria-label="Increase quantity"
                      disabled={+qty >= max}
                      onClick={() => set(String(+qty + 1))}
                    >
                      <Plus />
                    </button>
                  </div>
                  <div className="tabs">
                    {[100, 250, max]
                      .filter((x, i, arr) => x <= max && arr.indexOf(x) === i)
                      .map((x) => (
                        <button key={x} aria-pressed={+qty === x} onClick={() => set(String(x))}>
                          {kg(x)}
                        </button>
                      ))}
                  </div>
                  {!/^\d+$/.test(qty) || +qty < 1 || +qty > max ? (
                    <Note warn>Enter 1 to {kg(max)} in whole kg.</Note>
                  ) : (
                    <Confirm
                      disabled={a.pending}
                      label={t('Reserve ' + kg(+qty), kg(+qty) + ' محفوظ کریں')}
                      submit={() => pledge('reserve', p.id, weight(qty))}
                    >
                      <p>
                        Hold {kg(+qty)} from lot {p.id} for {o.buyer} at{' '}
                        {money(o.price_per_40kg_paisa)} per 40 kg?
                      </p>
                      <Note>
                        {t(
                          'This holds your stock. You will review the final costs separately.',
                          'آپ کی گندم محفوظ ہوگی۔ آخری خرچ آپ الگ دیکھیں گے۔',
                        )}
                      </Note>
                    </Confirm>
                  )}
                  <Button look="plain" onClick={() => edit(false)}>
                    {t('Go back', 'واپس')}
                  </Button>
                </>
              )}
            </>
          )}
          {closed && <Note>Reservations closed · {o.status.replace('_', ' ')}</Note>}
          <Button look="plain" onClick={reload}>
            {t('Refresh order', 'آرڈر دوبارہ دیکھیں')}
          </Button>
        </Stack>
      </Grid>
    </>
  )
}
