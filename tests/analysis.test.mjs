import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyze, similarFrame, httpUrl } from '../src/model.ts'
import { example, examplePositions } from '../src/demo.ts'
import { exampleFile, importData, dedupe, report, toCSV } from '../src/data.ts'
import { parseStories, parseNews } from '../server/search.ts'

const fixture = (id, overrides = {}) => ({
  id: String(id),
  author: 'user' + id,
  time: Date.UTC(2024, 1, 1, 0, id),
  platform: 'X',
  type: 'Post',
  text: 'Post ' + id,
  via: 'Manual',
  url: 'https://example.org/' + id,
  ...overrides,
})

test('earliest dated permalink takes priority over an unlinked earlier statement', () => {
  const newer = fixture(3, { cites: 'https://example.org/2', platform: 'News' })
  const analysis = analyze([newer, fixture(2), fixture(1, { url: undefined })])
  assert.equal(analysis.origin.id, '2')
  assert.equal(analysis.edges[0].from.id, '2')
  assert.equal(analysis.edges[0].kind, 'Citation')
  assert.equal(analysis.signals[0].kind, 'uncertain')
  assert.equal(analysis.factors.at(-1)[1], 0)
  assert.ok(analysis.confidence < 50)
  assert.equal(analyze([fixture(0, { url: undefined })]).hasReference, false)
})
test('a permalink in a pasted post can connect two collected records', () => {
  const a = analyze([fixture(1), fixture(3, { text: 'Posted here https://example.org/1.' })])
  assert.equal(a.edges[0].kind, 'Citation')
  assert.equal(a.edges[0].from.id, '1')
})
test('timestamps cannot produce cycles or a citation to the future', () => {
  const a = analyze([fixture(1, { cites: 'https://example.org/3' }), fixture(3)])
  assert.equal(a.edges.length, 0)
  assert.equal(a.signals[0].kind, 'chronology')
})
test('text links are hypotheses and direct citations take priority', () => {
  const text = 'A new footbridge opened outside the park today.'
  const data = analyze([
    fixture(1, { text }),
    fixture(2, { text }),
    fixture(3, { text, cites: 'https://example.org/2' }),
  ])
  assert.equal(data.edges[0].kind, 'Similar wording')
  assert.equal(data.edges[1].from.id, '2')
  assert.equal(data.edges[1].kind, 'Citation')
})
test('burst needs four different account labels inside a two minute window', () => {
  const text = 'The new footbridge opens in the city today.'
  const initial = Array.from({ length: 4 }, (_, i) => fixture(i, { text, time: 1000 * i }))
  const burst = (list) => analyze(list).signals.find((s) => s.kind === 'burst')
  assert.equal(burst(initial).sources.length, 4)
  assert.equal(burst(initial.map((s) => ({ ...s, author: 'same' }))), undefined)
  assert.equal(burst([...initial.slice(0, 3), fixture(8, { text })]), undefined)
})
test('visual matching ignores flat frames and identifies near copies across formats', () => {
  assert.ok(!similarFrame('0000000000000000', '0000000000000000'))
  const a = analyze([
    fixture(1, { type: 'Image', frames: ['f804f3a5ca522e34'] }),
    fixture(2, { type: 'Video', frames: ['f804f3a5ca522e27'] }),
  ])
  assert.equal(a.edges[0].kind, 'Similar frame')
  assert.equal(a.signals[0].kind, 'media')
})
test('example records, map positions and evidence agree', () => {
  const a = analyze(example.sources)
  assert.ok(a.sources.every((s) => examplePositions[s.id]))
  assert.equal(a.edges.length, a.sources.length - 1)
  assert.equal(a.platforms.length, 6)
  assert.equal(a.confidence, 90)
  assert.equal(a.signals.find((s) => s.kind === 'burst').sources.length, 8)
  assert.ok(a.edges.every((e) => e.from.time < e.to.time))
})
test('JSON imports validate links, dates and provenance and exports preserve citation URLs', () => {
  const item = { id: 'id', ...importData(exampleFile) }
  const a = analyze(item.sources)
  const exported = report(item, a)
  assert.equal(analyze(importData(exported).sources).edges[0].kind, 'Citation')
  assert.equal(dedupe(item.sources, item.sources).length, 0)
  assert.equal(httpUrl('file:///foo'), undefined)
  assert.throws(() => importData(report(example, analyze(example.sources))))
  assert.throws(() => importData([fixture(1, { url: 'bad link' })]))
  assert.throws(() => importData([fixture(1, { time: 'no date' })]))
  assert.match(toCSV(analyze([fixture(1, { text: '=1+2' })])), /"'=1\+2"/)
})
test('feed adapters normalize dates and links without inventing unavailable records', () => {
  const news = parseNews(
    '<rss><channel><item><title>City &amp; region</title><link>https://example.org/1</link><pubDate>Mon, 08 Jan 2024 12:00:00 GMT</pubDate><source url="https://example.org">Journal</source></item></channel></rss>',
  )
  assert.equal(news[0].author, 'Journal')
  assert.equal(news[0].text, 'City & region')
  const stories = parseStories([
    {
      title: 'New bridge',
      author: 'ali',
      objectID: '12345',
      url: news[0].url,
      created_at: '2024-01-09T08:00:00Z',
    },
  ])
  assert.equal(stories[0].cites, news[0].url)
  assert.equal(parseNews('<rss><channel><item><title>Undated</title></item></channel></rss>').length, 0)
})
