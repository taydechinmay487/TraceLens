import { timeSort, type Investigation, type Source } from './model.ts'

export interface Point {
  x: number
  y: number
  r: number
}
export const examplePositions: Record<string, Point> = {}
export const start = Date.UTC(2024, 4, 11, 0, 0)
const photo = '/aurora.png'
const media = 'demo:skyline-01'

function buildDemo(): Investigation {
  let seed = 459361
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const sources: Source[] = []
  const record = (
    s: Partial<Source> & Pick<Source, 'platform' | 'author' | 'text'>,
    minute: number,
    x: number,
    y: number,
    r: number,
  ) => {
    const id = 'EX-' + String(sources.length + 1).padStart(3, '0')
    const source: Source = {
      id,
      time: start + Math.floor(minute * 60) * 1000,
      via: 'Example',
      type: 'Post',
      ...s,
    }
    examplePositions[id] = { x, y, r }
    sources.push(source)
    return source
  }
  const root = record(
    {
      author: '@skylinewatch',
      platform: 'X',
      type: 'Image',
      text: 'Northern lights over the Manhattan skyline tonight. Never seen anything like this in NYC!',
      media,
      thumb: photo,
    },
    0,
    185,
    210,
    25,
  )
  const relay = (p: Source, x: number, y: number, t: number, author: string, text: string) =>
    record({ platform: p.platform, cites: p.id, author, text }, t, x, y, 6.5)
  const a = relay(
    root,
    269,
    143,
    13,
    '@viewfromsoho',
    'Someone just posted this photo of the aurora over Manhattan. Can anyone confirm?',
  )
  const b = relay(
    root,
    270,
    266,
    22,
    '@nocturnalny',
    'This picture of the skyline is circulating tonight. Has anyone else seen the lights?',
  )
  const telegram = record(
    {
      author: 'City Sky Alerts',
      platform: 'Telegram',
      type: 'Image',
      text: 'Aurora over New York tonight, according to a post on X.',
      media,
      thumb: photo,
      cites: root.id,
    },
    47,
    394,
    111,
    20,
  )
  const reddit = record(
    {
      author: 'r/NYCskies',
      platform: 'Reddit',
      type: 'Image',
      text: 'Can you really see the northern lights from Midtown? Found this photo on X.',
      media,
      thumb: photo,
      cites: b.id,
    },
    108,
    373,
    307,
    21,
  )
  const news = record(
    {
      author: 'The Metro Ledger',
      platform: 'News',
      type: 'Article',
      text: 'Photo claiming to show aurora above Manhattan spreads online',
      cites: telegram.id,
    },
    196,
    555,
    213,
    18.5,
  )
  const facebook = record(
    {
      author: 'Manhattan Views',
      platform: 'Facebook',
      type: 'Image',
      text: 'Northern lights over the Empire State Building! Shared by City Sky Alerts.',
      media,
      thumb: photo,
      cites: telegram.id,
    },
    152,
    687,
    105,
    22,
  )
  const youtube = record(
    {
      author: 'Night Watch NYC',
      platform: 'YouTube',
      type: 'Video',
      text: 'Breaking down the viral Manhattan aurora photograph',
      cites: reddit.id,
    },
    326,
    697,
    313,
    19.5,
  )
  const hubs = [root, telegram, reddit, news, facebook, youtube]
  const repeated =
    'The northern lights just turned the sky above Manhattan green. Share this amazing sight!'
  const handles = [
    'sky',
    'orbit',
    'local',
    'metro',
    'nova',
    'gotham',
    'daily',
    'hudson',
    'cloud',
    'zenith',
    'blue',
    'north',
    'bigcity',
    'empire',
    'soho',
    'brooklyn',
    'central',
    'city',
    'uptown',
    'night',
    'river',
    'east',
  ]
  const suffix = [
    'post',
    'log',
    'views',
    'updates',
    'frame',
    'report',
    'desk',
    'diary',
    'feed',
    'lines',
    'times',
    'brief',
    'stories',
    'wire',
    'studio',
    'journal',
    'lens',
    'cast',
  ]
  const captions = [
    'A view from midtown',
    'An aurora in the city?',
    'Looking north from Brooklyn',
    'Photo circulating tonight',
    'Checking the skyline',
    'Can anyone confirm this?',
    'New York after dark',
    'An unusual sky over the city',
    'Viral picture of the evening',
    'What the sky looked like',
    'The view over Manhattan',
    'A green sky in NYC',
    'What we know so far',
    'Watching the northern lights',
    'Where did this image come from?',
    'Looking for the photographer',
  ]
  const ends = [
    'I saw this on my feed.',
    'Sharing the original post.',
    'Has anyone checked the date?',
    'The colors are incredible.',
    'Did anyone else see it?',
    'This is getting a lot of attention.',
    'The city looks so different.',
    'Looking for other camera angles.',
    'I have questions about the location.',
    'Was this visible from Queens?',
    'Has anyone found a second photo?',
    'Here is the discussion.',
    'In case you missed this.',
    'Who took this photo?',
    'What a night!',
    'Can we trace this to the source?',
  ]
  const pick = (values: string[]) => values[Math.floor(random() * values.length)]
  const place = (
    parent: Source,
    x: number,
    y: number,
    r: number,
    delay: number,
    hub: Source,
    burst = false,
  ) => {
    const platform = hub.platform
    const name = pick(handles) + pick(suffix) + sources.length
    const author =
      platform === 'X'
        ? '@' + name
        : platform === 'Reddit'
          ? 'u/' + name
          : platform === 'News'
            ? 'The ' + pick(handles).toUpperCase() + ' ' + pick(suffix)
            : name
    const type =
      platform === 'News'
        ? 'Article'
        : platform === 'YouTube'
          ? 'Video'
          : random() > 0.72
            ? 'Image'
            : 'Post'
    const matches = (type === 'Image' || (type === 'Video' && random() < 0.16)) && !burst
    const minute = burst ? 424 + random() * 1.9 : (parent.time - start) / 60000 + delay
    return record(
      {
        author,
        platform,
        type: burst ? 'Post' : type,
        cites: burst ? undefined : parent.id,
        text: burst ? repeated : pick(captions) + ' — ' + pick(ends),
        ...(matches ? { thumb: photo, media } : {}),
      },
      minute,
      x,
      y,
      r,
    )
  }
  // Each cluster is an authored example citation tree. The graph renders the
  // same directed relationships that appear in the evidence drawer and export.
  const sizes = [
    [166, 175, 17],
    [146, 97, 13],
    [164, 103, 15],
    [105, 87, 9],
    [163, 92, 15],
    [149, 94, 12],
  ]
  const occupied = Object.values(examplePositions).slice()
  function fits(x: number, y: number, r: number) {
    return (
      x > 20 &&
      x < 878 &&
      y > 12 &&
      y < 407 &&
      !(x > 798 && y > 305) &&
      !(x > 113 && x < 256 && y > 129 && y < 180) &&
      !occupied.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + r + (p.r > 15 ? 14 : 5))
    )
  }
  for (const [k, hub] of hubs.entries()) {
    const { x: cx, y: cy } = examplePositions[hub.id]
    const [rx, ry, n] = sizes[k]
    for (let i = 0; i < n; i++) {
      const theta = ((i + random() * 0.7) * 2 * Math.PI) / n
      let parent = hub
      const length = 0.41 + random() * 0.33
      const x = cx + Math.cos(theta) * rx * length,
        y = cy + Math.sin(theta) * ry * length
      const r = 3.6 + random() * 4.4
      if (fits(x, y, r)) {
        parent = place(hub, x, y, r, 5 + random() ** 2 * 420, hub)
        occupied.push(examplePositions[parent.id])
      }
      const count = 3 + Math.floor(random() * 4)
      for (let z = 0; z < count; z++) {
        const angle = theta + (random() - 0.5) * 0.9
        const outer = 0.59 + random() * 0.58
        const px = cx + Math.cos(angle) * rx * outer,
          py = cy + Math.sin(angle) * ry * outer
        const radius = 1.9 + random() ** 1.5 * 3.6
        if (!fits(px, py, radius)) continue
        const child = place(parent, px, py, radius, 4 + random() ** 1.6 * 406, hub)
        occupied.push(examplePositions[child.id])
        if (z === 0 && random() < 0.65) parent = child
      }
    }
  }
  for (const [parent, x, y, t, hub] of [
    [a, 332, 193, 84, telegram],
    [a, 289, 79, 71, telegram],
    [b, 285, 335, 153, reddit],
    [telegram, 525, 86, 206, facebook],
    [news, 639, 177, 46, facebook],
    [news, 633, 267, 144, youtube],
    [reddit, 521, 312, 249, youtube],
    [facebook, 779, 203, 196, news],
    [telegram, 458, 215, 210, reddit],
    [b, 341, 228, 260, news],
    [news, 509, 348, 320, youtube],
    [reddit, 433, 255, 175, news],
  ] as const)
    place(parent, x, y, 5.6, t, hub)
  const first = place(telegram, 536, 49, 6, 376.9, telegram, true)
  first.cites = telegram.id
  first.time = start + 424 * 60000
  for (const [x, y] of [
    [567, 44],
    [590, 66],
    [562, 101],
    [605, 95],
    [606, 25],
    [624, 60],
    [583, 15],
  ])
    place(first, x, y, 4.4, 0, facebook, true)
  const last = place(youtube, 807, 291, 4.5, 60, youtube)
  last.time = start + 24 * 3600000
  // Give the example two waves of activity while retaining the citation order.
  const weights = Array.from({ length: 96 }, (_, i) => {
    const peak = (center: number, width: number) => Math.exp(-(((i - center) / width) ** 2))
    return (0.55 + 4 * peak(17, 8) + 7 * peak(42, 10) + 2.5 * peak(73, 9)) * (0.55 + random() * 0.9)
  })
  const ordered = sources.filter((s) => s.text !== repeated && s !== last).sort(timeSort)
  const total = weights.reduce((a, b) => a + b, 0)
  let bucket = 0,
    acc = 0
  for (const [i, s] of ordered.entries()) {
    const target = (total * i) / ordered.length
    while (acc + weights[bucket] < target) acc += weights[bucket++]
    s.time = start + Math.floor((bucket + (target - acc) / weights[bucket]) * 900) * 1000
  }
  for (const [i, s] of sources.filter((s) => s.text === repeated).entries())
    s.time = start + ((10 * 60 + 12) * 60 + i * 13) * 1000
  return {
    id: 'example-aurora',
    title: 'Northern lights over New York City',
    claim: 'This photo shows the northern lights over New York City on May 11, 2024.',
    demo: true,
    sources: sources.sort(timeSort),
  }
}
export const example = buildDemo()
