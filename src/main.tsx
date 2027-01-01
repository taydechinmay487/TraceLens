import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  Files,
  FolderOpen,
  LibraryBig,
  Plus,
  Search,
  Layers,
  FileJson,
  FileSpreadsheet,
  Printer,
  FlaskConical,
  Trash2,
  Check,
  Ellipsis,
  Pencil,
  ArrowLeft,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import './responsive.css'
import './live.css'
import { StartTrace, Monitor } from './Live'
import { urlKey } from './trace'
import { analyze, range, timeSort, type Investigation, type Signal, type Source } from './model'
import { example } from './demo'
import { loadCases, persist, download, report, toCSV } from './data'
import { Empty, Modal, Row } from './ui'
import PropagationMap from './Map'
import Ingest from './Ingest'
import { SourceTable, SaveButton, Overview, Confidence, Evidence, Methods } from './Evidence'

type Dialog =
  | 'new'
  | 'add'
  | 'signal'
  | 'preview'
  | 'case-list'
  | 'help'
  | 'account'
  | 'export'
  | 'score'
  | 'search'
  | 'source'
  | 'delete'
  | 'remove'
  | 'edit'
type Page = 'Investigations' | 'Source library' | 'Saved'
const navigation = [
  ['Investigations', FolderOpen],
  ['Source library', LibraryBig],
  ['Saved', Bookmark],
] as const
const get = (key: string) => localStorage.getItem('trace.' + key) || ''
const put = (key: string, value: string) => localStorage.setItem('trace.' + key, value)
function App() {
  const [items, setItems] = useState<Investigation[]>([example])
  const [active, setActive] = useState(get('active') || example.id)
  const [page, setPage] = useState<Page>('Investigations')
  const [modal, show] = useState<Dialog>()
  const [signal, setSignal] = useState<Signal>()
  const [source, setSource] = useState<Source>()
  const [photo, setPhoto] = useState<Source>()
  const [history, remember] = useState<Array<{ dialog: Dialog; source?: Source }>>([])
  const [filter, search] = useState('')
  const [bookmarks, saveBookmarks] = useState<string[]>(() => get('saved').split('|').filter(Boolean))
  const [user, setUser] = useState(get('name') || 'Local analyst')
  const [more, menu] = useState(false)
  const [toast, notify] = useState('')
  const [error, setError] = useState('')
  const item = items.find((i) => i.id === active) || example
  const data = useMemo(() => analyze(item.sources), [item])
  const all = useMemo(() => items.flatMap((i) => i.sources).sort(timeSort), [items])
  const owner = source ? items.find((i) => i.sources.includes(source)) || item : item
  const info = useMemo(() => (item === owner ? data : analyze(owner.sources)), [owner, item, data])
  const saved = (s: Source | Investigation) => bookmarks.includes(s.id)
  const toggle = (s: Source | Investigation) => {
    const next = saved(s) ? bookmarks.filter((id) => id !== s.id) : [...bookmarks, s.id]
    saveBookmarks(next)
    put('saved', next.join('|'))
    notify(saved(s) ? 'Removed from saved' : 'Added to saved')
  }
  function launch(d?: Dialog) {
    show(d)
    remember([])
    menu(false)
    setError('')
    search('')
    setSource(undefined)
  }
  function back() {
    const last = history.at(-1)
    if (!last) {
      launch()
      return
    }
    remember(history.slice(0, -1))
    show(last.dialog)
    setSource(last.source)
  }
  function child(d: Dialog) {
    if (modal) remember([...history, { dialog: modal, source }])
    show(d)
  }
  const open = (s: Source) => {
    setSource(s)
    child('source')
  }
  const preview = (s: Source) => {
    setPhoto(s)
    child('preview')
  }
  function view(i: Investigation) {
    launch()
    setPage('Investigations')
    setActive(i.id)
    put('active', i.id)
    window.scrollTo({ top: 0 })
  }
  async function save(i: Investigation) {
    await persist(i)
    setItems((prev) => [i, ...prev.filter((v) => v.id !== i.id)])
    view(i)
    notify('Investigation saved locally')
  }
  async function updateLive(i: Investigation) {
    await persist(i)
    setItems((prev) => prev.map((old) => (old.id === i.id ? i : old)))
  }
  async function remove() {
    try {
      if (modal === 'delete') {
        await persist(item.id)
        localStorage.removeItem('trace.refresh.' + item.id)
        setItems(items.filter((v) => v !== item))
        view(example)
        notify('Investigation deleted')
      } else
        await save({
          ...owner,
          sources: owner.sources.filter((v) => v !== source),
          excluded:
            owner.trace && source?.url
              ? [...(owner.excluded || []), urlKey(source.url)]
              : owner.excluded,
        })
    } catch {
      setError('Could not update local storage.')
    }
  }
  useEffect(() => {
    loadCases()
      .then((list) => setItems([...list, example]))
      .catch(() => notify('Unable to load local investigations.'))
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => notify(''), 2400)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !modal) {
        e.preventDefault()
        launch('search')
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [modal])
  useEffect(() => {
    document.title = (page === 'Investigations' ? item.title : page) + ' · TraceLens'
  }, [item, page])
  function exportAs(kind: string) {
    const filename =
      'tracelens-' +
      item.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 60)
    if (kind === 'json') download(filename + '.json', JSON.stringify(report(item, data), null, 2))
    if (kind === 'csv') download(filename + '.csv', toCSV(data), 'text/csv;charset=utf-8')
    launch()
    if (kind === 'print') setTimeout(() => window.print(), 100)
  }
  const match = (text: string) => text.toLowerCase().includes(filter.toLowerCase().trim())
  const found = items.filter((i) => match(i.title + ' ' + i.claim))
  const foundSources = all
    .filter((s) => match([s.author, s.platform, s.text, s.url].join(' ')))
    .slice(0, 40)
  const caseButton = (i: Investigation) => (
    <button key={i.id} className="case-row" onClick={() => view(i)}>
      {i.demo ? (
        <img src="/aurora.png" alt="" />
      ) : (
        <span className="case-icon">
          <FolderOpen size={20} />
        </span>
      )}
      <div className="stretch">
        <strong>{i.title}</strong>
        <small>
          {i.sources.length} source{i.sources.length !== 1 ? 's' : ''}
          {i.demo ? ' · Demo data' : ''}
        </small>
      </div>
      {i === item && page === 'Investigations' ? (
        <Check size={18} className="teal" />
      ) : (
        <ChevronRight size={16} />
      )}
    </button>
  )
  const newButton = (
    <button className="control primary new" onClick={() => launch('new')}>
      <Plus size={18} />
      <span>New investigation</span>
    </button>
  )
  const go = (p: Page) => {
    if (p === page && p === 'Investigations') launch('case-list')
    else {
      setPage(p)
      window.scrollTo({ top: 0 })
    }
  }
  return (
    <>
      <header>
        <div className="shell top">
          <button className="wordmark" onClick={() => view(item)}>
            <img src="/trace.svg" alt="" />
            TraceLens
          </button>
          <nav>
            {navigation.map(([name, Icon]) => (
              <button key={name} onClick={() => go(name)} className={page === name ? 'active' : ''}>
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          <div className="spacer" />
          <button
            className="global-search"
            aria-label="Search workspace"
            onClick={() => launch('search')}
          >
            <Search size={17} />
            <span>Search...</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="icon help"
            title="How TraceLens works"
            aria-label="How TraceLens works"
            onClick={() => launch('help')}
          >
            <CircleHelp />
          </button>
          <button
            className="avatar"
            title="Workspace settings"
            aria-label="Workspace settings"
            onClick={() => launch('account')}
          >
            {user
              .split(/\s+/)
              .map((s) => s[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </button>
        </div>
      </header>
      <main className="shell">
        {page === 'Investigations' ? (
          <>
            {!item.trace && <StartTrace save={save} paused={!!modal} />}
            <div className="intro">
              <div className="stretch">
                <div className="title-line">
                  <h1>
                    <button
                      onClick={() => launch('case-list')}
                      aria-label={'Switch investigation: ' + item.title}
                    >
                      {item.title}
                      <ChevronDown size={20} />
                    </button>
                  </h1>
                </div>
                <div className="meta">
                  <span>
                    <CalendarDays />
                    {range(data.sources[0].time, data.sources.at(-1)!.time)}
                  </span>
                  <i />
                  <span>
                    <Files />
                    {data.sources.length} source{data.sources.length !== 1 ? 's' : ''}
                  </span>
                  <i />
                  <span>
                    <Layers />
                    {data.platforms.length} platform{data.platforms.length !== 1 ? 's' : ''}
                  </span>
                  {item.demo && (
                    <>
                      <i />
                      <span className="demo">
                        <FlaskConical />
                        Demo data
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="intro-actions">
                <SaveButton label="investigation" active={saved(item)} action={() => toggle(item)} />
                <button className="control" onClick={() => launch('export')} aria-label="Export">
                  <Download size={16} />
                  <span>Export</span>
                </button>
                {newButton}
                {!item.demo && (
                  <div
                    className="menu-anchor"
                    onBlur={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget)) menu(false)
                    }}
                  >
                    <button
                      className="control icon"
                      onClick={() => menu(!more)}
                      aria-label="Investigation options"
                    >
                      <Ellipsis />
                    </button>
                    {more && (
                      <div className="popover more">
                        <button onClick={() => launch('add')}>
                          <Plus />
                          Add sources
                        </button>
                        <button onClick={() => launch('edit')}>
                          <Pencil />
                          Edit investigation
                        </button>
                        <button className="danger" onClick={() => launch('delete')}>
                          <Trash2 />
                          Delete investigation
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            {item.trace && (
              <Monitor key={'monitor-' + item.id} item={item} update={updateLive} paused={!!modal} />
            )}
            <div className="dashboard">
              <PropagationMap
                key={item.id + '-' + item.sources.length}
                data={data}
                open={open}
                explain={() => launch('help')}
              />
              <Overview
                item={item}
                data={data}
                open={open}
                preview={preview}
                signal={(s) => {
                  setSignal(s)
                  launch('signal')
                }}
                explain={() => launch('score')}
              />
            </div>
            <SourceTable
              key={active}
              data={data}
              sources={data.sources}
              open={open}
              saved={saved}
              toggle={toggle}
              add={item.demo ? undefined : () => launch('add')}
              title="Source trail"
            />
            <div className="print-only">
              <Confidence data={data} />
              {data.signals.map((s) => (
                <p key={s.name}>
                  {s.summary} {s.note}
                </p>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="intro">
              <div className="stretch">
                <h1>{page}</h1>
                <p className="muted">
                  {page === 'Saved'
                    ? 'Bookmarked investigations and sources'
                    : 'Source records across your investigations'}
                </p>
              </div>
              {newButton}
            </div>
            {page === 'Saved' && (
              <section className="panel saved-list">
                <h2>Investigations</h2>
                {items.some(saved) ? (
                  items.filter(saved).map(caseButton)
                ) : (
                  <Empty>Use the bookmark beside an investigation to keep it here.</Empty>
                )}
              </section>
            )}
            <SourceTable
              key={page}
              sources={page === 'Saved' ? all.filter(saved) : all}
              open={open}
              saved={saved}
              toggle={toggle}
              title={page === 'Saved' ? 'Saved sources' : 'All sources'}
            />
          </>
        )}
      </main>
      {(modal === 'new' || modal === 'add') && (
        <Ingest item={modal === 'add' ? item : undefined} close={() => launch()} save={save} />
      )}
      {modal === 'source' && source && (
        <Modal title="Source details" close={back} key={source.id}>
          {history.length > 0 && (
            <button className="textlink return" onClick={back}>
              <ArrowLeft size={15} />
              Back
            </button>
          )}
          <Evidence
            source={source}
            item={owner}
            data={info}
            preview={preview}
            open={open}
            saved={saved(source)}
            toggle={() => toggle(source)}
            remove={() => child('remove')}
            showCase={() => view(owner)}
          />
        </Modal>
      )}
      {modal === 'signal' && signal && (
        <Modal title={signal.name} close={back}>
          <div className="reader">
            <p>{signal.summary}</p>
            <div className="notice">{signal.note}</div>
            <h3>Supporting records ({signal.sources.length})</h3>
            {signal.sources.map((s) => (
              <Row key={s.id} s={s} open={open} />
            ))}
          </div>
        </Modal>
      )}
      {modal === 'score' && (
        <Modal title="Origin confidence" close={back}>
          <Confidence data={data} />
        </Modal>
      )}
      {modal === 'help' && (
        <Modal title="How TraceLens works" close={back}>
          <Methods />
        </Modal>
      )}
      {modal === 'preview' && photo && (
        <Modal title={photo.type === 'Video' ? 'Video frame' : 'Image preview'} close={back} wide>
          <img className="preview" src={photo.thumb} alt={photo.text} />
          <p className="note">
            {photo.via === 'Example'
              ? 'AI-generated example image for this fictional investigation.'
              : photo.fileInfo}
          </p>
          <Row s={photo} open={history.at(-1)?.dialog === 'source' ? back : open} />
        </Modal>
      )}
      {(modal === 'search' || modal === 'case-list') && (
        <Modal title={modal === 'search' ? 'Search workspace' : 'Investigations'} close={back}>
          <div className="searchbox">
            <Search size={17} />
            <input
              autoFocus
              aria-label="Search"
              placeholder={
                modal === 'search'
                  ? 'Search investigations, sources, claims...'
                  : 'Search investigations...'
              }
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="search-results">
            {found.map(caseButton)}
            {!found.length && <Empty>No matching investigations.</Empty>}
            {modal === 'search' && filter && (
              <>
                <h3>Sources</h3>
                {foundSources.length ? (
                  foundSources.map((s) => <Row key={s.id} s={s} open={open} />)
                ) : (
                  <Empty>No matching sources.</Empty>
                )}
              </>
            )}
          </div>
          <div className="actions">{newButton}</div>
        </Modal>
      )}
      {modal === 'account' && (
        <Modal title="Local workspace" close={back} small>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const v = String(new FormData(e.currentTarget).get('name')).trim()
              if (v) {
                setUser(v)
                put('name', v)
                launch()
              }
            }}
          >
            <label>
              Display name
              <input required maxLength={40} name="name" defaultValue={user} />
            </label>
            <p className="note">
              Your investigations and saved records are stored in this browser on this device. Export a
              copy to keep your work.
            </p>
            <div className="actions">
              <button className="control primary">Save changes</button>
            </div>
          </form>
        </Modal>
      )}
      {modal === 'export' && (
        <Modal title="Export investigation" close={back} small>
          <div className="export-options">
            {(
              [
                ['json', FileJson, 'Analysis report', 'JSON with all records, links and signals'],
                ['csv', FileSpreadsheet, 'Source table', 'CSV with all records and parent links'],
                ['print', Printer, 'Print summary', 'Map, claim, signals and confidence'],
              ] as const
            ).map(([key, Icon, label, desc]) => (
              <button key={key} onClick={() => exportAs(key)}>
                <Icon />
                <span className="stretch">
                  <strong>{label}</strong>
                  <small>{desc}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <p className="note">File exports include metadata and omit media files.</p>
        </Modal>
      )}
      {modal === 'edit' && (
        <Modal title="Edit investigation" close={back}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget),
                title = String(form.get('title')).trim(),
                claim = String(form.get('claim')).trim()
              if (title && claim)
                save({ ...item, title, claim }).catch(() => setError('Could not save your edits.'))
              else setError('Enter both a title and a claim.')
            }}
          >
            <label>
              Title
              <input required name="title" defaultValue={item.title} maxLength={120} />
            </label>
            <label>
              Claim
              <textarea required name="claim" rows={4} defaultValue={item.claim} maxLength={500} />
            </label>
            {error && <p className="notice">{error}</p>}
            <div className="actions">
              <button className="control primary">Save changes</button>
            </div>
          </form>
        </Modal>
      )}
      {(modal === 'delete' || modal === 'remove') && (
        <Modal
          title={modal === 'delete' ? 'Delete investigation?' : 'Remove this source?'}
          close={back}
          small
        >
          <p className="note">
            {modal === 'delete'
              ? 'All records in this investigation will be deleted from this browser.'
              : 'Removing this record will update the map and confidence score.'}{' '}
            This cannot be undone.
          </p>
          {error && <p className="notice">{error}</p>}
          <div className="actions">
            <button className="control" onClick={back}>
              Cancel
            </button>
            <button className="control danger" onClick={remove}>
              {modal === 'delete' ? 'Delete' : 'Remove'}
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
