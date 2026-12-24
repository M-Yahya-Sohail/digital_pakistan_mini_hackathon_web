export const demo = import.meta.env.MODE === 'demo'
export const now = () => (demo ? Date.parse('2026-12-24T10:30:00Z') : Date.now())
export const expired = (s: string) => Date.parse(s) <= now()
export function paisa(v: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(v)) throw Error('Enter rupees with up to two decimal places.')
  const [a, b = ''] = v.split('.'),
    n = Number(a + b.padEnd(2, '0'))
  if (!Number.isSafeInteger(n)) throw Error('Amount is too large.')
  return n
}
export function weight(v: string) {
  if (!/^\d+$/.test(v) || +v < 1 || +v > 1000000) throw Error('Enter 1 to 1,000,000 whole kg.')
  return Number(v)
}
export const num = (n: number) => n.toLocaleString('en-US')
export const kg = (n: number) => num(n) + ' kg'
export const money = (n: number | null | undefined) =>
  n == null
    ? 'Unavailable'
    : (n < 0 ? '− ' : '') +
      'Rs ' +
      num(Math.trunc(Math.abs(n) / 100)) +
      (n % 100 ? '.' + String(Math.abs(n) % 100).padStart(2, '0') : '')
export const decimal = (n: number) => money(n).replace(/[Rs ,]/g, '')
export function at(s: string, ur = false) {
  const d = new Date(s),
    timeZone = 'Asia/Karachi'
  if (ur) {
    const day = d.toLocaleDateString('ur-PK', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone,
    })
    const clock = d.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    })
    return '\u2067' + day + '، وقت \u2066' + clock + '\u2069\u2069'
  }
  return d.toLocaleString('en-PK', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Karachi',
    hour12: true,
    year: 'numeric',
  })
}
export const local = (s: string, offset = 0) =>
  new Date(Date.parse(s) + 18000000 + offset).toISOString().slice(0, 16)
export const iso = (s: string) => new Date(s + ':00+05:00').toISOString()
export const key = () => crypto.randomUUID()
