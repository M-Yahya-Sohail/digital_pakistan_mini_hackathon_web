import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode as N,
  type ComponentProps,
} from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Info,
  TriangleAlert,
  X,
  LoaderCircle,
  Volume2,
} from 'lucide-react'
import { Problem, type S } from '../api/client'
import { kg } from './format'
export const Context = createContext<{
  user: S['User']
  role: S['User']['roles'][number]
  ur: boolean
  lang: () => void
  logout: () => void
  swap: (role: string) => void
  read: () => void
}>(null!)
export const useApp = () => useContext(Context)
export const useT = () => {
  const { ur } = useApp()
  return (en: string, urdu: string) => (ur ? urdu : en)
}
const pics = import.meta.glob('../art/*.webp', { eager: true, import: 'default' }) as Record<
  string,
  string
>
export function Art({ name, cls = '' }: { name: string; cls?: string }) {
  return (
    <img
      src={pics['../art/' + name + '.webp']}
      alt=""
      className={cls + ' ' + (name === 'scene' ? 'scene' : 'art')}
    />
  )
}
export const Scene = () => <Art name="scene" />
export function Title({
  children,
  sub,
  back,
  label,
}: {
  children: N
  sub?: N
  back?: string
  label?: string
}) {
  const t = useT()
  return (
    <div className="heading">
      {back && (
        <Link to={back} className="back">
          <ArrowLeft />
          {label ?? t('Back', 'واپس')}
        </Link>
      )}
      <h1 tabIndex={-1}>{children}</h1>
      {sub && <p>{sub}</p>}
    </div>
  )
}
export const Grid = ({ children }: { children: N }) => <div className="grid2">{children}</div>
export const Stack = ({ children }: { children: N }) => <div className="stack">{children}</div>
export function Button({
  to,
  children,
  look = '',
  className = '',
  ...props
}: ComponentProps<'button'> & { to?: string; look?: string }) {
  const cls = 'btn ' + look + ' ' + className
  return to ? (
    <Link to={to} className={cls}>
      {children}
      {look === '' && <ArrowRight />}
    </Link>
  ) : (
    <button type="button" className={cls} {...props}>
      {children}
    </button>
  )
}
export function Note({ children, warn = false }: { children: N; warn?: boolean }) {
  return (
    <div className={'note ' + (warn ? 'warn' : '')} role={warn ? 'alert' : 'status'}>
      {warn ? <TriangleAlert /> : <Info />}
      <div>{children}</div>
    </div>
  )
}
export const Row = ({
  label,
  children,
  bold = false,
}: {
  label: N
  children: N
  bold?: boolean
}) => (
  <div className={'row ' + (bold ? 'total' : '')}>
    <span>{label}</span>
    <bdi>{children}</bdi>
  </div>
)
export const Tile = ({
  to,
  art,
  title,
  desc,
  price,
}: {
  to: string
  art?: string
  title: N
  desc?: N
  price?: N
}) => (
  <Link className="tile card" to={to}>
    {art && <Art name={art} />}
    <div className="grow">
      <h3>{title}</h3>
      {desc && <p>{desc}</p>}
      {price && <strong>{price}</strong>}
    </div>
    <ChevronRight />
  </Link>
)
export function Hero({
  art = 'bags',
  label,
  value,
  sub,
  color = 'cream',
}: {
  art?: string
  label: N
  value: N
  sub?: N
  color?: string
}) {
  return (
    <div className={'hero ' + color}>
      <div>
        <b>{label}</b>
        <h2>
          <bdi>{value}</bdi>
        </h2>
        {sub && <p>{sub}</p>}
      </div>
      <Art name={art} />
    </div>
  )
}
export const Field = ({ label, children }: { label: N; children: N }) => (
  <label className="field">
    {label}
    {children}
  </label>
)
export function Tabs({
  items,
  value,
  onChange,
}: {
  items: string[]
  value: number
  onChange: (n: number) => void
}) {
  return (
    <div className="tabs">
      {items.map((x, i) => (
        <button type="button" key={x} aria-pressed={value === i} onClick={() => onChange(i)}>
          {x}
        </button>
      ))}
    </div>
  )
}
export function Progress({ o }: { o: S['Order'] }) {
  const t = useT()
  return (
    <div className="card stack">
      <div className="between">
        <h3>
          {o.remaining_quantity_kg
            ? kg(o.remaining_quantity_kg) + t(' still needed', ' درکار ہے')
            : t('All stock reserved', 'تمام گندم محفوظ ہے')}
        </h3>
        <mark>{o.progress_percent}%</mark>
      </div>
      <progress max={100} value={o.progress_percent} aria-label="Reserved" />
      <div className="between">
        <span>
          {kg(o.reserved_quantity_kg)} / {kg(o.required_quantity_kg)}
        </span>
        <b>
          {o.contributors_count} {t('growers', 'کسان')}
        </b>
      </div>
    </div>
  )
}
export function Modal({ title, close, children }: { title: N; close: () => void; children: N }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-labelledby="modal-title">
      <div className="stack">
        <div className="between">
          <h2 id="modal-title">{title}</h2>
          <button type="button" className="circle" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function useRead<T>(load: (s: AbortSignal) => Promise<T>, id = '', poll = 0) {
  const [refresh, bump] = useState(0),
    [state, set] = useState<{ id: string; data?: T; error?: string }>({ id })
  useEffect(() => {
    const c = new AbortController()
    let timer: ReturnType<typeof setTimeout>,
      delay = poll,
      busy = false
    async function run() {
      if (busy || c.signal.aborted) return
      busy = true
      try {
        const data = await load(c.signal)
        if (!c.signal.aborted) set({ id, data })
        delay = poll
      } catch (e) {
        if (!c.signal.aborted)
          set((old) => ({
            id,
            data: poll && old.id === id ? old.data : undefined,
            error: (e as Error).message,
          }))
        delay = Math.min(30000, delay * 2)
      } finally {
        busy = false
        if (poll && !c.signal.aborted && !document.hidden) timer = setTimeout(run, delay)
      }
    }
    function visibility() {
      clearTimeout(timer)
      if (!document.hidden) run()
    }
    if (poll) document.addEventListener('visibilitychange', visibility)
    run()
    return () => {
      c.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [id, refresh, poll])
  const reload = () => bump((n) => n + 1)
  const data = state.id === id ? state.data : undefined
  const wait =
    state.id === id && state.error ? (
      <div className="stack">
        <Note warn>{state.error}</Note>
        <Button onClick={reload}>Try again</Button>
      </div>
    ) : (
      <div role="status" className="loading">
        <LoaderCircle className="animate-spin" /> Loading…
      </div>
    )
  return { data, reload, wait, error: state.error }
}
export function useAction(refresh?: () => void) {
  const [pending, set] = useState(false),
    [msg, show] = useState(''),
    [retry, save] = useState<null | (() => void)>(null)
  const busy = useRef(false),
    active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  const run = async (task: () => Promise<unknown>, success = '') => {
    if (busy.current) return
    busy.current = true
    set(true)
    show('')
    save(null)
    try {
      await task()
      if (active.current) {
        show(success)
        refresh?.()
      }
    } catch (e) {
      if (!active.current) return
      const err = e as Problem
      if (err.name === 'AbortError') return
      show(err.code === 'CSRF' ? 'Session token expired. Review and try again.' : err.message)
      if (err.code === 'NETWORK') save(() => () => run(task, success))
      if (['STALE', 'CAPACITY', 'SUPERSEDED', 'NETWORK', 'EXPIRED', 'CLOSED'].includes(err.code))
        refresh?.()
    } finally {
      busy.current = false
      set(false)
    }
  }
  const feedback = pending ? (
    <p role="status" className="loading">
      <LoaderCircle className="animate-spin" />
      Checking your request…
    </p>
  ) : msg ? (
    <div className="stack">
      <Note warn={!!retry}>{msg}</Note>
      {retry && (
        <Button look="outline" onClick={retry}>
          Retry the same request
        </Button>
      )}
    </div>
  ) : null
  return { pending, run, feedback, show }
}
export function Reader() {
  const { read } = useApp(),
    t = useT()
  return (
    <Button look="soft" onClick={read}>
      <Volume2 />
      {t('Listen to this slip', 'حساب سنیں')}
    </Button>
  )
}
export function Confirm({
  label,
  children,
  submit,
  danger = false,
  disabled = false,
}: {
  label: string
  children: N
  submit: () => void
  danger?: boolean
  disabled?: boolean
}) {
  const [open, set] = useState(false)
  const t = useT()
  return (
    <>
      <Button disabled={disabled} look={danger ? 'danger' : ''} onClick={() => set(true)}>
        {label}
      </Button>
      {open && (
        <Modal title={label + '?'} close={() => set(false)}>
          {children}
          <Button
            look={danger ? 'danger' : ''}
            onClick={() => {
              set(false)
              submit()
            }}
          >
            <Check />
            {t('Confirm', 'تصدیق کریں')}
          </Button>
          <Button look="plain" onClick={() => set(false)}>
            {t('Cancel', 'واپس')}
          </Button>
        </Modal>
      )}
    </>
  )
}
