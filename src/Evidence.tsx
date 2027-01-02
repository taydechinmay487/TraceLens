import { useState } from 'react'
import {
  Info,
  ChevronRight,
  Radio,
  Copy,
  TriangleAlert,
  Images,
  Flag,
  Search,
  Plus,
  Bookmark,
  Scan,
  FileText,
  ArrowDownUp,
  ChevronLeft,
  Link2,
  GitBranch,
  Trash2,
  ArrowRight,
} from 'lucide-react'
import {
  formats,
  platforms,
  stamp,
  type Analysis,
  type Source,
  type Investigation,
  type Signal,
} from './model'
import { Brand, Empty, External, Row, types } from './ui'

const signalIcons = {
  burst: Radio,
  media: Images,
  text: Copy,
  chronology: TriangleAlert,
  uncertain: Flag,
}
const strength = (n: number) => (n >= 80 ? 'High' : n >= 50 ? 'Moderate' : 'Low')
export function Overview({
  item,
  data,
  open,
  signal,
  explain,
  preview,
}: {
  item: Investigation
  data: Analysis
  open: (s: Source) => void
  signal: (s: Signal) => void
  explain: () => void
  preview: (s: Source) => void
}) {
  const photo = data.sources.find((s) => s.thumb)
  const { origin, confidence, signals } = data
  const citations = data.edges.filter((e) => e.kind === 'Citation').length
  return (
    <aside className="insights">
      <section className="panel overview">
        <h2>Claim overview</h2>
        {photo && (
          <button
            className="image-cover"
            onClick={() => preview(photo)}
            aria-label="Inspect claim image"
          >
            <img
              src={photo.thumb}
              alt={
                item.demo
                  ? 'Illustrative aurora over the New York skyline'
                  : 'First available source media'
              }
            />
            <span>
              <Scan size={16} />
            </span>
          </button>
        )}
        <p className="claim">“{item.claim}”</p>
        {!photo && (
          <div className="connection-summary">
            <div className="line">
              <span>Direct citations</span>
              <strong>{citations}</strong>
            </div>
            <div className="line">
              <span>Inferred connections</span>
              <strong>{data.edges.length - citations}</strong>
            </div>
            <div className="line">
              <span>Records with source links</span>
              <strong>
                {data.sources.filter((s) => s.url).length} of {data.sources.length}
              </strong>
            </div>
            {item.trace ? (
              <small>Search matches are candidates. Only supported connections appear on the map.</small>
            ) : (
              !data.edges.length && (
                <small>Add supporting records or cited links to trace connections.</small>
              )
            )}
          </div>
        )}
        <button className="confidence" onClick={explain}>
          <span className="line">
            <span>
              Origin confidence <Info size={14} />
            </span>
            <strong className={confidence >= 80 ? 'teal' : 'amber'}>
              {strength(confidence)} · {confidence}%
            </strong>
          </span>
          <span className="gauge">
            <span
              style={{
                width: confidence + '%',
                background: confidence >= 80 ? 'var(--teal)' : '#d99835',
              }}
            />
          </span>
        </button>
        <div className="earliest">
          <div className="key">
            <Flag size={14} />
            {item.trace
              ? 'Earliest dated match'
              : data.hasReference
                ? 'Earliest documented source'
                : 'Earliest reported source'}
          </div>
          <button onClick={() => open(origin)}>
            <Brand platform={origin.platform} size={35} />
            <div className="stretch">
              <strong className="truncate">{origin.author}</strong>
              <small>{stamp(origin.time)}</small>
            </div>
            <ChevronRight size={17} />
          </button>
        </div>
      </section>
      <section className="panel signals">
        <h2>
          Detected signals <span className="badge">{signals.length}</span>
        </h2>
        {signals.length === 0 && (
          <p className="note">
            No patterns detected in these records. Additional sources may reveal more connections.
          </p>
        )}
        {signals.map((s) => {
          const Icon = signalIcons[s.kind]
          return (
            <button key={s.kind} onClick={() => signal(s)} className="signal">
              <i className={s.kind}>
                <Icon size={17} />
              </i>
              <span>{s.name}</span>
              <ChevronRight size={16} />
            </button>
          )
        })}
      </section>
    </aside>
  )
}
interface SourceTableProps {
  sources: Source[]
  open: (s: Source) => void
  saved: (s: Source) => boolean
  toggle: (s: Source) => void
  add?: () => void
  data?: Analysis
  title: string
}
export function SourceTable({ sources, open, saved, toggle, add, data, title }: SourceTableProps) {
  const [filter, setFilter] = useState('')
  const [type, setType] = useState('All types')
  const [platform, setPlatform] = useState('All platforms')
  const [oldest, setOldest] = useState(true)
  const [page, setPage] = useState(0)
  const results = sources.filter(
    (s) =>
      (type === 'All types' || type === s.type) &&
      (platform === 'All platforms' || platform === s.platform) &&
      [s.author, s.text, s.platform, s.type, s.url, s.id]
        .join(' ')
        .toLowerCase()
        .includes(filter.toLowerCase().trim()),
  )
  if (!oldest) results.reverse()
  const n = results.length
  const p = Math.min(page, Math.max(0, Math.ceil(n / 10) - 1))
  const connections = new Map(data?.edges.map((edge) => [edge.to, edge.kind]))
  return (
    <section className="panel table-panel">
      <div className="table-toolbar">
        <h2>
          {title} <span className="badge">{n}</span>
        </h2>
        <div className="spacer" />
        <div className="searchbox compact">
          <Search size={16} />
          <input
            aria-label="Search sources"
            placeholder="Search sources..."
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
            }}
          />
        </div>
        <select
          value={platform}
          aria-label="Filter sources by platform"
          onChange={(e) => {
            setPlatform(e.target.value)
            setPage(0)
          }}
        >
          {['All platforms', ...platforms.filter((t) => sources.some((s) => s.platform === t))].map(
            (f) => (
              <option key={f}>{f}</option>
            ),
          )}
        </select>
        <select
          value={type}
          aria-label="Filter sources by type"
          onChange={(e) => {
            setType(e.target.value)
            setPage(0)
          }}
        >
          {['All types', ...formats].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        {add && (
          <button className="control small-button" onClick={add}>
            <Plus size={15} />
            Add sources
          </button>
        )}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Type</th>
              <th>Content</th>
              {data && <th>Connection</th>}
              <th>
                <button
                  className="sort"
                  onClick={() => {
                    setOldest(!oldest)
                    setPage(0)
                  }}
                >
                  Published (UTC)
                  <ArrowDownUp size={13} />
                </button>
              </th>
              <th aria-label="Save" />
            </tr>
          </thead>
          <tbody>
            {results.slice(p * 10, p * 10 + 10).map((s) => {
              const Format = types[s.type]
              return (
                <tr key={s.id} onClick={() => open(s)}>
                  <td>
                    <button
                      className="td-source"
                      onClick={(e) => {
                        e.stopPropagation()
                        open(s)
                      }}
                    >
                      <Brand platform={s.platform} size={29} />
                      <span className="truncate">
                        {s.author}
                        {!data && s.via === 'Example' && <small>Demo data</small>}
                      </span>
                    </button>
                  </td>
                  <td>
                    <span className="td-type">
                      <Format size={14} />
                      {s.type}
                    </span>
                  </td>
                  <td>
                    <div className="excerpt" title={s.text}>
                      {s.text}
                    </div>
                  </td>
                  {data && (
                    <td>
                      {data.origin === s ? (
                        <span className="origin-badge">Earliest source</span>
                      ) : (
                        connections.get(s) || 'Unlinked'
                      )}
                    </td>
                  )}
                  <td>{stamp(s.time).replace(' UTC', '')}</td>
                  <td>
                    <SaveButton active={saved(s)} action={() => toggle(s)} label="source" />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!n ? (
        <Empty>No matching sources.</Empty>
      ) : (
        <div className="pagination">
          <span>
            {p * 10 + 1}–{Math.min(n, p * 10 + 10)} of {n} sources
          </span>
          <div className="spacer" />
          <button
            className="control icon"
            disabled={!p}
            aria-label="Previous page"
            onClick={() => setPage(p - 1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="control icon"
            disabled={(p + 1) * 10 >= n}
            aria-label="Next page"
            onClick={() => setPage(p + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  )
}
export function SaveButton({
  active,
  action,
  label,
}: {
  active: boolean
  action: () => void
  label: string
}) {
  const text = (active ? 'Unsave ' : 'Save ') + label
  return (
    <button
      aria-label={text}
      title={text}
      className={'icon ' + (active ? 'chosen ' : '') + (label === 'source' ? 'soft' : 'control')}
      onClick={(e) => {
        e.stopPropagation()
        action()
      }}
    >
      <Bookmark fill={active ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Confidence({ data }: { data: Analysis }) {
  return (
    <div className="reader">
      <h3 className="teal">
        {strength(data.confidence)} · {data.confidence} of 100 points
      </h3>
      <p>
        This score summarizes evidence for tracing the claim to the earliest documented record in this
        investigation. It measures the strength of source links. The truth of the claim remains a
        separate question.
      </p>
      {data.factors.map(([name, n, max]) => (
        <div className="score-row" key={name}>
          {name}
          <strong>
            {n} / {max}
          </strong>
        </div>
      ))}
      <p>
        A dated manual, imported, indexed or page reference earns 20 points. Direct platform results earn
        40. Each distinct account citing that record earns 10 points, plus 10 per additional citing
        platform, up to the limits shown. A score of 80 or more is high. Scores from 50 to 79 are
        moderate.
      </p>
      <p>
        Private, deleted and unindexed sources may predate these records. Review their timestamps,
        authors and content independently.
      </p>
      {data.origin.via === 'Example' && (
        <div className="notice">
          This fictional investigation uses simulated timestamps, source references and citations. The
          skyline image is AI-generated.
        </div>
      )}
    </div>
  )
}
export function Evidence({
  source: s,
  data,
  item,
  open,
  preview,
  toggle,
  saved,
  remove,
  showCase,
}: {
  source: Source
  data: Analysis
  item: Investigation
  open: (s: Source) => void
  preview: (s: Source) => void
  toggle: () => void
  saved: boolean
  remove: () => void
  showCase: () => void
}) {
  const edge = data.edges.find((e) => e.to === s),
    children = data.edges.filter((e) => e.from === s)
  const Format = types[s.type]
  return (
    <div className="reader">
      <button className="textlink" onClick={showCase}>
        {item.title}
        <ArrowRight size={15} />
      </button>
      <div className="profile">
        <Brand platform={s.platform} size={40} />
        <div className="stretch">
          <h3>{s.author}</h3>
          <small>
            {s.platform} · {stamp(s.time)}
          </small>
        </div>
        <SaveButton label="source" active={saved} action={toggle} />
      </div>
      <p className="quote">{s.text}</p>
      {s.evidence && <p className="notice">{s.evidence}</p>}
      {s.thumb && (
        <button className="image-cover" onClick={() => preview(s)}>
          <img src={s.thumb} alt="Inspect attached media" />
          <span>
            <Scan size={16} />
          </span>
        </button>
      )}
      <div className="chips">
        <span>
          <Format size={14} />
          {s.type}
        </span>
        <span>Via {s.via}</span>
        {s === data.origin && (
          <span className="origin-badge">
            <Flag size={12} />
            Earliest source
          </span>
        )}
      </div>
      {item.demo && (
        <p className="notice">
          Simulated source {s.id}. All accounts, timestamps and relationships in this example are
          fictional.
        </p>
      )}
      {s.fileInfo && (
        <p>
          {s.fileInfo} · {s.frames?.length} visual fingerprint(s)
        </p>
      )}
      {s.url ? (
        <External href={s.url}>Open source</External>
      ) : (
        !item.demo && <p>No source URL supplied. This timestamp is unverified.</p>
      )}
      {s.media && !item.demo && <External href={s.media}>View linked media</External>}
      {s.cites && !item.demo && <External href={s.cites}>Open cited link</External>}
      <h3>
        <Link2 size={17} /> Earlier evidence
      </h3>
      {edge ? (
        <>
          <p>
            {edge.kind === 'Citation'
              ? 'This record explicitly references the earlier source below.'
              : edge.kind === 'Shared link'
                ? 'Both records link to the same page. Either may have found it independently.'
                : edge.kind === 'Similar wording'
                  ? 'The records share ' +
                    Math.round(100 * edge.score!) +
                    '% of their combined distinct words. This suggests a possible connection.'
                  : edge.kind === 'Media reference'
                    ? 'Both records reference the same media. This does not establish who copied whom.'
                    : 'Visual fingerprints match within six bits. Confirm by comparing the originals.'}
          </p>
          <Row s={edge.from} open={open} />
        </>
      ) : (
        <p>
          {s === data.origin
            ? 'Earliest candidate in the collected evidence. Earlier records may exist elsewhere.'
            : 'No matching earlier record was found in this investigation.'}
        </p>
      )}
      <h3>
        <GitBranch size={17} />
        Later connections ({children.length})
      </h3>
      {children.length ? (
        children.map((c) => <Row key={c.to.id} s={c.to} open={open} />)
      ) : (
        <p>No later records link to this source.</p>
      )}
      {!item.demo && data.sources.length > 1 && (
        <button className="danger textlink" onClick={remove}>
          <Trash2 size={15} />
          Remove source
        </button>
      )}
    </div>
  )
}
export function Methods() {
  return (
    <div className="reader">
      <h3>
        <GitBranch size={17} />
        Reading the map
      </h3>
      <p>
        Each dot is a record. Colors represent platforms. Large icons mark example hubs or individual
        sources in smaller collections. Select a node for its timestamp and earlier and later
        connections.
      </p>
      <p>
        For more than 12 collected records, rows show platforms in order of first appearance. The first
        match on each row carries a platform icon. Read left to right for the order of publication. Use
        the histogram for elapsed time.
      </p>
      <p>
        <b>Solid lines</b> represent supplied citations. <b>Dashed lines</b> indicate possible links
        based on shared links, media or wording. Positions are illustrative. Play the timeline to see
        records appear in UTC. Bars count records per interval.
      </p>
      <h3>
        <Flag size={17} />
        Finding an origin
      </h3>
      <p>
        TraceLens prioritizes the oldest dated record with a source URL. When links are missing, it shows
        the earliest reported timestamp instead. The confidence breakdown is available in the claim
        overview.
      </p>
      <h3>
        <Radio size={17} />
        Reviewing signals
      </h3>
      <p>
        Four or more distinct account labels sharing identical normalized text of at least 30 characters
        in two minutes trigger a timing signal. This may be coincidental. Look for independent context.
      </p>
      <p>
        Inferred links use the same media URL, a visual match within six bits of a 64-bit difference
        hash, or at least 68% word overlap across sets with four or more distinct words. For attached
        videos, frames are sampled at 10%, 50% and 90%.
      </p>
      <h3>
        <FileText size={17} />
        Scope and privacy
      </h3>
      <p>
        A trace uses dated matches from the selected services. Index coverage can be sparse or delayed.
        Public links go to the corresponding site for metadata and search terms go to the selected
        providers. News and index searches use Bing News if Google News is unavailable. Automatic checks
        run while the investigation is open and visible. Investigations stay in this browser. Export
        records before clearing site data.
      </p>
    </div>
  )
}
