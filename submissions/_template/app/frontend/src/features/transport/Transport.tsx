import { useState } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { Circle, CheckCircle2 } from 'lucide-react'
import { api, list, type S } from '../../api/client'
import { at, expired, key, kg, money, paisa, weight, local, iso } from '../../shared/format'
import {
  Art,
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
  Tile,
  Title,
  useAction,
  useApp,
  useRead,
  useT,
} from '../../shared/ui'
export function Costs({ x, slip = false }: { x: S['Option']; slip?: boolean }) {
  const t = useT()
  return (
    <>
      <Row label={t('Buyer pays', 'خریدار دے گا')}>{money(x.gross_paisa)}</Row>
      {!slip && (
        <Row label={t('Whole truck fare', 'پوری گاڑی کا کرایہ')}>{money(x.whole_fare_paisa)}</Row>
      )}
      <Row label={t('Your freight share', 'آپ کا کرایہ')}>
        {x.share_paisa ? '− ' : ''}
        {money(x.share_paisa)}
      </Row>
      <Row label={t('Your loading cost', 'لوڈنگ')}>
        {x.loading_paisa ? '− ' : ''}
        {money(x.loading_paisa)}
      </Row>
      {x.other_cost_paisa !== 0 && (
        <Row label={t('Other costs', 'دیگر اخراجات')}>− {money(x.other_cost_paisa)}</Row>
      )}
      <Row bold label={t('You keep', 'باقی رقم')}>
        {money(x.net_paisa)}
      </Row>
    </>
  )
}
export function Compare() {
  const { role, ur } = useApp(),
    t = useT(),
    id = Number(useParams().id),
    [params] = useSearchParams(),
    lot = Number(params.get('lot'))
  const [pick, select] = useState<number | null>(),
    [limit, toggle] = useState(false)
  const { data, wait } = useRead(
    async (signal) => {
      const [threads, detail] = await Promise.all([
        list('threads', signal),
        api('order', { id, signal }),
      ])
      const mill = threads.find((x) => x.order_id === id && (!lot || x.lot_id === lot))
      if (!mill)
        return { reason: 'Start a private conversation for this lot to receive a mill offer.' }
      const localThreads = threads.filter((x) => x.lot_id === mill.lot_id && x.order_id !== id)
      const current = async (tid: number) =>
        (await list('offers', signal, tid))
          .reverse()
          .find(
            (x) =>
              x.status === 'ACCEPTED' ||
              (!x.is_mine && x.status === 'PENDING' && !expired(x.expires_at)),
          )
      const m = await current(mill.id)
      if (!m) return { reason: 'A current mill offer is needed.' }
      let mismatch = false
      for (const other of localThreads) {
        const l = await current(other.id)
        if (!l || l.basis !== 'PICKUP') continue
        if (
          l.quantity_kg !== m.quantity_kg ||
          Date.parse(l.payment_due_at) !== Date.parse(m.payment_due_at)
        ) {
          mismatch = true
          continue
        }
        const query = { lot_id: mill.lot_id, local_offer_id: l.id, mill_offer_id: m.id }
        return { c: await api('comparison', { id, query, signal }), detail, mill, other }
      }
      return {
        reason: mismatch
          ? 'Quantity or payment dates differ. Ask for matching terms.'
          : 'No comparable local pickup bid for this lot. You can still negotiate with the mill.',
      }
    },
    id + '-' + lot,
  )
  if (role !== 'seller') return <Note>Only the seller can view their proceeds.</Note>
  if (!data) return wait
  if (!data.c)
    return (
      <Stack>
        <Note>{data.reason}</Note>
        <Button to="/deals">Review conversations</Button>
        <Button to={'/orders/' + id} look="outline">
          View order
        </Button>
      </Stack>
    )
  if (!data.c.options.length) return <Note>No comparable options are currently available.</Note>
  const { c, detail, mill, other } = data,
    options = [...c.options].sort((a, b) =>
      a.quote_id === null ? -1 : b.quote_id === null ? 1 : b.net_paisa - a.net_paisa,
    ),
    x =
      options.find((o) => o.quote_id === pick) ??
      options.reduce((a, b) => (a.net_paisa > b.net_paisa ? a : b))
  const delta = (o: S['Option']) =>
    o.quote_id === null
      ? t('Buyer collects', 'خریدار خود لے گا')
      : o.delta_paisa === 0
        ? t('Same as pickup', 'برابر')
        : money(Math.abs(o.delta_paisa)) +
          (o.delta_paisa > 0 ? t(' more', ' زیادہ') : t(' less', ' کم'))
  const name = (o: S['Option']) =>
    o.quote_id === null ? t('Local pickup', 'مقامی خریدار') : t('Shared ', 'مشترکہ ') + o.label
  return (
    <>
      <Title
        back={'/orders/' + id}
        sub={
          kg(c.quantity_kg) +
          ' · ' +
          (c.is_projection
            ? t('Projected costs', 'متوقع اخراجات')
            : t('After costs', 'اخراجات کے بعد'))
        }
      >
        {limit
          ? t('Your freight limit', 'کرایے کی حد')
          : t('Which sale pays more?', 'کس میں زیادہ ملے گا؟')}
      </Title>
      <Grid>
        <Stack>
          {limit ? (
            <>
              <Hero
                art="calc"
                label="Whole truck limit"
                value={
                  c.break_even_fare_paisa === null
                    ? 'No affordable fare'
                    : money(c.break_even_fare_paisa)
                }
                sub="Compared with local pickup"
              />
              <Note>
                {c.break_even_fare_paisa === null
                  ? 'Even free transport does not match the local bid.'
                  : c.break_even_fare_paisa === 0
                    ? 'Only free transport ties the local bid.'
                    : 'At this fare the two sales pay the same. Above it, local pickup pays more.'}
              </Note>
            </>
          ) : null}
          <div className="pair">
            {options.map((o) => (
              <button
                key={o.label}
                aria-pressed={o === x}
                className="pick"
                onClick={() => select(o.quote_id)}
              >
                {o === x ? <CheckCircle2 /> : <Circle />}
                <Art name={o.quote_id === null ? 'shop' : 'truck'} />
                <h3>{name(o)}</h3>
                <h2>
                  <bdi>{money(o.net_paisa)}</bdi>
                </h2>
                <span className={o.delta_paisa > 0 ? 'badge' : ''}>{delta(o)}</span>
              </button>
            ))}
          </div>
        </Stack>
        <Stack>
          <h2>{name(x)}</h2>
          <div className="card">
            <Costs x={x} />
          </div>
          <Note>
            {t('Payment due', 'ادائیگی')} · {at(x.payment_due_at, ur)}
            <br />
            {t('Your share', 'آپ کا حصہ')} · {kg(c.quantity_kg)} / {kg(c.total_kg)}
          </Note>
          {detail.agreement_id && (
            <Button to={'/agreements/' + detail.agreement_id}>
              {t('Check confirmed terms', 'شرائط دیکھیں')}
            </Button>
          )}
          <Button to={'/deals/' + (x.quote_id ? mill.id : other.id)}>
            {t('Review offer', 'پیشکش دیکھیں')}
          </Button>
          <Button look="outline" onClick={() => toggle(!limit)}>
            {limit ? 'Back to comparison' : t('Check my freight limit', 'کرایے کی حد دیکھیں')}
          </Button>
          <p>
            {t(
              'Comparing does not accept a price or book a truck.',
              'موازنہ کرنے سے سودا طے نہیں ہوتا۔',
            )}
          </p>
        </Stack>
      </Grid>
    </>
  )
}
export function Transport() {
  const { role } = useApp(),
    [params] = useSearchParams(),
    id = Number(params.get('order')),
    go = useNavigate()
  const carrier = role === 'carrier',
    buyer = role === 'buyer'
  const { data, wait, reload } = useRead(async (signal) => {
    const [orders, hubs] = await Promise.all([
      list('orders', signal, undefined, { mine: !carrier }),
      list('hubs', signal),
    ])
    const o = orders.find((x) => x.id === id)
    if (!o) return { orders }
    const [quotes, detail] = await Promise.all([
      list('quotes', signal, id),
      api('order', { id, signal }),
    ])
    return { orders, quotes, o: detail.order, detail, hub: hubs.find((h) => h.id === o.hub_id) }
  }, String(id))
  const [form, set] = useState(false),
    a = useAction(reload)
  if (!data) return wait
  const { o, quotes, detail, hub } = data
  if (!o || !quotes || !detail) {
    const jobs = data.orders.filter(
      (o) => !['DELIVERED', 'CANCELLED', 'EXPIRED', 'CLOSED'].includes(o.status),
    )
    return (
      <>
        <Title back="/" sub={carrier ? 'Available jobs and your trips' : 'Collection and delivery'}>
          {carrier ? 'Find a load' : 'Transport'}
        </Title>
        <Grid>
          <Stack>
            <Scene />
            <h2>{carrier ? 'Loads' : 'My orders'}</h2>
            {jobs.length ? (
              jobs.map((x) => (
                <Tile
                  key={x.id}
                  to={'/transport?order=' + x.id}
                  art="bags"
                  title={x.district + ' to ' + x.destination_area}
                  desc={'#' + x.id + ' · ' + at(x.pickup_at)}
                  price={kg(x.required_quantity_kg) + ' of wheat'}
                />
              ))
            ) : (
              <Note>No eligible loads. Join or create an order first.</Note>
            )}
          </Stack>
          <Stack>
            <Hero
              label={carrier ? 'Offer a truck' : 'Shared delivery'}
              art="truck"
              color="peach"
              value={carrier ? 'Quote the full fare' : 'One trip'}
              sub="Farm · Collection point · Mill"
            />
            <Note>
              {buyer
                ? 'Select a quote, wait for confirmation, then send the full load for approval.'
                : carrier
                  ? 'You only see your own quotes. Confirm a selected trip before dispatch.'
                  : 'The buyer selects the truck. Review your share on the deal slip.'}
            </Note>
            <Button to={role === 'seller' ? '/market' : '/orders'}>View orders</Button>
          </Stack>
        </Grid>
      </>
    )
  }
  const confirmed = quotes.find((q) => q.status === 'CONFIRMED' && !expired(q.expires_at)),
    active = ['OPEN', 'FULL', 'REVIEW', 'READY'].includes(o.status)
  function decide(q: S['Quote'], decision: S['decideQuoteInput']['decision']) {
    const body = { decision, key: key(), version: q.version, order_version: o!.version }
    a.run(() => api('decideQuote', { id: q.id, body }), 'Transport updated.')
  }
  function review(q?: S['Quote']) {
    const body: S['reviewInput'] = {
      key: key(),
      version: o!.version,
      mode: q ? 'CARRIER' : 'PICKUP',
      quote_id: q?.id ?? null,
    }
    a.run(async () => {
      const r = await api('review', { id, body })
      go('/agreements/' + r.resource_id)
    })
  }
  const route = (hub?.area ?? o.district) + ' to ' + o.destination_area
  return (
    <>
      <Title back="/transport" label="Transport" sub={'Order ' + id + ' · ' + route}>
        {form
          ? 'Quote for this trip'
          : carrier
            ? 'Review your trip'
            : buyer
              ? 'Choose transport'
              : 'From farm to mill'}
      </Title>
      <Grid>
        <Stack>
          <Scene />
          <Hero
            art="truck"
            color="peach"
            label="Full load"
            value={kg(o.required_quantity_kg)}
            sub={at(o.pickup_at)}
          />
          <Progress o={o} />
          {buyer && o.status === 'FULL' && (
            <>
              <Note>
                Only freeze terms when every contributor has agreed to a price. Each grower must
                approve their own slip.
              </Note>
              {confirmed && (
                <Confirm
                  label={'Review with ' + confirmed.carrier_alias}
                  submit={() => review(confirmed)}
                  disabled={a.pending}
                >
                  Create a new revision at {money(confirmed.fare_paisa)} for the whole truck?
                </Confirm>
              )}
              <Confirm label="Arrange buyer pickup" submit={() => review()} disabled={a.pending}>
                You collect the full load and pay for transport. Send this arrangement for review?
              </Confirm>
            </>
          )}
          {detail.agreement_id && !carrier && (
            <Button to={'/agreements/' + detail.agreement_id}>View approval status</Button>
          )}
          <Button to={'/orders/' + id} look="outline">
            View order
          </Button>
        </Stack>
        <Stack>
          {a.feedback}
          {carrier && form ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget),
                  v = (n: string) => String(f.get(n)).trim()
                try {
                  const body: S['quoteInput'] = {
                    key: key(),
                    version: o.version,
                    capacity_kg: weight(v('capacity')),
                    hub_id: o.hub_id,
                    pickup_at: o.pickup_at,
                    destination_area: o.destination_area,
                    fare_paisa: paisa(v('fare')),
                    unloading_payer: v('payer') as 'buyer' | 'carrier',
                    waiting_terms: v('waiting'),
                    expires_at: iso(v('expiry')),
                  }
                  if (
                    !body.fare_paisa ||
                    !body.waiting_terms ||
                    body.capacity_kg < o.required_quantity_kg ||
                    expired(body.expires_at) ||
                    Date.parse(body.expires_at) > Date.parse(o.pickup_at)
                  )
                    throw Error(
                      'Check the fare, capacity, waiting terms and a future expiry by pickup.',
                    )
                  a.run(async () => {
                    await api('quote', { id, body })
                    set(false)
                  }, 'Quote submitted.')
                } catch (e) {
                  a.show((e as Error).message)
                }
              }}
            >
              <Field label="Capacity (kg)">
                <input
                  required
                  name="capacity"
                  inputMode="numeric"
                  defaultValue={o.required_quantity_kg}
                />
              </Field>
              <Field label="Price for the whole truck (Rs)">
                <input required name="fare" inputMode="decimal" />
              </Field>
              <Field label="Waiting terms">
                <input required name="waiting" maxLength={300} />
              </Field>
              <Field label="Who pays for unloading?">
                <select name="payer">
                  <option value="buyer">Buyer</option>
                  <option value="carrier">Carrier</option>
                </select>
              </Field>
              <Field label="Valid until · Pakistan time">
                <input
                  type="datetime-local"
                  required
                  name="expiry"
                  defaultValue={local(o.pickup_at, -3600000)}
                />
              </Field>
              <Button type="submit" disabled={a.pending}>
                Send quote
              </Button>
              <Button look="plain" onClick={() => set(false)}>
                Cancel
              </Button>
            </form>
          ) : (
            <>
              {carrier && ['OPEN', 'FULL'].includes(o.status) && (
                <Button onClick={() => set(true)}>Quote for this trip</Button>
              )}
              {!quotes.length && <Note>No truck quotes yet. Check back before pickup.</Note>}
              {[...quotes]
                .sort((a, b) => a.fare_paisa - b.fare_paisa)
                .map((q) => (
                  <div className="card stack" key={q.id}>
                    <div className="between">
                      <h2>{q.carrier_alias}</h2>
                      <span className="badge">{expired(q.expires_at) ? 'EXPIRED' : q.status}</span>
                    </div>
                    <div>
                      <Row label="Whole fare" bold>
                        {money(q.fare_paisa)}
                      </Row>
                      <Row label="Capacity">{kg(q.capacity_kg)}</Row>
                      <Row label="Waiting">{q.waiting_terms}</Row>
                      <Row label="Unloading paid by">{q.unloading_payer}</Row>
                      <Row label="Valid until">{at(q.expires_at)}</Row>
                    </div>
                    {q.status === 'CANCELLED' && (
                      <Note warn>
                        Truck cancelled. Review the replacement costs before approval.
                      </Note>
                    )}
                    {active && !expired(q.expires_at) && (
                      <>
                        {buyer && q.status === 'SUBMITTED' && (
                          <Confirm
                            label={'Select ' + q.carrier_alias}
                            disabled={a.pending}
                            submit={() => decide(q, 'SELECT')}
                          >
                            Wait for the carrier to confirm. Replacing a truck invalidates prior
                            approvals.
                          </Confirm>
                        )}
                        {carrier && q.status === 'SELECTED' && (
                          <Confirm
                            label="Confirm availability"
                            submit={() => decide(q, 'CONFIRM')}
                            disabled={a.pending}
                          >
                            {route} · {at(q.pickup_at)} · {money(q.fare_paisa)}
                          </Confirm>
                        )}
                        {carrier && ['SUBMITTED', 'CONFIRMED', 'SELECTED'].includes(q.status) && (
                          <Confirm
                            label="Cancel quote"
                            danger
                            disabled={a.pending}
                            submit={() => decide(q, 'CANCEL')}
                          >
                            A selected trip will need a new transport agreement.
                          </Confirm>
                        )}
                      </>
                    )}
                  </div>
                ))}
              <Button look="plain" onClick={reload}>
                Refresh quotes
              </Button>
            </>
          )}
        </Stack>
      </Grid>
    </>
  )
}
