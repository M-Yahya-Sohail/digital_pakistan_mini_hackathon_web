import { lazy, Suspense, useEffect, useState, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  HashRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  Navigate,
} from 'react-router-dom'
import {
  Home,
  Store,
  ClipboardList,
  MessageCircle,
  CircleHelp,
  Volume2,
  Globe,
  ChevronDown,
  Eye,
  EyeOff,
  LogOut,
} from 'lucide-react'
import { api, clearSession, Problem, type S } from '../api/client'
import { demo } from '../shared/format'
import {
  Context,
  Modal,
  Button,
  Note,
  Tabs,
  Field,
  Scene,
  Stack,
  Title,
  useApp,
  useT,
  Confirm,
} from '../shared/ui'
import { Landing, Market, Dashboard, Lot, Editor, Prices, Support } from '../features/Market'
import { OrderDetail } from '../features/orders/OrderDetail'
import { Inbox, Conversation } from '../features/deals/Conversation'
import { Transport, Compare } from '../features/transport/Transport'
import { Agreement } from '../features/slips/Agreement'
import { Brand, basket } from '../brand/Brand'
import './style.css'
const Walkthrough =
  import.meta.env.MODE === 'demo'
    ? lazy(() => import('../features/Walkthrough').then((m) => ({ default: m.Walkthrough })))
    : null
const accounts =
  import.meta.env.MODE !== 'demo'
    ? []
    : [
        ['ayesha', 'Ayesha · Seller'],
        ['mill', 'Faisalabad Flour Mill · Buyer'],
        ['truck', 'Truck B · Carrier'],
        ['sana', 'Sana · Seller'],
        ['local', 'Local grain buyer · Buyer'],
        ['ravi', 'Truck A · Carrier'],
      ]
type User = S['User']
function Header({ signed }: { signed: boolean }) {
  const { user, lang, ur, read } = useApp(),
    t = useT()
  const links = [
    ['/', t('Home', 'گھر'), Home],
    ['/market', t('Market', 'منڈی'), Store],
    ['/orders', t('Orders', 'آرڈر'), ClipboardList],
    ['/deals', t('Messages', 'پیغامات'), MessageCircle],
    ['/help', t('Help', 'مدد'), CircleHelp],
  ] as const
  return (
    <header>
      <div className="wrap">
        <Link to="/" className="home-link">
          <Brand />
        </Link>
        {signed && (
          <nav className="nav" aria-label={t('Main navigation', 'مرکزی فہرست')}>
            {links.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end={to === '/'}>
                <Icon />
                {label}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="tools">
          <button
            className="chip listening"
            onClick={read}
            aria-label={t('Listen', 'سنیں')}
            title={t('Read along with your screen reader', 'اسکرین ریڈر سے سنیں')}
          >
            <Volume2 />
            <span>{t('Listen', 'سنیں')}</span>
          </button>
          <button className="chip language" onClick={lang} lang={ur ? 'en' : 'ur'}>
            <Globe className="desktop" />
            {ur ? 'English' : 'اردو'}
          </button>
          {signed && (
            <Link
              to="/profile"
              className="circle avatar"
              aria-label={t('My account', 'میرا اکاؤنٹ')}
            >
              {user.alias.slice(0, 2).toUpperCase()}
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
function Auth({ login }: { login: (u: string, p: string) => Promise<void> }) {
  const t = useT(),
    [show, toggle] = useState(false),
    [busy, set] = useState(false),
    [error, fail] = useState(''),
    [help, assist] = useState(false)
  if (help && Walkthrough)
    return (
      <div className="narrow">
        <Suspense fallback="Loading…">
          <Walkthrough account close={() => assist(false)} />
        </Suspense>
      </div>
    )
  return (
    <section className="auth">
      <div className="welcome-art">
        <Scene />
        <div className="welcome-copy">
          <Brand />
          <p>
            {t(
              'Find local buyers, compare offers and share a truck.',
              'مقامی خریدار تلاش کریں، پیشکشوں کا موازنہ کریں اور مل کر گاڑی بک کریں۔',
            )}
          </p>
        </div>
      </div>
      <div className="login-panel">
        <Title sub={t('Sign in to manage your orders.', 'اپنے آرڈر دیکھنے کے لیے سائن ان کریں۔')}>
          {t('Welcome back', 'خوش آمدید')}
        </Title>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            set(true)
            try {
              await login(String(f.get('username')), String(f.get('password') ?? ''))
            } catch (err) {
              fail((err as Error).message)
            } finally {
              set(false)
            }
          }}
        >
          {demo ? (
            <Field label={t('Choose a demo account', 'نمونہ اکاؤنٹ منتخب کریں')}>
              <select name="username">
                {accounts.map(([a, b]) => (
                  <option key={a} value={a}>
                    {b}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <>
              <Field label={t('Username', 'صارف کا نام')}>
                <input name="username" autoComplete="username" required />
              </Field>
              <Field label={t('Password', 'پاس ورڈ')}>
                <span className="relative block">
                  <input
                    name="password"
                    type={show ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    className="pe-14"
                  />
                  <button
                    className="absolute end-2 top-1.5 circle"
                    type="button"
                    aria-label={show ? 'Hide password' : 'Show password'}
                    onClick={() => toggle(!show)}
                  >
                    {show ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </Field>
            </>
          )}
          {error && <Note warn>{error}</Note>}
          <Button type="submit" disabled={busy}>
            {busy ? '…' : t('Sign in', 'سائن ان کریں')}
          </Button>
          <Button look="plain" onClick={() => assist(!help)}>
            {t('Need an account or a password reset?', 'اکاؤنٹ کی مدد چاہیے؟')}
          </Button>
          {help && (
            <Note>
              {t(
                'Ask the Rizq Bazaar team for an account or password reset. Keep your password private.',
                'اکاؤنٹ یا پاس ورڈ کی مدد کے لیے رزق بازار کی ٹیم سے رابطہ کریں۔ اپنا پاس ورڈ کسی کو نہ دیں۔',
              )}
            </Note>
          )}
          <Note>
            {t(
              'Using a shared phone? Sign out when you finish.',
              'مشترکہ فون پر کام کے بعد سائن آؤٹ کریں۔',
            )}
          </Note>
        </form>
      </div>
    </section>
  )
}
function Profile() {
  const { user, role, swap, logout, lang, ur } = useApp()
  return (
    <>
      <Title back="/">Profile and settings</Title>
      <div className="narrow">
        <Stack>
          <h2>{user.alias}</h2>
          <Field label="Active role">
            <select value={role} onChange={(e) => swap(e.target.value)}>
              {user.roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
          <Tabs
            value={+ur}
            items={['English', 'اردو']}
            onChange={(n) => {
              if (n !== +ur) lang()
            }}
          />
          <Note>
            Only share your approximate collection area. Never share a sign-in code in chat.
          </Note>
          <Button onClick={logout}>
            <LogOut /> Sign out
          </Button>
          {demo && (
            <Confirm
              danger
              label="Reset demo"
              submit={async () => {
                ;(await import('../api/mock')).resetDemo()
                location.href = location.pathname
                location.reload()
              }}
            >
              Remove the fictional orders and changes made on this device and restore the sample
              market.
            </Confirm>
          )}
        </Stack>
      </div>
    </>
  )
}
class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <div className="stack">
        <Note warn>We could not display this page. Check the data connection.</Note>
        <Button to="/">Return home</Button>
      </div>
    ) : (
      this.props.children
    )
  }
}
function App() {
  const path = useLocation(),
    go = useNavigate()
  const [ur, language] = useState(localStorage.getItem('lang') === 'ur'),
    [user, set] = useState<User | null>(),
    [role, choose] = useState<User['roles'][number]>('seller'),
    [error, fail] = useState(''),
    [pick, open] = useState(false),
    [reader, show] = useState(''),
    [pending, lock] = useState(sessionStorage.getItem('logout-pending') === 'yes')
  const t = (en: string, u: string) => (ur ? u : en)
  function identify(u: User) {
    set(u)
    choose(u.roles[0])
    fail('')
  }
  async function init() {
    fail('')
    set(undefined)
    try {
      identify(await api('me'))
    } catch (e) {
      if (e instanceof Problem && e.code === 'UNAUTHENTICATED') {
        set(null)
        try {
          await api('csrf')
        } catch {
          fail('Sign-in service unavailable.')
        }
      } else fail('Cannot reach the marketplace API. Check your connection or the Django server.')
    }
  }
  useEffect(() => {
    if (!pending) init()
    else fail('Server sign-out is still pending. Reconnect and try again.')
    function expire() {
      clearSession()
      set(null)
      show('')
      open(false)
      fail('Your session ended. Sign in again.')
    }
    function resume(e: PageTransitionEvent) {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', resume)
    window.addEventListener('expired', expire)
    return () => {
      window.removeEventListener('expired', expire)
      window.removeEventListener('pageshow', resume)
    }
  }, [])
  useEffect(() => {
    document.title =
      (ur ? 'رزق بازار' : 'Rizq Bazaar') + (demo ? (ur ? ' · نمونہ' : ' · Demo') : '')
    document.documentElement.lang = ur ? 'ur' : 'en'
    document.documentElement.dir = ur ? 'rtl' : 'ltr'
    localStorage.setItem('lang', ur ? 'ur' : 'en')
  }, [ur])
  useEffect(() => {
    window.scrollTo(0, 0)
    show('')
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
  }, [path.key, user])
  async function logout() {
    clearSession()
    sessionStorage.setItem('logout-pending', 'yes')
    set(null)
    lock(true)
    fail('')
    show('')
    open(false)
    try {
      await api('logout')
      finish()
    } catch (e) {
      if ((e as Problem).code === 'UNAUTHENTICATED') finish()
      else fail('Server sign-out is still pending. Reconnect and try again.')
    }
    function finish() {
      sessionStorage.removeItem('logout-pending')
      lock(false)
      go('/login', { replace: true })
    }
  }
  async function login(username: string, password: string) {
    clearSession()
    const u = await api('login', { body: { username, password } })
    identify(u)
    open(false)
    if (path.pathname === '/login' || user) go('/', { replace: true })
  }
  function swap(name: string) {
    if (user?.roles.includes(name as typeof role)) {
      choose(name as typeof role)
      go('/')
    } else if (demo) open(true)
    else go('/profile')
  }
  const signed = !!user && !pending
  return (
    <Context.Provider
      value={{
        user: user!,
        role,
        ur,
        lang: () => language(!ur),
        logout,
        swap,
        read: () => show(document.querySelector('main')?.innerText || ''),
      }}
    >
      <Header signed={signed} />
      {demo && (
        <div className="demo">
          <span className="demo-label">{t('Demo · Sample data', 'نمونہ ڈیٹا')}</span>
          {user && (
            <bdi className="demo-user">
              {user.alias} ·{' '}
              {t(role, { seller: 'فروخت کنندہ', buyer: 'خریدار', carrier: 'ٹرانسپورٹر' }[role])}
            </bdi>
          )}{' '}
          {user && (
            <button onClick={() => open(true)}>
              {t('Switch account', 'اکاؤنٹ بدلیں')}
              <ChevronDown />
            </button>
          )}
        </div>
      )}
      {user?.is_demo && !demo && (
        <div className="demo">{t('Demo account · Sample data', 'نمونہ اکاؤنٹ · نمونہ ڈیٹا')}</div>
      )}
      <main tabIndex={-1} key={(user?.id ?? 'guest') + role}>
        {pending ? (
          <Stack>
            {error ? (
              <>
                <Note warn>{error}</Note>
                <Button onClick={logout}>Retry sign out</Button>
              </>
            ) : (
              <p>Signing out…</p>
            )}
          </Stack>
        ) : user === undefined ? (
          <div className="narrow stack">
            {error ? (
              <>
                <Note warn>{error}</Note>
                <Button onClick={init}>Reconnect</Button>
              </>
            ) : (
              <p role="status">{t('Opening Rizq Bazaar…', 'رزق بازار کھل رہا ہے…')}</p>
            )}
          </div>
        ) : !user ? (
          <>
            {error && <Note warn>{error}</Note>}
            <Auth login={login} />
          </>
        ) : (
          <Boundary key={path.key}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/market" element={<Market />} />
              <Route path="/prices" element={<Prices />} />
              <Route path="/lots/new" element={<Editor />} />
              <Route path="/lots/:id" element={<Lot />} />
              <Route path="/lots/:id/edit" element={<Editor />} />
              <Route path="/orders" element={<Dashboard />} />
              <Route path="/orders/new" element={<Editor order />} />
              <Route path="/orders/:id" element={<OrderDetail />} />
              <Route path="/deals" element={<Inbox />} />
              <Route path="/deals/:id" element={<Conversation />} />
              <Route path="/compare/:id" element={<Compare />} />
              <Route path="/transport" element={<Transport />} />
              <Route path="/agreements/:id" element={<Agreement />} />
              <Route path="/help" element={<Support />} />
              {Walkthrough && (
                <Route
                  path="/practice"
                  element={
                    <Suspense fallback="Loading…">
                      <Walkthrough />
                    </Suspense>
                  }
                />
              )}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Boundary>
        )}
      </main>
      {demo && pick && (
        <Modal title={t('Switch demo account', 'نمونہ اکاؤنٹ بدلیں')} close={() => open(false)}>
          {accounts.map(([a, b]) => (
            <Button
              key={a}
              look={user?.alias === b.split(' ·')[0] ? 'soft' : 'outline'}
              onClick={() => login(a, '')}
            >
              {b}
            </Button>
          ))}
          <Button look="plain" onClick={logout}>
            Sign out
          </Button>
        </Modal>
      )}
      {reader && (
        <Modal title={t('Read along', 'تفصیل سنیں')} close={() => show('')}>
          <Note>
            {t(
              'Use your device’s screen reader to listen.',
              'سننے کے لیے فون کا اسکرین ریڈر استعمال کریں۔',
            )}
          </Note>
          <article className="whitespace-pre-line text-lg" role="status" tabIndex={0}>
            {reader}
          </article>
          <Button onClick={() => show('')}>{t('Go back', 'واپس')}</Button>
        </Modal>
      )}
    </Context.Provider>
  )
}
const favicon = document.createElement('link')
favicon.rel = 'icon'
favicon.type = 'image/svg+xml'
favicon.href = basket
document.head.append(favicon)
const Router = location.protocol === 'file:' ? HashRouter : BrowserRouter
createRoot(document.getElementById('root')!).render(
  <Router>
    <App />
  </Router>,
)
