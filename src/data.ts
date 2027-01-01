import {
  formats,
  platforms,
  httpUrl,
  type Format,
  type Source,
  type Investigation,
  type Platform,
  type Analysis,
} from './model.ts'

import { urlKey } from './trace.ts'
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('tracelens', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('cases', { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function loadCases() {
  const db = await database()
  return new Promise<Investigation[]>((resolve, reject) => {
    const q = db.transaction('cases').objectStore('cases').getAll()
    q.onsuccess = () => resolve(q.result)
    q.onerror = () => reject(q.error)
    db.close()
  })
}
export async function persist(item: Investigation | string) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('cases', 'readwrite')
    const store = tx.objectStore('cases')
    if (typeof item === 'string') store.delete(item)
    else store.put(item)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    db.close()
  })
}
export function download(name: string, text: string, type = 'application/json') {
  const link = document.createElement('a')
  const blob = new Blob([text], { type })
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
export const report = (item: Investigation, a: Analysis) => ({
  title: item.title,
  claim: item.claim,
  demo: !!item.demo,
  trace: item.trace,
  exportedAt: new Date().toISOString(),
  scope:
    'Earliest documented candidate in the included records. The score describes provenance evidence only. Inferred links are hypotheses.',
  earliestSource: a.origin.id,
  sourceConfidence: a.confidence,
  factors: a.factors,
  connections: a.edges.map(({ from, to, kind, score }) => ({ from: from.id, to: to.id, kind, score })),
  signals: a.signals.map((s) => ({ ...s, sources: s.sources.map((x) => x.id) })),
  sources: a.sources.map(({ thumb, ...s }) => ({ ...s, time: new Date(s.time).toISOString() })),
})
export function toCSV(a: Analysis) {
  const lines = [
    [
      'Source ID',
      'Time (UTC)',
      'Platform',
      'Author',
      'Type',
      'Content',
      'URL',
      'Cited URL',
      'Collected via',
      'Parent ID',
      'Connection',
    ],
    ...a.sources.map((s) => {
      const edge = a.edges.find((e) => e.to === s)
      return [
        s.id,
        new Date(s.time).toISOString(),
        s.platform,
        s.author,
        s.type,
        s.text,
        s.url,
        s.cites,
        s.via,
        edge?.from.id,
        edge?.kind,
      ]
    }),
  ]
  return lines
    .map((row) =>
      row
        .map((cell) => '"' + (cell || '').replace(/^(\s*[=+@-])/, "'$1").replaceAll('"', '""') + '"')
        .join(','),
    )
    .join('\r\n')
}
export const exampleFile = {
  title: 'Example claim',
  claim: 'A new public garden will open in July.',
  sources: [
    {
      author: 'Local Journal',
      platform: 'News',
      type: 'Article',
      text: 'A new public garden will open in July.',
      time: '2026-05-01T08:45:00Z',
      url: 'https://example.org/garden',
    },
    {
      author: '@localnews',
      platform: 'X',
      type: 'Post',
      text: 'A July opening for the new garden, according to Local Journal.',
      time: '2026-05-01T10:18:00Z',
      url: 'https://example.org/update',
      cites: 'https://example.org/garden',
    },
  ],
}
export function importData(value: unknown) {
  const obj = value as Record<string, unknown>
  if (obj?.demo) throw new Error('Sample data cannot be mixed with real investigations.')
  const records = Array.isArray(value) ? value : obj?.sources
  if (!Array.isArray(records) || !records.length || records.length > 500)
    throw new Error('Include between 1 and 500 records in a sources array.')
  const sources = records.map((r, i): Source => {
    const fail = (key: string): never => {
      throw new Error('Check ' + key + ' in record ' + (i + 1) + '.')
    }
    if (!r || typeof r !== 'object' || r.via === 'Example') fail('source data')
    const time = typeof r.time === 'number' ? r.time : Date.parse(r.time)
    if (!Number.isFinite(time) || time < 0 || time > Date.now() + 60000) fail('publication time')
    const url = httpUrl(r.url),
      cites = httpUrl(r.cites)
    if ((r.url && !url) || (r.cites && !cites)) fail('source links')
    if (!platforms.includes(r.platform)) fail('platform')
    if (!formats.includes(r.type)) fail('type')
    if (typeof r.text !== 'string' || !r.text.trim() || r.text.length > 8000) fail('text')
    if (typeof r.author !== 'string' || !r.author.trim() || r.author.length > 160) fail('author')
    if (r.media && !httpUrl(r.media)) fail('media URL')
    return {
      id: crypto.randomUUID(),
      author: r.author.trim(),
      text: r.text.trim(),
      type: r.type as Format,
      platform: r.platform as Platform,
      via: 'Imported',
      url,
      cites,
      time,
      media: httpUrl(r.media),
      references: Array.isArray(r.references)
        ? r.references.slice(0, 12).map(httpUrl).filter(Boolean)
        : undefined,
      frames: Array.isArray(r.frames)
        ? r.frames.filter((v: unknown) => typeof v === 'string' && /^[a-f0-9]{16}$/.test(v)).slice(0, 3)
        : undefined,
    }
  })
  return {
    title: typeof obj.title === 'string' ? obj.title.slice(0, 120) : '',
    claim: typeof obj.claim === 'string' ? obj.claim.slice(0, 500) : '',
    sources,
  }
}
export function dedupe(input: Source[], existing: Source[]) {
  const identity = (s: Source) =>
    s.url ? urlKey(s.url) : JSON.stringify([s.time, s.author, s.platform, s.text])
  const seen = new Set(existing.map(identity))
  return input.filter((s) => {
    if (seen.has(identity(s))) return false
    seen.add(identity(s))
    return true
  })
}

function fingerprint(frame: CanvasImageSource) {
  const c = document.createElement('canvas')
  c.width = 9
  c.height = 8
  const ctx = c.getContext('2d')!
  ctx.drawImage(frame, 0, 0, 9, 8)
  const px = ctx.getImageData(0, 0, 9, 8).data
  const brightness = (i: number) => px[4 * i] * 0.299 + px[4 * i + 1] * 0.587 + px[4 * i + 2] * 0.114
  let hash = 0n
  for (let i = 0; i < 72; i++)
    if (i % 9 !== 8) hash = (hash << 1n) + BigInt(brightness(i) > brightness(i + 1))
  return hash.toString(16).padStart(16, '0')
}
function thumbnail(frame: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas'),
    scale = Math.min(1, 960 / Math.max(w, h))
  c.width = Math.max(1, w * scale)
  c.height = Math.max(1, h * scale)
  c.getContext('2d')!.drawImage(frame, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.82)
}
function next(video: HTMLVideoElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Could not read this clip.')), 10000)
    video.addEventListener(
      event,
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
    video.onerror = () => {
      clearTimeout(timer)
      reject(new Error('Cannot read this video. ' + (video.error?.message || 'Try a different format.')))
    }
  })
}
export async function inspectMedia(file: File) {
  if (file.size > 120 * 1024 * 1024) throw new Error('Select a file smaller than 120 MB.')
  const url = URL.createObjectURL(file)
  try {
    if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
      const image = new Image()
      image.src = url
      await image.decode()
      return {
        thumb: thumbnail(image, image.width, image.height),
        frames: [fingerprint(image)],
        fileInfo: file.name + ' · ' + image.width + ' × ' + image.height,
      }
    }
    if (!file.type.startsWith('video/')) throw new Error('Use a photo or a video file.')
    const video = document.createElement('video')
    video.muted = true
    video.preload = 'auto'
    const ready = next(video, 'loadeddata')
    video.src = url
    await ready
    const frames: string[] = []
    // WebM recordings often omit their duration. Seeking past the final
    // timestamp lets the browser establish a finite range before sampling.
    if (video.duration === Infinity) {
      const end = next(video, 'seeked')
      video.currentTime = 1e9
      await end
    }
    if (!Number.isFinite(video.duration) || video.duration <= 0)
      throw new Error('Clip duration unavailable.')
    let thumb = ''
    for (const at of [0.1, 0.5, 0.9]) {
      const seek = next(video, 'seeked')
      video.currentTime = video.duration * at
      await seek
      frames.push(fingerprint(video))
      if (at === 0.5) thumb = thumbnail(video, video.videoWidth, video.videoHeight)
    }
    return {
      thumb,
      frames,
      fileInfo:
        file.name +
        ' · ' +
        video.videoWidth +
        ' × ' +
        video.videoHeight +
        ' · ' +
        video.duration.toFixed(1) +
        's',
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}
