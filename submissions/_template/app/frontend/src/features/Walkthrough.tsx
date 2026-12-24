// These designs are reachable only in the local rehearsal.
// No recovery, payment, reporting or registration endpoint runs from this screen.
import { useState } from 'react'
import { Button, Field, Grid, Hero, Note, Row, Scene, Stack, Tabs, Title } from '../shared/ui'
import { money, paisa, weight } from '../shared/format'
import example from '../../../contracts/fixtures/agreement.json'
export function Walkthrough({ account = false, close }: { account?: boolean; close?: () => void }) {
  const [step, next] = useState(0),
    [message, set] = useState('')
  const x = example.slips[0].selected
  const [paid, change] = useState('40000')
  let balance
  try {
    const amount = paisa(paid)
    balance = x.gross_paisa - amount
  } catch {
    balance = null
  }
  return (
    <div className="stack">
      <Title back={account ? undefined : '/help'} sub="Screen preview · Fictional example only">
        {account
          ? step
            ? 'Get back into your account'
            : 'Create your account'
          : step
            ? 'Report a problem'
            : 'Check your payment'}
      </Title>
      <Note warn>Practice only. No information is saved or sent. Use fictional details.</Note>
      <Tabs
        value={step}
        items={account ? ['Register', 'Recovery'] : ['Payment', 'Report']}
        onChange={(n) => {
          next(n)
          set('')
        }}
      />
      <form
        key={step}
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          if (!account && step) {
            try {
              weight(String(f.get('expected')))
              weight(String(f.get('actual')))
            } catch (e) {
              set((e as Error).message)
              return
            }
          }
          set(
            'Preview complete. No ' +
              (account ? 'account change' : step ? 'report' : 'payment') +
              ' was recorded.',
          )
        }}
      >
        {account ? (
          <>
            <Scene />
            {!step && (
              <>
                <Field label="Public name">
                  <input placeholder="Ayesha Farms" required />
                </Field>
                <Field label="District">
                  <select>
                    <option>Faisalabad</option>
                  </select>
                </Field>
                <Field label="First activity">
                  <select>
                    <option>Sell</option>
                    <option>Buy</option>
                    <option>Transport</option>
                  </select>
                </Field>
              </>
            )}
            <Field label="Example username">
              <input autoComplete="off" placeholder="ayesha" required />
            </Field>
            <Button type="submit">
              {step ? 'Preview recovery request' : 'Preview registration'}
            </Button>
          </>
        ) : step ? (
          <Grid>
            <Stack>
              <Field label="What happened?">
                <select>
                  <option>Weight difference</option>
                  <option>Payment difference</option>
                  <option>Pickup missed</option>
                </select>
              </Field>
              <div className="pair">
                <Field label="Expected kg">
                  <input inputMode="numeric" name="expected" defaultValue="500" required />
                </Field>
                <Field label="Actual kg">
                  <input inputMode="numeric" name="actual" defaultValue="490" required />
                </Field>
              </div>
              <Field label="What should be checked?">
                <textarea required maxLength={500} placeholder="Please check the weigh slip." />
              </Field>
            </Stack>
            <Stack>
              <Note>
                Keep copies of your weight slips. Review the agreed terms with the other party
                before settling a difference.
              </Note>
              <Button type="submit">Preview report</Button>
            </Stack>
          </Grid>
        ) : (
          <Grid>
            <Stack>
              <Hero
                art="calc"
                label={balance != null && balance < 0 ? 'Overpayment' : 'Still due'}
                value={balance === null ? 'Check amount' : money(Math.abs(balance))}
                sub="Example order · Grade A wheat"
              />
              <div className="card">
                <Row label="Buyer owes">{money(x.gross_paisa)}</Row>
                <Row label="After seller costs">{money(x.net_paisa)}</Row>
              </div>
            </Stack>
            <Stack>
              <Field label="Received (Rs)">
                <input
                  inputMode="decimal"
                  value={paid}
                  onChange={(e) => change(e.target.value)}
                  required
                />
              </Field>
              <Note>
                Check the actual money received. The buyer owes the gross amount, even if you pay
                loading and freight separately.
              </Note>
              <Button type="submit" disabled={balance == null || balance < 0}>
                Preview receipt
              </Button>
              <Button
                look="outline"
                onClick={() => {
                  next(1)
                  set('')
                }}
              >
                Report a problem
              </Button>
            </Stack>
          </Grid>
        )}
        {message && <Note>{message}</Note>}
      </form>
      {close && (
        <Button look="plain" onClick={close}>
          Back to sign in
        </Button>
      )}
    </div>
  )
}
