import { useParams } from 'react-router-dom'
import { api } from '../../api/client'
import { at, expired, key, kg, money, demo } from '../../shared/format'
import {
  Button,
  Confirm,
  Grid,
  Note,
  Reader,
  Row,
  Stack,
  Title,
  useAction,
  useApp,
  useRead,
  useT,
} from '../../shared/ui'
import { Brand } from '../../brand/Brand'
import { Costs } from '../transport/Transport'
export function Agreement() {
  const id = Number(useParams().id),
    { role, ur } = useApp(),
    t = useT()
  const { data, wait, reload } = useRead(async (signal) => {
    const slip = await api('agreement', { id, signal })
    const detail = await api('order', { id: slip.order_id, signal })
    const latest =
      detail.agreement_id && detail.agreement_id !== id
        ? await api('agreement', { id: detail.agreement_id, signal })
        : undefined
    return { slip, detail, latest }
  }, String(id))
  const action = useAction(reload)
  if (!data) return wait
  const { slip: a, detail, latest } = data,
    o = detail.order,
    buyer = role === 'buyer'
  const translate = (s: string) =>
    ur
      ? ((
          {
            PENDING: 'زیر غور',
            APPROVED: 'منظور',
            APPROVE: 'منظور',
            REJECT: 'مسترد',
            REJECTED: 'مسترد',
            EXPIRED: 'وقت ختم',
            SUPERSEDED: 'پرانی شرائط',
            'Seller pays freight and loading separately.':
              'بیچنے والا کرایہ اور لوڈنگ الگ ادا کرے گا۔',
            'Weigh tagged bags separately. Both parties agree on any retest.':
              'نشان زدہ بوریاں الگ تولیں۔ دوبارہ جانچ دونوں کی رضامندی سے ہوگی۔',
          } as Record<string, string>
        )[s] ?? s)
      : s
  const active = detail.agreement_id === id && o.version === a.version
  const can =
    active && a.state === 'PENDING' && a.my_decision === 'PENDING' && !expired(a.valid_until)
  const revision = t('Order ', 'آرڈر ') + o.id + ' · ' + t('Revision ', 'ورژن ') + a.revision
  function vote(decision: 'APPROVE' | 'REJECT') {
    const body = { key: key(), version: a.version, revision: a.revision, decision }
    action.run(() => api('approve', { id, body }), t('Decision recorded.', 'فیصلہ درج ہو گیا۔'))
  }
  const lots = a.slips.map((s) => s.lot_id).join(', ')
  return (
    <>
      <Title
        back={'/orders/' + o.id}
        sub={revision + ' · ' + translate(a.state) + (a.is_demo || demo ? ' · DEMO' : '')}
      >
        {buyer
          ? t('Review the full load', 'پورا آرڈر دیکھیں')
          : t('Check your deal slip', 'اپنی پرچی دیکھیں')}
      </Title>
      <Grid>
        <Stack>
          {a.slips.map((s) => (
            <div key={s.lot_id} className="slip">
              <div className="text-center mb-5">
                <Brand />
                <h2>
                  {t('Wheat sale', 'گندم کا حساب')} · {t('Lot ', 'لاٹ ')}
                  {s.lot_id}
                </h2>
                <p>
                  {revision} · {translate(a.state)}
                  {a.is_demo ? ' · DEMO' : ''}
                </p>
                <p>
                  <bdi>
                    {kg(s.quantity_kg)} · {money(s.price_per_40kg_paisa)} / 40 kg
                  </bdi>
                </p>
              </div>
              <Costs x={s.selected} slip />
              <Row label={t('Grade', 'گریڈ')}>{s.grade}</Row>
              <Row label={t('Pickup', 'پک اپ')}>
                {s.hub_area} · {at(s.pickup_at, ur)}
              </Row>
              <Row label={t('Destination', 'منزل')}>{s.destination_area}</Row>
              <Row label={t('Whole truck fare', 'پوری گاڑی کا کرایہ')}>
                {s.selected.label} · {money(s.selected.whole_fare_paisa)}
              </Row>
              <Row label={t('Payment due', 'ادائیگی')}>{at(s.selected.payment_due_at, ur)}</Row>
              {ur && <p>خریدار پوری قیمت ادا کرے گا۔ بیچنے والے کے اخراجات الگ دکھائے گئے ہیں۔</p>}
              <p dir="auto">{translate(s.cost_terms)}</p>
              <p dir="auto">{translate(s.quality_terms)}</p>
            </div>
          ))}
          <Reader />
        </Stack>
        <Stack>
          <h2>{t('Approval status', 'منظوری کی حالت')}</h2>
          <div className="card">
            <Row label={t('Approved', 'منظور')}>
              {a.approved_count} / {a.required_count}
            </Row>
            <Row label={t('My decision', 'میرا فیصلہ')}>{translate(a.my_decision)}</Row>
            <Row label={t('Valid until', 'آخری وقت')}>{at(a.valid_until, ur)}</Row>
          </div>
          {latest && (
            <>
              <Note warn>This is an older revision. Review the new terms before approving.</Note>
              {latest.slips.map((x) => {
                const prev = a.slips.find((y) => y.lot_id === x.lot_id)
                if (!prev) return null
                const diff = x.selected.net_paisa - prev.selected.net_paisa
                return (
                  <p key={x.lot_id}>
                    Lot {x.lot_id} · {money(Math.abs(diff))}{' '}
                    {diff < 0 ? 'less' : diff > 0 ? 'more' : 'change'} after costs
                  </p>
                )
              })}
              <Button to={'/agreements/' + latest.id}>Review revision {latest.revision}</Button>
            </>
          )}
          {!active && !latest && (
            <Note warn>
              Historical or changed terms. Return to the order for the latest status.
            </Note>
          )}
          <Note>
            {t(
              'Approval records these terms only. It does not confirm payment.',
              'منظوری صرف شرائط کی ہے۔ یہ ادائیگی کی رسید نہیں ہے۔',
            )}
          </Note>
          {action.feedback}
          {can && (
            <>
              <Confirm
                label={t('Approve these terms', 'یہ شرائط منظور کریں')}
                disabled={action.pending}
                submit={() => vote('APPROVE')}
              >
                <p>
                  {revision} · {t('Lots ', 'لاٹ ')}
                  {lots}
                </p>
                <Note>
                  {t(
                    'I agree to the displayed prices, costs and pickup terms for these lots.',
                    'میں ان لاٹوں کی دکھائی گئی قیمت، خرچ اور وصولی کی شرائط سے متفق ہوں۔',
                  )}
                </Note>
              </Confirm>
              <Confirm
                label={t('Reject these terms', 'شرائط مسترد کریں')}
                danger
                disabled={action.pending}
                submit={() => vote('REJECT')}
              >
                {revision} · {t('Reject for lots ', 'مسترد کریں، لاٹ ')}
                {lots}
              </Confirm>
            </>
          )}
          {active &&
            buyer &&
            a.state === 'APPROVED' &&
            o.status === 'READY' &&
            o.dispatch_allowed &&
            !expired(a.valid_until) && (
              <Confirm
                label="Confirm dispatch"
                disabled={action.pending}
                submit={() => {
                  const body = {
                    version: o.version,
                    key: key(),
                    agreement_id: id,
                    revision: a.revision,
                  }
                  action.run(() => api('dispatch', { id: o.id, body }), 'Dispatch recorded.')
                }}
              >
                Confirm physical handover for the approved load. This cannot be undone.
              </Confirm>
            )}
          {o.status === 'IN_TRANSIT' && <Note>In transit · Dispatch recorded</Note>}
          <Button look="outline" onClick={() => window.print()}>
            {t('Print slip', 'پرچی پرنٹ کریں')}
          </Button>
          <Button look="plain" onClick={reload}>
            {t('Refresh status', 'دوبارہ دیکھیں')}
          </Button>
        </Stack>
      </Grid>
    </>
  )
}
