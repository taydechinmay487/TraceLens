import { useRef, useState, type FormEvent } from 'react'
import {
  Search,
  Plus,
  FileUp,
  Globe,
  Download,
  LoaderCircle,
  Paperclip,
  ExternalLink,
  X,
  Radar,
} from 'lucide-react'
import {
  formats,
  platforms,
  stamp,
  httpUrl,
  type Source,
  type Investigation,
  type Format,
  type Platform,
} from './model'
import { dedupe, download, exampleFile, importData, inspectMedia } from './data'
import { Modal, Brand } from './ui'

import { StartTrace } from './Live'
const tabs = ['Search online', 'Manual entry', 'Import JSON']
function currentTime() {
  return new Date().toISOString().slice(0, 16)
}
export default function Ingest({
  item,
  close,
  save,
}: {
  item?: Investigation
  close: () => void
  save: (i: Investigation) => Promise<void>
}) {
  const [tab, setTab] = useState(item ? 0 : -1)
  const [claim, setClaim] = useState(item?.claim || '')
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState(item?.query || '')
  const [feeds, setFeeds] = useState(['Google News', 'Hacker News'])
  const [results, setResults] = useState<Source[] | null>(null)
  const [chosen, select] = useState<string[]>([])
  const [lastQuery, setLastQuery] = useState('')
  const [imported, setImported] = useState<Source[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [type, setType] = useState<Format>('Post')
  const [platform, setPlatform] = useState<Platform>('X')
  const [media, setMedia] = useState<Partial<Source>>({})
  const [manual, setManual] = useState({
    author: '',
    text: '',
    url: '',
    time: currentTime(),
    cites: '',
    media: '',
  })
  const file = useRef<HTMLInputElement>(null)
  const choices = results?.filter((r) => chosen.includes(r.id)) || []
  const handleError = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'Could not save your changes. Please try again.')
  async function find() {
    const term = query.trim() || claim.trim()
    if (term.length < 2 || term.length > 180 || !feeds.length)
      return setError('Enter 2–180 search characters and select at least one provider.')
    setBusy(true)
    setError('')
    setNotice('')
    select([])
    setResults(null)
    try {
      const params = new URLSearchParams({ q: term })
      feeds.forEach((f) => params.append('feed', f))
      const response = await fetch('/api/search?' + params)
      if (!response.ok) throw new Error()
      const { hits, failures }: { hits: Source[]; failures: string[] } = await response.json()
      const rows = dedupe(
        hits.map((s) => ({ ...s, id: crypto.randomUUID() })),
        item?.sources || [],
      )
      const msg = failures.length ? 'Unavailable providers: ' + failures.join(', ') + '. ' : ''
      setNotice(
        msg +
          (!rows.length
            ? 'No new results. Try different keywords, add a source manually or import a file.'
            : ''),
      )
      setLastQuery(term)
      setResults(rows)
    } catch {
      setError('Search is unavailable. Try again or add a source manually.')
    } finally {
      setBusy(false)
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    if (tab === 0 && !choices.length) {
      await find()
      return
    }
    if (!claim.trim()) return setError('Enter the claim you want to investigate.')
    let sources = tab === 2 ? imported : choices
    if (tab === 1) {
      if (!manual.author.trim() || !manual.text.trim())
        return setError('Enter a source name and a caption or excerpt.')
      const time = Date.parse(manual.time + 'Z')
      if (!Number.isFinite(time) || time < 0 || time > Date.now() + 60000)
        return setError('Enter a valid past date and time in UTC.')
      const url = httpUrl(manual.url),
        cites = httpUrl(manual.cites),
        mediaUrl = httpUrl(manual.media)
      if ((manual.url && !url) || (manual.cites && !cites) || (manual.media && !mediaUrl))
        return setError('Links must start with http:// or https://.')
      if (url && url === cites) return setError('A source cannot cite itself.')
      sources = [
        {
          id: crypto.randomUUID(),
          platform,
          type,
          author: manual.author.trim(),
          text: manual.text.trim(),
          time,
          url,
          cites,
          via: 'Manual',
          media: mediaUrl,
          ...media,
        },
      ]
    }
    const prior = item?.sources || []
    const added = dedupe(sources, prior)
    if (!added.length)
      return setError(
        sources.length ? 'These sources already exist.' : 'Add at least one source to continue.',
      )
    if (prior.length + added.length > 500)
      return setError('An investigation can contain up to 500 records.')
    setBusy(true)
    setError('')
    const description = claim.trim()
    const label =
      title.trim() || (description.length > 78 ? description.slice(0, 75) + '…' : description)
    try {
      await save({
        ...(item || { id: crypto.randomUUID(), claim: description, title: label }),
        sources: [...prior, ...added],
        query: tab === 0 ? lastQuery : item?.query,
      })
    } catch (e) {
      handleError(e)
      setBusy(false)
    }
  }
  const load = async (f?: File) => {
    if (!f) return
    setBusy(true)
    setError('')
    try {
      if (tab === 2) {
        setImported([])
        if (f.size > 8000000) throw new Error('Select a JSON file smaller than 8 MB.')
        const data = importData(JSON.parse(await f.text()))
        setImported(data.sources)
        if (!item) {
          setTitle(data.title)
          setClaim(data.claim || data.title || claim)
        }
      } else {
        setMedia({})
        setMedia(await inspectMedia(f))
      }
    } catch (e) {
      handleError(e)
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }
  const change = (field: keyof typeof manual, value: string) => setManual({ ...manual, [field]: value })
  return (
    <Modal title={item ? 'Add sources' : 'New investigation'} close={close}>
      <div className="tab-row">
        {!item && (
          <button
            className={tab === -1 ? 'active' : ''}
            type="button"
            disabled={busy}
            onClick={() => setTab(-1)}
          >
            <Radar size={15} />
            Trace
          </button>
        )}
        {tabs.map((t, i) => {
          const Icon = [Globe, Plus, FileUp][i]
          return (
            <button
              type="button"
              disabled={busy}
              key={t}
              className={tab === i ? 'active' : ''}
              onClick={() => {
                setTab(i)
                setError('')
              }}
            >
              <Icon size={15} />
              {t}
            </button>
          )
        })}
      </div>
      {tab === -1 ? (
        <StartTrace compact save={save} />
      ) : (
        <form onSubmit={submit} className="form source-form">
          {item ? (
            <strong className="existing">{item.title}</strong>
          ) : (
            <label>
              Claim or topic
              <textarea
                rows={2}
                maxLength={500}
                value={claim}
                placeholder="What claim do you want to trace?"
                onChange={(e) => {
                  setClaim(e.target.value)
                  setTitle('')
                }}
              />
            </label>
          )}
          {tab === 0 && (
            <>
              <label>
                Search keywords
                <div className="searchbox">
                  <Search size={17} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    maxLength={180}
                    placeholder={claim || 'Use the claim above or enter keywords'}
                  />
                </div>
              </label>
              <div className="options">
                {['Google News', 'Hacker News'].map((f) => (
                  <label key={f}>
                    <input
                      type="checkbox"
                      checked={feeds.includes(f)}
                      onChange={() =>
                        setFeeds(feeds.includes(f) ? feeds.filter((x) => x !== f) : [...feeds, f])
                      }
                    />
                    {f === 'Google News' ? 'Google News / Bing News' : f}
                  </label>
                ))}
              </div>
              {results === null && (
                <p className="note">
                  Only the search terms go to the selected providers. Review matches before adding them.
                  Public feeds cover a limited part of the web.
                </p>
              )}
              {notice && <div className="notice">{notice}</div>}
              {results && (
                <div>
                  <div className="line">
                    <strong>
                      {results.length} results for “{lastQuery}”
                    </strong>
                    <button type="button" disabled={busy} className="textlink" onClick={find}>
                      Search again
                    </button>
                  </div>
                  {!!results.length && (
                    <>
                      <div className="line subline">
                        Select relevant records only.
                        <button
                          type="button"
                          className="textlink"
                          onClick={() =>
                            select(chosen.length === results.length ? [] : results.map((s) => s.id))
                          }
                        >
                          {chosen.length === results.length ? 'Clear' : 'Select all'}
                        </button>
                      </div>
                      <div className="hits">
                        {results.map((s) => (
                          <div className="hit" key={s.id}>
                            <label>
                              <input
                                type="checkbox"
                                checked={chosen.includes(s.id)}
                                onChange={() =>
                                  select(
                                    chosen.includes(s.id)
                                      ? chosen.filter((x) => x !== s.id)
                                      : [...chosen, s.id],
                                  )
                                }
                              />
                              <Brand platform={s.platform} size={25} />
                              <span>
                                {s.text}
                                <small>
                                  {s.author} · {stamp(s.time)}
                                </small>
                              </span>
                            </label>
                            <a
                              href={s.url}
                              aria-label="Open search result"
                              target="_blank"
                              rel="noreferrer"
                            >
                              <ExternalLink size={16} />
                            </a>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
          {tab === 1 && (
            <>
              <div className="pair">
                <label>
                  Platform
                  <select value={platform} onChange={(e) => setPlatform(e.target.value as Platform)}>
                    {platforms.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Format
                  <select
                    aria-label="Format"
                    value={type}
                    onChange={(e) => {
                      setType(e.target.value as Format)
                      setMedia({})
                      change('media', '')
                    }}
                  >
                    {formats.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="pair">
                <label>
                  Source name
                  <input
                    maxLength={160}
                    required
                    value={manual.author}
                    placeholder="@account or publisher"
                    onChange={(e) => change('author', e.target.value)}
                  />
                </label>
                <label>
                  Published (UTC)
                  <input
                    required
                    type="datetime-local"
                    value={manual.time}
                    max={currentTime()}
                    onChange={(e) => change('time', e.target.value)}
                  />
                </label>
              </div>
              <label>
                Post, caption or article excerpt
                <textarea
                  required
                  maxLength={8000}
                  rows={3}
                  value={manual.text}
                  onChange={(e) => change('text', e.target.value)}
                  placeholder="Paste the original wording here"
                />
              </label>
              <label>
                Permalink
                <input
                  type="url"
                  value={manual.url}
                  placeholder="https://…  (optional, improves traceability)"
                  onChange={(e) => change('url', e.target.value)}
                />
              </label>
              <label>
                Cited source URL
                <input
                  type="url"
                  value={manual.cites}
                  placeholder="Original link if this record cites another"
                  onChange={(e) => change('cites', e.target.value)}
                />
              </label>
              {(type === 'Image' || type === 'Video') && (
                <>
                  <label>
                    Media URL
                    <input
                      type="url"
                      value={manual.media}
                      placeholder="Optional link to the media file"
                      onChange={(e) => change('media', e.target.value)}
                    />
                  </label>
                  <input
                    type="file"
                    hidden
                    ref={file}
                    accept={type === 'Image' ? 'image/png,image/webp,image/jpeg,image/avif' : 'video/*'}
                    onChange={(e) => load(e.target.files?.[0])}
                  />
                  {media.thumb ? (
                    <div className="attachment">
                      <img src={media.thumb} alt="Attachment preview" />
                      {media.fileInfo}
                      <button
                        type="button"
                        className="icon"
                        aria-label="Remove attachment"
                        onClick={() => setMedia({})}
                      >
                        <X />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="control"
                      type="button"
                      disabled={busy}
                      onClick={() => file.current?.click()}
                    >
                      <Paperclip size={16} />
                      Attach {type.toLowerCase()} for comparison
                    </button>
                  )}
                  <p className="note">
                    Files stay on this device. Only a preview and visual fingerprints are saved.
                  </p>
                </>
              )}
            </>
          )}
          {tab === 2 && (
            <>
              <input
                type="file"
                hidden
                ref={file}
                accept=".json,application/json"
                onChange={(e) => load(e.target.files?.[0])}
              />
              <button type="button" className="dropzone" onClick={() => file.current?.click()}>
                <FileUp />
                {imported.length
                  ? imported.length + ' records loaded · Choose another file'
                  : 'Choose JSON file'}
              </button>
              <p className="note">
                Include author, platform, type, text and time for each record. Add URLs and cited links
                to trace direct connections. Use ISO dates with a time zone.
              </p>
              <button
                type="button"
                className="textlink"
                onClick={() => download('source-template.json', JSON.stringify(exampleFile, null, 2))}
              >
                <Download size={15} />
                Download template
              </button>
            </>
          )}
          {error && (
            <div className="notice error" role="alert">
              {error}
            </div>
          )}
          <div className="actions">
            <button type="button" className="control" onClick={close}>
              Cancel
            </button>
            <button disabled={busy} className="control primary" type="submit">
              {busy ? (
                <LoaderCircle className="spin" size={17} />
              ) : tab === 0 && !choices.length ? (
                <Search size={16} />
              ) : (
                <Plus size={16} />
              )}
              {tab === 0 && !choices.length
                ? 'Search sources'
                : item
                  ? 'Add sources'
                  : 'Create investigation'}
              {tab === 0 && choices.length ? ' (' + choices.length + ')' : ''}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
