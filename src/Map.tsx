import { useEffect, useMemo, useRef, useState, type PointerEvent as PE } from 'react'
import {
  Info,
  Maximize,
  Minimize,
  Plus,
  Minus,
  Scan,
  Play,
  Pause,
  ChevronDown,
  SlidersHorizontal,
  Flag,
  Check,
} from 'lucide-react'
import {
  clock,
  monthDay,
  stamp,
  colors,
  formats,
  platforms,
  type Source,
  type Platform,
  type Analysis,
  type Format,
} from './model'
import { examplePositions, type Point } from './demo'
import { marks, Brand } from './ui'

const startingView = { scale: 1, x: 0, y: 0 }
function timelineLayout(data: Analysis) {
  const points: Record<string, Point> = {}
  const byPlatform = new Map(
    data.platforms.map((p) => [p, data.sources.filter((s) => s.platform === p)]),
  )
  const weight = (n: number) => 2 + Math.sqrt(n)
  const total = Array.from(byPlatform.values()).reduce((s, group) => s + weight(group.length), 0)
  const sizes = new Map<Source, number>()
  for (const edge of data.edges) {
    sizes.set(edge.from, (sizes.get(edge.from) || 0) + 1)
    if (!sizes.has(edge.to)) sizes.set(edge.to, 1)
  }
  let y = 55
  const order = new Map<Source, number>()
  const spread = Math.min(58, 340 / data.platforms.length)
  const increment = (710 - spread * data.platforms.length) / (data.sources.length - 1)
  let cursor = 100
  for (const s of data.sources) {
    order.set(s, cursor)
    cursor += increment + (byPlatform.get(s.platform)![0] === s ? spread : 0)
  }
  for (const group of byPlatform.values()) {
    const height = (345 * weight(group.length)) / total
    const center = y + height / 2
    const rows = Math.max(1, Math.floor((height - 5) / 19))
    const step = (height - 8) / rows
    group.forEach((s, i) => {
      const x = order.get(s)!
      const anchor = i === 0
      const level = i % rows
      const offset = (level % 2 === 0 ? -1 : 1) * Math.ceil(level / 2) + (rows % 2 === 0 ? -0.5 : 0)
      const r = anchor ? (s === data.origin ? 19 : 15) : Math.min(8.5, 4.7 + (sizes.get(s) || 0) * 1.6)
      points[s.id] = { x, y: anchor ? center : center + offset * step, r }
    })
    y += height
  }
  return points
}
function layout(data: Analysis) {
  if (data.origin.via === 'Example') return examplePositions
  const points: Record<string, Point> = {}
  const n = data.sources.length
  if (n > 12) return timelineLayout(data)
  if (n === 1) return { [data.origin.id]: { x: 450, y: 222, r: 25 } }
  // Chronological columns with alternating vertical positions keep unrelated
  // sources separate. Only evidence-backed edges connect columns.
  const columns = Math.max(2, Math.ceil(Math.sqrt(n * 1.6)))
  const rows = Math.ceil(n / columns)
  data.sources.forEach((s, i) => {
    const col = Math.floor(i / rows)
    const count = Math.min(rows, n - col * rows)
    const step = 310 / (count + 1)
    const line = i % rows
    const rank =
      line % 2 === 0 ? Math.floor(count / 2) + line / 2 : Math.floor(count / 2) - (line + 1) / 2
    const margin = n < 5 ? 190 : 115
    const x = margin + (col * (900 - 2 * margin)) / (Math.ceil(n / rows) - 1)
    const y = count === 1 ? 210 : 55 + step * (rank + 1) + (col % 2 ? 1 : -1) * Math.min(20, step / 4)
    points[s.id] = {
      x,
      y,
      r: s === data.origin ? Math.min(24, step * 0.5) : Math.min(20, step * 0.35, n < 60 ? 21 : 7),
    }
  })
  return points
}
function path(x: number, y: number, u: number, v: number, curve: number) {
  return (
    'M ' +
    x +
    ' ' +
    y +
    ' Q ' +
    ((x + u) / 2 - (v - y) * curve) +
    ' ' +
    ((y + v) / 2 + (u - x) * curve) +
    ' ' +
    u +
    ' ' +
    v
  )
}
function Network({
  data,
  visible,
  open,
}: {
  data: Analysis
  visible: Source[]
  open: (s: Source) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 900, h: 420 })
  const [view, setView] = useState(startingView)
  const [hover, setHover] = useState<Source>()
  const drag = useRef<{ x: number; y: number; initial: typeof view; moved: boolean } | null>(null)
  const points = useMemo(() => layout(data), [data])
  const { w, h } = size
  const factor = Math.min(1.3, Math.max(0.63, Math.min(w / 810, h / 370)))
  const mobile = w < 560
  const mapped = useMemo(() => {
    const map: Record<string, Point> = {}
    for (const [key, p] of Object.entries(points)) {
      const scale = data.origin.via === 'Example' ? (p.r > 12 ? 1.04 : p.r < 5.6 ? 0.8 : 0.93) : 1
      map[key] = { x: (p.x * w) / 900, y: (0.024 + (0.95 * p.y) / 420) * h, r: p.r * factor * scale }
    }
    return map
  }, [points, w, h, factor, data])
  const ids = new Set(visible.map((s) => s.id))
  const connections = data.edges.filter((e) => ids.has(e.from.id) && ids.has(e.to.id))
  const related = new Set(
    connections.filter((e) => e.to === hover || e.from === hover).flatMap((e) => [e.to, e.from]),
  )
  const node = hover && ids.has(hover.id) ? mapped[hover.id] : null
  useEffect(() => {
    const ob = new ResizeObserver(([entry]) =>
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height }),
    )
    ob.observe(box.current!)
    return () => ob.disconnect()
  }, [])
  const zoom = (multiplier: number) =>
    setView((prev) => {
      const scale = Math.max(0.55, Math.min(4, prev.scale * multiplier))
      const f = scale / prev.scale
      return { scale, x: w / 2 + (prev.x - w / 2) * f, y: h / 2 + (prev.y - h / 2) * f }
    })
  const onMove = (e: PE) => {
    const d = drag.current
    if (!d || !e.buttons) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true
    if (d.moved) {
      e.currentTarget.setPointerCapture(e.pointerId)
      setHover(undefined)
      setView({ ...d.initial, x: d.initial.x + dx, y: d.initial.y + dy })
    }
  }
  const root = mapped[data.origin.id]
  const lanes = data.origin.via !== 'Example' && data.sources.length > 12
  return (
    <div ref={box} className="graph">
      <svg
        width={w}
        height={h}
        role="group"
        aria-label="Source network. Drag to pan. Select a source to inspect its evidence."
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, initial: view, moved: false }
        }}
        onPointerMove={onMove}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onPointerLeave={() => setHover(undefined)}
      >
        <g transform={'translate(' + view.x + ' ' + view.y + ') scale(' + view.scale + ')'}>
          {lanes &&
            data.platforms.map((platform) => {
              const first = data.sources.find((s) => s.platform === platform)!
              const p = mapped[first.id]
              if (!ids.has(first.id)) return null
              return (
                <g key={platform} pointerEvents="none">
                  <line
                    x1={p.x}
                    x2={w * 0.94}
                    y1={p.y}
                    y2={p.y}
                    stroke={colors[platform]}
                    strokeOpacity=".12"
                    strokeWidth="1.2"
                  />
                  {!mobile && (
                    <text
                      x={p.x}
                      y={p.y + p.r + 20}
                      textAnchor="middle"
                      fill="#465367"
                      fontSize="11.5"
                      fontWeight="540"
                      stroke="white"
                      strokeWidth={3}
                      paintOrder="stroke"
                    >
                      {monthDay(first.time)}
                    </text>
                  )}
                </g>
              )
            })}
          <defs>
            <marker
              id="direction"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#687c8f" />
            </marker>
          </defs>
          <g fill="none" pointerEvents="none">
            {connections.map(({ from, to, kind }, i) => {
              const a = mapped[from.id],
                b = mapped[to.id],
                distance = Math.hypot(b.x - a.x, b.y - a.y)
              const major = b.r > 13 * factor,
                cross = from.platform !== to.platform
              const active = from === hover || to === hover
              const inferred = kind !== 'Citation'
              const curve = (i % 2 === 0 ? -1 : 1) * (distance > 110 ? 0.17 : 0.085)
              const directed = major || data.sources.length < 35 || active || lanes
              const offset = directed ? Math.min(0.43, (b.r + 5) / distance) : 0
              const targetX = b.x + (a.x - b.x) * offset,
                targetY = b.y + (a.y - b.y) * offset
              return (
                <path
                  key={to.id}
                  d={path(a.x, a.y, targetX, targetY, curve)}
                  opacity={active ? 0.95 : hover ? 0.13 : major || lanes ? 0.76 : cross ? 0.52 : 0.39}
                  stroke={active ? '#007667' : cross ? '#677e91' : colors[to.platform]}
                  strokeWidth={active ? 2 : major ? 1.75 : lanes ? 1.45 : 1.05}
                  markerEnd={directed ? 'url(#direction)' : undefined}
                  strokeDasharray={inferred ? '4 4' : undefined}
                />
              )
            })}
          </g>
          {visible.map((s) => {
            const { x, y, r } = mapped[s.id],
              color = colors[s.platform]
            const hub = points[s.id].r >= 12,
              origin = s === data.origin
            const Mark = marks[s.platform],
              d = r * (s.platform === 'Facebook' ? 1.3 : 1.1)
            return (
              <g
                key={s.id}
                className="node"
                role="button"
                tabIndex={hub ? 0 : -1}
                aria-label={'Inspect ' + s.author + ' on ' + s.platform}
                transform={'translate(' + x + ',' + y + ')'}
                opacity={!hover || hover === s || related.has(s) ? 1 : 0.47}
                onPointerEnter={(e) => {
                  if (!e.buttons && e.pointerType !== 'touch') setHover(s)
                }}
                onPointerLeave={() => setHover(undefined)}
                onFocus={(e) => {
                  if (e.currentTarget.matches(':focus-visible')) setHover(s)
                }}
                onBlur={() => setHover(undefined)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    open(s)
                  }
                }}
                onClick={() => {
                  setHover(undefined)
                  open(s)
                }}
              >
                {(hub || hover === s) && (
                  <circle
                    r={r + (origin ? 11 : 7) * factor}
                    fill={origin ? '#b9efe4' : color}
                    opacity={origin ? 0.76 : 0.15}
                  />
                )}
                {origin && (
                  <circle r={r + 5 * factor} stroke="#009981" strokeWidth={2 * factor} fill="white" />
                )}
                <circle r={r} fill={color} stroke="white" strokeWidth={hub ? 2 : 0.75} />
                {!hub && <circle r={Math.max(6, r + 1)} fill="transparent" />}
                {hub && <Mark x={-d / 2} y={-d / 2} size={d} color="white" pointerEvents="none" />}
                {data.sources.length <= (mobile ? 4 : 12) && (
                  <g
                    fill="#253349"
                    fontSize={mobile ? 10 : 12}
                    textAnchor="middle"
                    stroke="#fcfdfe"
                    strokeWidth="4"
                    paintOrder="stroke"
                    fontWeight="550"
                  >
                    <text y={r + 21}>
                      {s.author.length > (mobile ? 14 : 22)
                        ? s.author.slice(0, mobile ? 12 : 20) + '…'
                        : s.author}
                    </text>
                    <text y={r + 37} fill="#677487" fontSize={mobile ? 9 : 11} fontWeight="450">
                      {monthDay(s.time)} · {clock(s.time)}
                    </text>
                  </g>
                )}
              </g>
            )
          })}
        </g>
      </svg>
      {ids.has(data.origin.id) && !hover && (
        <button
          className="origin-tag"
          style={{
            left: Math.max(mobile ? 53 : 65, root.x * view.scale + view.x),
            top: root.y * view.scale + view.y - (root.r + 14) * view.scale,
          }}
          onClick={() => open(data.origin)}
        >
          <Flag size={12} fill="currentColor" />
          {data.origin.via === 'Example' ? 'Earliest source' : 'Earliest match'}
        </button>
      )}
      {node && hover && (
        <div
          className="graph-tip"
          style={{
            left: Math.max(8, Math.min(node.x * view.scale + view.x + 16, w - 245)),
            top: Math.max(3, Math.min(node.y * view.scale + view.y - 78, h - 84)),
          }}
        >
          <Brand platform={hover.platform} size={26} />
          <div>
            <strong className="truncate">{hover.author}</strong>
            <small>{stamp(hover.time)}</small>
            {hover.via !== 'Example' && <div className="truncate">{hover.text}</div>}
          </div>
        </div>
      )}
      {!visible.length && <div className="no-match">No sources at this time with these filters.</div>}
      <div className="zoom">
        <button aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}>
          <Plus />
        </button>
        <button aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}>
          <Minus />
        </button>
        <button aria-label="Reset view" title="Reset view" onClick={() => setView(startingView)}>
          <Scan />
        </button>
      </div>
    </div>
  )
}

function Playback({
  sources,
  first,
  last,
  position,
  seek,
}: {
  sources: Source[]
  first: number
  last: number
  position: number
  seek: (t: number) => void
}) {
  const [running, play] = useState(false)
  const [rate, setRate] = useState(1)
  const [speeds, showSpeeds] = useState(false)
  const [scrub, setScrub] = useState<number>()
  const bins = useMemo(() => {
    const counts = Array<number>(96).fill(0)
    for (const s of sources)
      counts[
        Math.min(
          counts.length - 1,
          Math.floor(((s.time - first) / Math.max(1, last - first)) * counts.length),
        )
      ]++
    return counts
  }, [sources, first, last])
  const peak = Math.max(...bins, 1)
  const time = (p: number) => first + (last - first) * p
  useEffect(() => {
    if (!running) return
    let frame = 0
    const start = performance.now(),
      initial = position >= 1 ? 0 : position
    function tick() {
      const p = Math.min(1, initial + ((performance.now() - start) * rate) / 20000)
      seek(p)
      if (p === 1) play(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running, rate, seek])
  return (
    <div className="playback">
      <button
        className="play"
        disabled={first === last}
        title={running ? 'Pause playback' : 'Play timeline'}
        aria-label={running ? 'Pause playback' : 'Play timeline'}
        onClick={() => play(!running)}
      >
        {running ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <div className="scrubber">
        <div
          className="histogram"
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            setScrub(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)))
          }}
          onPointerLeave={() => setScrub(undefined)}
        >
          {bins.map((count, i) => (
            <span
              key={i}
              style={{
                height: count ? 4 + (count / peak) * 94 + '%' : '3%',
                backgroundColor: i / 96 > position ? '#e0e5e8' : undefined,
              }}
            />
          ))}
          <div className="needle" style={{ left: position * 100 + '%' }} />
          {(scrub !== undefined || (position > 0 && position < 1)) && (
            <div
              className="time-tip"
              style={{ left: Math.max(0.12, Math.min(0.88, scrub ?? position)) * 100 + '%' }}
            >
              {monthDay(time(scrub ?? position))} · {clock(time(scrub ?? position))} UTC
            </div>
          )}
          <input
            aria-label="Timeline position"
            type="range"
            disabled={first === last}
            value={position}
            min={0}
            step={0.001}
            max={1}
            onChange={(e) => {
              play(false)
              seek(+e.target.value)
            }}
          />
        </div>
        <div className="ticks">
          {first !== last ? (
            [0, 1, 2, 3, 4, 5, 6].map((i) => (
              <span key={i}>
                {((i === 0 || i === 6) && monthDay(first) !== monthDay(last)) ||
                last - first > 72 * 3600000
                  ? monthDay(time(i / 6))
                  : clock(time(i / 6))}
              </span>
            ))
          ) : (
            <span>{stamp(first)}</span>
          )}
        </div>
      </div>
      <div
        className="menu-anchor"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) showSpeeds(false)
        }}
      >
        <button className="speed" aria-label="Playback speed" onClick={() => showSpeeds(!speeds)}>
          {rate}× <ChevronDown size={14} />
        </button>
        {speeds && (
          <div className="popover speeds">
            {[0.5, 1, 2, 4].map((r) => (
              <button
                key={r}
                onClick={() => {
                  setRate(r)
                  showSpeeds(false)
                }}
              >
                {r}× {r === rate && <Check size={14} />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export default function PropagationMap({
  data,
  open,
  explain,
}: {
  data: Analysis
  open: (s: Source) => void
  explain: () => void
}) {
  const [full, setFull] = useState(false)
  const [filters, showFilters] = useState(false)
  const [hidden, setHidden] = useState<Platform[]>([])
  const [format, chooseFormat] = useState<Format | 'All'>('All')
  const [position, seek] = useState(1)
  const first = data.sources[0].time,
    last = data.sources.at(-1)!.time
  const filterData = useMemo(
    () =>
      data.sources.filter(
        (s) => !hidden.includes(s.platform) && (format === 'All' || s.type === format),
      ),
    [data, hidden, format],
  )
  const visible = useMemo(
    () => filterData.filter((s) => s.time <= first + (last - first) * position),
    [first, last, position, filterData],
  )
  const toggle = (p: Platform) =>
    setHidden(hidden.includes(p) ? hidden.filter((v) => v !== p) : [...hidden, p])
  const count = hidden.length + (format !== 'All' ? 1 : 0)
  const list = platforms.filter((p) => data.platforms.includes(p))
  useEffect(() => {
    if (!full) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setFull(false)
    }
    document.addEventListener('keydown', escape)
    document.body.classList.add('map-mode')
    return () => {
      document.removeEventListener('keydown', escape)
      document.body.classList.remove('map-mode')
    }
  }, [full])
  return (
    <section className={'panel map-panel' + (full ? ' expanded' : '')}>
      <div className="map-head">
        <h2>Propagation map</h2>
        <button className="hint" aria-label="How to read the map" onClick={explain}>
          <Info size={16} />
        </button>
        {(position < 1 || count > 0) && (
          <span className="muted visible-count">
            {visible.length} of {data.sources.length}
          </span>
        )}
        <div className="spacer" />
        <div
          className="menu-anchor"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) showFilters(false)
          }}
        >
          <button
            className={'control small-button' + (count ? ' chosen' : '')}
            onClick={() => showFilters(!filters)}
            aria-expanded={filters}
            aria-label="Filter map"
          >
            <SlidersHorizontal size={15} />
            <span>Filters</span>
            {count > 0 && <b>{count}</b>}
          </button>
          {filters && (
            <div className="popover filters">
              <div className="line">
                <strong>Platforms</strong>
                <button
                  className="textlink"
                  onClick={() => {
                    setHidden([])
                    chooseFormat('All')
                  }}
                >
                  Reset
                </button>
              </div>
              {list.map((p) => (
                <label key={p}>
                  <input type="checkbox" checked={!hidden.includes(p)} onChange={() => toggle(p)} />
                  {p}
                  <small>{data.sources.filter((s) => s.platform === p).length}</small>
                </label>
              ))}
              <label className="format-select">
                Format
                <select value={format} onChange={(e) => chooseFormat(e.target.value as Format)}>
                  {['All', ...formats].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <button className="control primary" onClick={() => showFilters(false)}>
                Done
              </button>
            </div>
          )}
        </div>
        <button
          className="icon control"
          title={full ? 'Exit fullscreen' : 'Expand map'}
          aria-label={full ? 'Exit fullscreen' : 'Expand map'}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <Network data={data} visible={visible} open={open} />
      <div className="legend">
        {list.map((p) => (
          <button
            title={'Toggle ' + p}
            aria-pressed={!hidden.includes(p)}
            className={hidden.includes(p) ? 'off' : ''}
            key={p}
            onClick={() => toggle(p)}
          >
            <i style={{ backgroundColor: colors[p] }} />
            {p}
          </button>
        ))}
      </div>
      <Playback first={first} last={last} sources={filterData} position={position} seek={seek} />
    </section>
  )
}
