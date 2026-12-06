import { describe, expect, it } from 'vitest'
import { STALE_MS, anyBusy, isStale, pick, staleNote } from './feeds.js'

const now = new Date('2026-11-16T10:30:00+08:00').getTime()

describe('which feeds a card shows', () => {
  const all = [{ name: 'senses' }, { name: 'power' }, { name: 'weather' }]
  it('the POWER card shows only power', () => {
    expect(pick(all, 'power').map((f) => f.name)).toEqual(['power'])
  })
  it('the FEEDS card shows the rest, never power', () => {
    expect(pick(all, '', ['power']).map((f) => f.name)).toEqual(['senses', 'weather'])
  })
  it('no only and no skip shows every feed, as before', () => {
    expect(pick(all).map((f) => f.name)).toEqual(['senses', 'power', 'weather'])
  })
  it('a missing power feed leaves its card empty, not showing the others', () => {
    expect(pick([{ name: 'senses' }], 'power')).toEqual([])
  })
  it('keeps "not read yet" as it is', () => {
    expect(pick(null, 'power')).toBe(null)
  })
})

describe('feeds', () => {
  it('a fresh feed is not stale', () => {
    expect(isStale({ updated: '2026-11-16T10:29:30+08:00' }, now)).toBe(false)
    expect(staleNote({ updated: '2026-11-16T10:29:30+08:00' }, now)).toBe('')
  })
  it('an old feed is stale, with minutes then hours', () => {
    expect(isStale({ updated: new Date(now - STALE_MS - 1000).toISOString() }, now)).toBe(true)
    expect(staleNote({ updated: '2026-11-16T10:20:00+08:00' }, now)).toBe('not updated for 10 min')
    expect(staleNote({ updated: '2026-11-16T07:30:00+08:00' }, now)).toBe('not updated for 3 h')
  })
  it('no time or a bad time is never judged', () => {
    expect(isStale({ updated: '' }, now)).toBe(false)
    expect(isStale({ updated: 'soon' }, now)).toBe(false)
    expect(isStale(null, now)).toBe(false)
  })
  it('anyBusy sees a moving switch and nothing else', () => {
    expect(anyBusy([{ rows: [{ switch: 'on' }, { switch: 'busy' }] }])).toBe(true)
    expect(anyBusy([{ rows: [{ switch: 'on' }, { switch: 'off' }, {}] }])).toBe(false)
    expect(anyBusy(null)).toBe(false)
  })
})
