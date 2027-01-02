import { useEffect, useState, useRef, type FormEvent } from 'react'
import {
  ChevronDown,
  CheckCircle2,
  LoaderCircle,
  Radar,
  RefreshCw,
  CircleAlert,
  ArrowRight,
  X,
  Activity,
  Radio,
} from 'lucide-react'
import { channels, type Channel, type Coverage, type TraceResult, urlKey } from './trace'
import { type Investigation, stamp, clock } from './model'
import { dedupe } from './data'
import { Brand, Modal, External } from './ui'

const logo = (name: Channel) => (name === 'Google News' ? 'News' : name)
const direct = (coverage: Coverage[]) =>
  coverage.some((c) => ['X', 'Reddit', 'YouTube'].includes(c.channel) && c.method === 'API')
const instructions: Partial<Record<Channel, [string, string]>> = {
  X: ['X_BEARER_TOKEN', 'https://docs.x.com/x-api/posts/search/introduction'],
  Reddit: [
    'REDDIT_USER_AGENT with REDDIT_ACCESS_TOKEN or REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET',
    'https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki',
  ],
  YouTube: ['YOUTUBE_API_KEY', 'https://developers.google.com/youtube/data/guides/authentication'],
}

export async function requestTrace(input: string, selected: Channel[], signal: AbortSignal) {
  const response = await fetch('/api/trace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-TraceLens': '1' },
    signal,
    body: JSON.stringify({ input, channels: selected }),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('The tracing service is unavailable. Try again in a moment.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'The search was unsuccessful.')
  return result as TraceResult
}

export function combineTrace(result: TraceResult, item?: Investigation) {
  const { trace, hits } = result
  const prior = item?.sources || []
  const excluded = new Set(item?.excluded)
  const next = dedupe(
    hits
      .filter((s) => !s.url || !excluded.has(urlKey(s.url)))
      .map((s) => ({ ...s, id: crypto.randomUUID() })),
    prior,
  )
  const claim = trace.seed?.title || trace.input
  const title = claim.length > 78 ? claim.slice(0, 75) + '…' : claim
  const saved: Investigation = {
    ...(item || { title, claim, id: crypto.randomUUID() }),
    sources: [...prior, ...next].slice(0, 500),
    query: trace.keywords,
    trace,
  }
  return { saved, added: saved.sources.length - prior.length }
}

function CoverageDetails({
  list,
  selected,
  toggle,
}: {
  list: Coverage[]
  selected?: Channel[]
  toggle?: (c: Channel) => void
}) {
  return (
    <div className="platform-list">
      {list.map((c) => (
        <label key={c.channel} className="platform-row">
          {toggle && (
            <input
              type="checkbox"
              checked={selected?.includes(c.channel)}
              onChange={() => toggle(c.channel)}
            />
          )}
          <Brand size={29} platform={logo(c.channel)} />
          <span className="stretch">
            <strong>{c.channel === 'Google News' ? 'News' : c.channel}</strong>{' '}
            <span className={'method ' + c.method}>{c.method}</span>
            <small>{c.detail}</small>
          </span>
          {!toggle && (
            <span className={c.state === 'unavailable' ? 'amber' : 'count'}>
              {c.state === 'unavailable' ? 'Unavailable' : c.count}
            </span>
          )}
        </label>
      ))}
    </div>
  )
}
function Setup() {
  return (
    <details className="key-setup">
      <summary>Connect direct platform APIs</summary>
      <p>
        The site owner can configure these variables as server secrets. Keep keys out of the browser.
        Direct searches can use paid credits or quota.
      </p>
      {Object.entries(instructions).map(([name, [vars, url]]) => (
        <p key={name}>
          <External href={url}>{name} access</External>
          <br />
          <code>{vars}</code>
        </p>
      ))}
    </details>
  )
}
function TraceSummary({ result }: { result: TraceResult }) {
  return (
    <div className="trace-summary">
      <p>
        Search terms <b>{result.trace.keywords}</b>
      </p>
      {result.trace.seed && (
        <div className="notice">
          <External href={result.trace.seed.url}>{result.trace.seed.title || 'Pasted link'}</External>
          <br />
          {result.trace.seed.author && <strong>{result.trace.seed.author} · </strong>}
          {result.trace.seed.note}
        </div>
      )}
      <CoverageDetails list={result.trace.coverage} />
      <p className="note">
        Counts show matches from this check after filtering and deduplication. A dated input link is
        included separately. The investigation keeps earlier results.
      </p>
      <Setup />
    </div>
  )
}
type Save = (i: Investigation) => Promise<void>
export function StartTrace({
  save,
  compact = false,
  paused = false,
}: {
  save: Save
  compact?: boolean
  paused?: boolean
}) {
  const [value, setValue] = useState('')
  const [selected, setSelected] = useState<Channel[]>([...channels])
  const [available, setAvailable] = useState<Coverage[]>([])
  const [settings, showSettings] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [empty, setEmpty] = useState<TraceResult>()
  const abort = useRef<AbortController | null>(null)
  useEffect(() => {
    fetch('/api/trace')
      .then((r) => r.json())
      .then((list) => {
        if (Array.isArray(list)) setAvailable(list)
      })
      .catch(() => {})
    return () => abort.current?.abort()
  }, [])
  const toggle = (channel: Channel) =>
    setSelected((old) => (old.includes(channel) ? old.filter((c) => c !== channel) : [...old, channel]))
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (pending || !selected.length || !value.trim()) return
    setPending(true)
    setError('')
    setEmpty(undefined)
    const controller = new AbortController()
    abort.current = controller
    try {
      const result = await requestTrace(value.trim(), selected, controller.signal)
      if (controller.signal.aborted) return
      if (!result.hits.length) {
        setEmpty(result)
        return
      }
      await save(combineTrace(result).saved)
      setValue('')
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : 'Unable to run trace.')
    } finally {
      setPending(false)
    }
  }
  const buttons = (
    <>
      <button
        className="platform-choice"
        type="button"
        disabled={pending}
        onClick={() => showSettings(true)}
        aria-label="Choose trace platforms"
      >
        <span className="brand-stack">
          {selected.slice(0, 3).map((name) => (
            <Brand key={name} size={22} platform={logo(name)} />
          ))}
        </span>
        {selected.length > 3
          ? '+' + (selected.length - 3)
          : selected.length
            ? 'Platforms'
            : 'Choose platforms'}
        <ChevronDown size={14} />
      </button>
      {pending ? (
        <button type="button" className="control" onClick={() => abort.current?.abort()}>
          <X size={15} />
          Cancel
        </button>
      ) : (
        <button disabled={!selected.length || paused} className="control primary" type="submit">
          Trace claim <ArrowRight size={16} />
        </button>
      )}
    </>
  )
  return (
    <div className={'trace-start ' + (compact ? 'inline-trace' : '')}>
      <form onSubmit={submit} className="trace-form">
        <div className="trace-input">
          {pending ? <LoaderCircle size={21} className="spin" /> : <Radar size={22} />}
          <input
            name="trace"
            aria-label="Claim or public link"
            placeholder="Paste a claim or public link to trace its spread…"
            value={value}
            disabled={pending}
            maxLength={2400}
            minLength={2}
            required
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
              setEmpty(undefined)
            }}
          />
        </div>
        <div className="trace-actions">{buttons}</div>
      </form>
      {pending && (
        <div className="trace-feedback" role="status">
          Checking sources and comparing publication times…
        </div>
      )}
      {error && (
        <div role="alert" className="notice error">
          {error}
        </div>
      )}
      {empty && (
        <div className="no-results">
          <div className="line">
            <strong>No dated matches found</strong>
            <button className="icon" onClick={() => setEmpty(undefined)} aria-label="Dismiss results">
              <X />
            </button>
          </div>
          <p>Try a distinctive phrase from the post or a few shorter keywords.</p>
          <TraceSummary result={empty} />
        </div>
      )}
      {(compact || direct(available)) && (
        <p className="note">
          Public links are read for metadata. Selected services receive search terms.{' '}
          {direct(available)
            ? 'Direct API calls may use credits or quota.'
            : 'Some platforms use indexes with limited coverage.'}
        </p>
      )}
      {settings && (
        <Modal title="Search coverage" close={() => showSettings(false)}>
          <p className="note">
            Choose where to search. An index can miss recent posts. Only public links should be
            submitted. News and index searches use Google News, with Bing News as a fallback.
          </p>
          <CoverageDetails
            list={
              available.length
                ? available
                : channels.map((channel) => ({
                    channel,
                    state: 'ready',
                    method: 'Feed',
                    count: 0,
                    detail: 'Connection status unavailable.',
                  }))
            }
            selected={selected}
            toggle={toggle}
          />
          <Setup />
          <div className="actions">
            <button
              className="control primary"
              disabled={!selected.length}
              onClick={() => showSettings(false)}
            >
              Use {selected.length} platforms
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function Monitor({
  item,
  update,
  paused,
}: {
  item: Investigation
  update: Save
  paused: boolean
}) {
  const trace = item.trace!
  const [details, showDetails] = useState(false)
  const [error, setError] = useState('')
  const [loading, busy] = useState(false)
  const intervalKey = 'trace.refresh.' + item.id
  const [minutes, period] = useState(() => {
    const saved = localStorage.getItem(intervalKey)
    return saved !== null && [0, 1, 2, 5, 15, 30].includes(Number(saved))
      ? Number(saved)
      : direct(trace.coverage)
        ? 0
        : 2
  })
  const [feedback, status] = useState('')
  const [shown, visible] = useState(!document.hidden)
  const running = useRef<AbortController | null>(null)
  const limited = trace.coverage.some((c) => c.state !== 'ok')
  const full = item.sources.length >= 500
  useEffect(() => {
    const check = () => visible(!document.hidden)
    document.addEventListener('visibilitychange', check)
    return () => {
      document.removeEventListener('visibilitychange', check)
      running.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (paused) running.current?.abort()
  }, [paused])
  async function refresh(auto = false) {
    if (running.current || full || paused) return
    const controller = new AbortController()
    running.current = controller
    busy(true)
    setError('')
    status('')
    try {
      if (auto) {
        const config: Coverage[] = await (
          await fetch('/api/trace', { signal: controller.signal })
        ).json()
        if (
          config.some(
            (c) =>
              direct([c]) &&
              trace.coverage.some((old) => old.channel === c.channel && old.method !== 'API'),
          )
        ) {
          period(0)
          localStorage.setItem(intervalKey, '0')
          setError(
            'New direct API access detected. Refresh manually to review coverage before enabling automatic checks.',
          )
          return
        }
      }
      const result = await requestTrace(
        trace.input,
        trace.coverage.map((c) => c.channel),
        controller.signal,
      )
      if (controller.signal.aborted) return
      const { saved, added } = combineTrace(result, item)
      await update(saved)
      if (result.trace.coverage.every((c) => c.state === 'unavailable'))
        setError('All providers were unavailable. Previous results retained.')
      else status(added ? added + ' added' : 'No new matches')
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Refresh failed.')
    } finally {
      busy(false)
      running.current = null
    }
  }
  useEffect(() => {
    if (!minutes || !shown || paused || details || loading || full) return
    const delay = minutes * 60_000
    const timeout = setTimeout(
      () => refresh(true),
      error ? delay : Math.max(500, trace.checked + delay - Date.now()),
    )
    return () => clearTimeout(timeout)
  }, [minutes, shown, paused, details, loading, full, trace, error])
  return (
    <section className="trace-monitor panel">
      <div className="monitor-row">
        <span className="monitor-time">
          {loading ? (
            <LoaderCircle className="spin" size={17} />
          ) : minutes && !full ? (
            <Radio size={17} />
          ) : (
            <Activity size={17} />
          )}
          {loading ? 'Checking sources…' : 'Checked ' + clock(trace.checked) + ' UTC'}
        </span>
        <button className="coverage-link" onClick={() => showDetails(true)}>
          {limited ? <CircleAlert size={14} /> : <CheckCircle2 size={14} />}
          {limited ? 'Limited coverage' : 'View coverage'}
          <ChevronDown size={14} />
        </button>
        <span className="spacer" />
        {feedback && <small role="status">{feedback}</small>}
        {!full && (
          <>
            <select
              aria-label="Automatic refresh"
              value={minutes}
              onChange={(e) => {
                period(Number(e.target.value))
                localStorage.setItem(intervalKey, e.target.value)
              }}
            >
              <option value={0}>Auto-refresh off</option>
              {[1, 2, 5, 15, 30].map((t) => (
                <option key={t} value={t}>
                  Every {t} min
                </option>
              ))}
            </select>
            <button
              className="control small-button"
              disabled={loading || paused}
              onClick={() => refresh()}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </>
        )}
      </div>
      {full && (
        <small>500 records reached. Remove records or start a new investigation to continue.</small>
      )}
      {trace.seed && !trace.seed.time && (
        <div className="undated">
          <External href={trace.seed.url}>Pasted link</External> {trace.seed.note}
        </div>
      )}
      {error && (
        <small className="danger" role="alert">
          {error}
        </small>
      )}
      {direct(trace.coverage) && minutes > 0 && (
        <small>
          Automatic searches consume provider credits or quota while this investigation is open.
        </small>
      )}
      {details && (
        <Modal title="Search coverage" close={() => showDetails(false)}>
          <p className="note">
            Last checked {stamp(trace.checked)}. Automatic checks pause when you leave this investigation
            or hide the tab.
          </p>
          <TraceSummary result={{ trace, hits: [] }} />
        </Modal>
      )}
    </section>
  )
}
