import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Send } from 'lucide-react'
import { api, list, type S } from '../../api/client'
import {
  at,
  decimal,
  expired,
  iso,
  key,
  kg,
  local,
  money,
  paisa,
  weight,
} from '../../shared/format'
import {
  Button,
  Confirm,
  Field,
  Grid,
  Hero,
  Note,
  Row,
  Stack,
  Tile,
  Title,
  useAction,
  useApp,
  useRead,
  useT,
} from '../../shared/ui'
export function Inbox() {
  const [q, search] = useState(''),
    t = useT()
  const { data, wait } = useRead((s) => list('threads', s))
  const rows = data?.filter((x) => x.other_alias.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <Title back="/" sub="Your private conversations">
        {t('Messages', 'پیغامات')}
      </Title>
      <Grid>
        <Stack>
          <input
            type="search"
            placeholder="Search conversations"
            aria-label="Search conversations"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {!data ? (
            wait
          ) : rows?.length ? (
            rows.map((x) => (
              <Tile
                key={x.id}
                title={x.other_alias}
                desc={'Order ' + x.order_id + ' · Lot ' + x.lot_id}
                art={x.other_alias.includes('Mill') ? 'mill' : 'shop'}
                to={'/deals/' + x.id}
              />
            ))
          ) : (
            <Note>No matching conversations.</Note>
          )}
        </Stack>
        <Stack>
          <Note>
            Only you and the other party can see these messages. Agree to a price through a formal
            offer.
          </Note>
          <Button to="/orders" look="outline">
            My orders
          </Button>
        </Stack>
      </Grid>
    </>
  )
}
export function merge(old: S['Message'][], incoming: S['Message'][]) {
  return [...new Map([...old, ...incoming].map((m) => [m.id, m])).values()].sort(
    (a, b) => a.sequence - b.sequence,
  )
}
export function Conversation() {
  const id = Number(useParams().id),
    { role } = useApp(),
    [text, set] = useState(''),
    [edit, change] = useState<{ base?: S['Offer'] }>(),
    msgs = useRef<S['Message'][]>([]),
    input = useRef<HTMLInputElement>(null),
    box = useRef<HTMLDivElement>(null)
  const { data, wait, reload, error } = useRead(
    async (signal) => {
      const t = (await list('threads', signal)).find((t) => t.id === id)
      if (!t) throw Error('This conversation is unavailable.')
      const [messages, offers, detail] = await Promise.all([
        list('messages', signal, id, { after: msgs.current.at(-1)?.sequence }),
        list('offers', signal, id),
        api('order', { id: t.order_id, signal }),
      ])
      signal.throwIfAborted()
      msgs.current = merge(msgs.current, messages)
      return { t, messages: msgs.current, offers, o: detail.order }
    },
    String(id),
    4000,
  )
  const a = useAction(reload)
  useEffect(() => {
    if (
      box.current &&
      (!data?.messages.length || data.messages.at(-1)?.is_mine || box.current.scrollTop === 0)
    )
      box.current.scrollTop = box.current.scrollHeight
  }, [data?.messages.length])
  if (!data) return wait
  const { t, messages, offers, o } = data,
    offer = offers.at(-1),
    accepted = offers.find((x) => x.status === 'ACCEPTED'),
    open = ['OPEN', 'FULL'].includes(o.status) && !expired(o.deadline)
  function send() {
    if (!text.trim()) return
    const body = { text: text.trim(), key: key() }
    a.run(async () => {
      await api('sendMessage', { id, body })
      set((old) => (old.trim() === body.text ? '' : old))
      input.current?.focus()
    })
  }
  function decide(decision: S['decideOfferInput']['decision']) {
    const body = { key: key(), decision, version: offer!.version, order_version: o.version }
    a.run(
      () => api('decideOffer', { id: offer!.id, body }),
      'Decision recorded. Check the refreshed offer.',
    )
  }
  const back = '/orders/' + o.id
  if (edit)
    return (
      <OfferForm
        o={o}
        t={t}
        base={edit.base}
        close={() => {
          change(undefined)
          reload()
        }}
        stale={edit.base?.id !== offer?.id || edit.base?.version !== offer?.version}
      />
    )
  return (
    <>
      <Title
        back="/deals"
        label="Messages"
        sub={'Order ' + o.id + ' · Lot ' + t.lot_id + ' · ' + o.crop}
      >
        {t.other_alias}
      </Title>
      <Grid>
        <Stack>
          <div className="bubbles" role="log" ref={box}>
            {messages.map((m) => (
              <article className={m.is_mine ? 'mine' : ''} key={m.id}>
                <small>
                  {m.is_mine ? 'You' : t.other_alias} · {at(m.sent_at)}
                </small>
                <span dir="auto">{m.text}</span>
              </article>
            ))}
            {!messages.length && <p>Start the conversation below.</p>}
          </div>
          <form
            className="between"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <input
              ref={input}
              maxLength={1200}
              aria-label="Message"
              placeholder="Write a message"
              value={text}
              onChange={(e) => set(e.target.value)}
            />
            <button
              className="circle"
              aria-label="Send message"
              disabled={!text.trim() || a.pending}
            >
              <Send />
            </button>
          </form>
          {error && <Note warn>{error} Reconnecting…</Note>}
          <Note>Messages never change a formal offer.</Note>
          {accepted && (
            <Hero
              art="grain"
              color="rose"
              label="Agreed price per 40 kg"
              value={money(accepted.price_per_40kg_paisa)}
              sub={'Offer ' + accepted.id + ' · ' + kg(accepted.quantity_kg)}
            />
          )}
          <Button look="outline" to={back}>
            View order
          </Button>
          {role === 'seller' && o.mode === 'GROUP' && (
            <Button to={'/compare/' + o.id + '?lot=' + t.lot_id} look="outline">
              Compare my offers
            </Button>
          )}
        </Stack>
        <Stack>
          <h2>Formal offer</h2>
          {a.feedback}
          {offer ? (
            <>
              <Terms x={offer} />
              {offer.status === 'PENDING' &&
                (expired(offer.expires_at) || !open ? (
                  <Note warn>Offer closed. Ask for updated terms.</Note>
                ) : offer.is_mine ? (
                  <Confirm
                    label="Withdraw offer"
                    danger
                    submit={() => decide('WITHDRAW')}
                    disabled={a.pending}
                  >
                    Withdraw offer {offer.id}?
                  </Confirm>
                ) : (
                  <>
                    <Confirm
                      label="Accept this price"
                      disabled={a.pending}
                      submit={() => decide('ACCEPT')}
                    >
                      <Terms x={offer} />
                      <Note>
                        {o.mode === 'DIRECT'
                          ? 'This will reserve the stock for the direct sale.'
                          : 'Reserve the matching quantity in the order first. Transport and dispatch require separate approval.'}
                      </Note>
                    </Confirm>
                    <Confirm
                      label="Decline offer"
                      danger
                      disabled={a.pending}
                      submit={() => decide('DECLINE')}
                    >
                      Decline offer {offer.id} from {t.other_alias}?
                    </Confirm>
                  </>
                ))}
            </>
          ) : (
            <p>No formal terms yet.</p>
          )}
          {open && (
            <Button look={offer ? 'outline' : ''} onClick={() => change({ base: offer })}>
              {offer ? 'Suggest another price' : 'Make an offer'}
            </Button>
          )}
          {offers.length > 1 && (
            <details>
              <summary>Previous offers ({offers.length - 1})</summary>
              {offers
                .slice(0, -1)
                .reverse()
                .map((x) => (
                  <Terms key={x.id} x={x} />
                ))}
            </details>
          )}
        </Stack>
      </Grid>
    </>
  )
}
function Terms({ x }: { x: S['Offer'] }) {
  return (
    <div className="card">
      <Row label={'#' + x.id + ' · ' + (x.is_mine ? 'You' : 'Received')}>
        {x.status === 'PENDING' && expired(x.expires_at) ? 'EXPIRED' : x.status}
      </Row>
      <Row label="Per 40 kg" bold>
        {money(x.price_per_40kg_paisa)}
      </Row>
      <Row label="Quantity">{kg(x.quantity_kg)}</Row>
      <Row label="Delivery">{x.basis}</Row>
      <Row label="Seller loading">{money(x.loading_paisa)}</Row>
      <Row label="Other seller costs">{money(x.other_seller_cost_paisa)}</Row>
      <Row label="Payment due">{at(x.payment_due_at)}</Row>
      <Row label="Reply by">{at(x.expires_at)}</Row>
      <p className="pt-3">
        {x.cost_terms} {x.quality_terms}
      </p>
    </div>
  )
}
function OfferForm({
  base: x,
  t,
  o,
  close,
  stale,
}: {
  base?: S['Offer']
  t: S['Conversation']
  o: S['Order']
  close: () => void
  stale: boolean
}) {
  const a = useAction(),
    [fields, update] = useState({
      w: String(x?.quantity_kg ?? o.remaining_quantity_kg),
      rate: decimal(x?.price_per_40kg_paisa ?? o.price_per_40kg_paisa),
      loading: decimal(x?.loading_paisa ?? 0),
      other: decimal(x?.other_seller_cost_paisa ?? 0),
    })
  const field = (k: keyof typeof fields, label: string, prev?: number) => (
    <Field label={label}>
      <input
        required
        inputMode={k === 'w' ? 'numeric' : 'decimal'}
        value={fields[k]}
        onChange={(e) => update({ ...fields, [k]: e.target.value })}
      />
      {prev != null && fields[k] !== (k === 'w' ? String(prev) : decimal(prev)) && (
        <small>Previously {k === 'w' ? kg(prev) : money(prev)}</small>
      )}
    </Field>
  )
  return (
    <>
      <Title sub={t.other_alias + ' · Pakistan time'}>
        {x ? 'Suggest a new price' : 'Make an offer'}
      </Title>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          try {
            const f = new FormData(e.currentTarget),
              v = (name: string) => String(f.get(name)).trim()
            const body: S['offerInput'] = {
              key: key(),
              conversation_id: t.id,
              previous_id: x?.id ?? null,
              previous_version: x?.version ?? null,
              quantity_kg: weight(fields.w),
              price_per_40kg_paisa: paisa(fields.rate),
              basis: v('basis') as S['Offer']['basis'],
              loading_paisa: paisa(fields.loading),
              other_seller_cost_paisa: paisa(fields.other),
              cost_terms: v('cost'),
              quality_terms: v('quality'),
              payment_due_at: iso(v('pay')),
              expires_at: iso(v('expiry')),
            }
            if (o.mode === 'DIRECT' && body.quantity_kg !== o.required_quantity_kg)
              throw Error('Match the direct order quantity of ' + kg(o.required_quantity_kg) + '.')
            if (
              !body.price_per_40kg_paisa ||
              !body.cost_terms ||
              !body.quality_terms ||
              expired(body.expires_at) ||
              body.payment_due_at <= body.expires_at ||
              Date.parse(body.expires_at) > Date.parse(o.pickup_at)
            )
              throw Error(
                'Check price and terms. Reply time must be in the future, before payment and no later than pickup.',
              )
            a.run(async () => {
              await api('offer', { body })
              close()
            })
          } catch (e) {
            a.show((e as Error).message)
          }
        }}
      >
        <Grid>
          <Stack>
            <Hero
              art="grain"
              label="Current rate per 40 kg"
              value={money(x?.price_per_40kg_paisa ?? o.price_per_40kg_paisa)}
            />
            <div className="pair">
              {field('w', 'Quantity (kg)', x?.quantity_kg)}
              {field('rate', 'Rs per 40 kg', x?.price_per_40kg_paisa)}
            </div>
            <Field label="Delivery method">
              <select
                name="basis"
                defaultValue={x?.basis ?? (o.mode === 'GROUP' ? 'DELIVERED' : 'PICKUP')}
              >
                <option value="PICKUP">Buyer pickup</option>
                <option value="DELIVERED">Delivered</option>
              </select>
            </Field>
            <div className="pair">
              {field('loading', 'Seller loading (Rs)', x?.loading_paisa)}
              {field('other', 'Other costs (Rs)', x?.other_seller_cost_paisa)}
            </div>
          </Stack>
          <Stack>
            <Field label="Who pays for loading and freight?">
              <textarea name="cost" maxLength={500} required defaultValue={x?.cost_terms} />
            </Field>
            <Field label="Quality and weighing terms">
              <textarea name="quality" maxLength={600} required defaultValue={x?.quality_terms} />
            </Field>
            <Field label="Payment due">
              <input
                name="pay"
                required
                type="datetime-local"
                defaultValue={local(x?.payment_due_at ?? o.pickup_at)}
              />
            </Field>
            <Field label="Reply by">
              <input
                name="expiry"
                type="datetime-local"
                required
                defaultValue={local(x?.expires_at ?? o.deadline)}
              />
            </Field>
            {stale && <Note warn>Terms changed. Go back and read the latest offer.</Note>}
            {a.feedback}
            <Button type="submit" disabled={stale || a.pending}>
              {x ? 'Send counteroffer' : 'Send offer'}
            </Button>
            <Button look="plain" onClick={close}>
              Go back
            </Button>
          </Stack>
        </Grid>
      </form>
    </>
  )
}
