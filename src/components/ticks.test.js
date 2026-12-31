import { describe, expect, it } from 'vitest'
import { clearNotSent, drawnLines, localSend, markNotSent, mergeEntries, newestLines, PAGE, pagesToAsk, resetEntries, sameWords, stillSending } from './ticks.js'

const states = (list) => list.map((m) => [m.role, m.text, m.state ?? null])

describe("the member's message ticks", () => {
  it('sent while the companion works: sending, then queued, then read when it is taken in mid-turn', () => {
    let list = [localSend('add upload and download')]
    expect(states(list)).toEqual([['member', 'add upload and download', 'sending']])
    list = mergeEntries(list, [{ id: 'q1', role: 'member', text: 'add upload and download', state: 'queued' }])
    expect(states(list)).toEqual([['member', 'add upload and download', 'queued']])
    list = mergeEntries(list, [{ id: 'r1', role: 'receipt', text: 'add upload and download', state: 'absorbed_mid_turn' }])
    expect(states(list)).toEqual([['member', 'add upload and download', 'read']])
  })

  it('queued, then read as the next turn: shown once', () => {
    let list = mergeEntries([], [{ id: 'q1', role: 'member', text: 'one  more\nthing', state: 'queued' }])
    list = mergeEntries(list, [
      { id: 'r1', role: 'receipt', text: 'one more thing', state: 'dequeued' },
      { id: 'u1', role: 'member', text: 'one more thing' },
      { id: 'a1', role: 'companion', text: 'yes' },
    ])
    expect(states(list)).toEqual([['member', 'one  more\nthing', 'read'], ['companion', 'yes', null]])
  })

  it('sent while the companion is idle: sending, then read', () => {
    let list = [{ id: 'a0', role: 'companion', text: 'hi' }, localSend('hello')]
    list = mergeEntries(list, [{ id: 'u1', role: 'member', text: 'hello' }])
    expect(states(list)).toEqual([['companion', 'hi', null], ['member', 'hello', 'read']])
  })

  it('a queued message taken back leaves Chat', () => {
    let list = mergeEntries([], [{ id: 'q1', role: 'member', text: 'oops', state: 'queued' }])
    list = mergeEntries(list, [{ id: 'r1', role: 'receipt', text: 'oops', state: 'popped_for_edit' }])
    expect(list).toEqual([])
  })

  it('a full reload keeps only the just-sent messages the record does not hold yet', () => {
    const old = [localSend('kept'), localSend('answered')]
    const list = resetEntries(old, [{ id: 'u1', role: 'member', text: 'answered' }])
    expect(states(list)).toEqual([['member', 'answered', 'read'], ['member', 'kept', 'sending']])
  })

  it('a message the terminal kept in its box is marked Not sent, cleared on Send again', () => {
    const bubble = localSend('fix the upload')
    let list = [{ id: 'a0', role: 'companion', text: 'hi' }, bubble]
    expect(stillSending(list, bubble.id)).toBe(true)
    list = markNotSent(list, bubble.id)
    expect(list[1].notSent).toBe(true)
    expect(list[0]).toEqual({ id: 'a0', role: 'companion', text: 'hi' })
    expect(stillSending(list, bubble.id)).toBe(false)
    list = clearNotSent(list, bubble.id)
    expect('notSent' in list[1]).toBe(false)
    expect(stillSending(list, bubble.id)).toBe(true)
  })

  it('only a local bubble is marked, and the record taking it in drops the mark', () => {
    const read = { id: 'u1', role: 'member', text: 'hello', state: 'read' }
    expect(markNotSent([read], 'u1')).toEqual([read])
    let list = markNotSent([localSend('fix the upload')], 'nope')
    expect(list[0].notSent).toBeUndefined()
    const bubble = localSend('fix the upload')
    list = mergeEntries(markNotSent([bubble], bubble.id), [{ id: 'u2', role: 'member', text: 'fix the upload' }])
    expect(states(list)).toEqual([['member', 'fix the upload', 'read']])
    expect(list[0].notSent).toBeUndefined()
    expect(stillSending(list, bubble.id)).toBe(false)
  })
})

describe('clearsChat', async () => {
  const { clearsChat } = await import('./ticks.js')
  it('takes /clear and /new alone, any case, and nothing else', () => {
    for (const word of ['/clear', '/new', ' /CLEAR ', '/New\n']) expect(clearsChat(word)).toBe(true)
    for (const not of ['/clearer', 'please /clear', '/compact', '', null, 'new']) expect(clearsChat(not)).toBe(false)
  })
})

describe('a line sent with a picture', () => {
  const sent = '"C:\\Shots\\my shot 1.png" look at this'
  const record = { id: 'r1', role: 'member', text: '[Image #8]\n\nlook at this', at: '2026-12-25T11:00:00Z', pictures: ['C:/t/a.png'] }

  it('is shown once: the record answers the bubble, its path and marker aside', () => {
    const list = mergeEntries([localSend(sent)], [record])
    expect(list.map((m) => m.id)).toEqual(['r1'])
    expect(resetEntries([localSend(sent)], [record]).map((m) => m.id)).toEqual(['r1'])
  })

  it('two different lines stay two', () => {
    expect(sameWords(sent, 'look at this')).toBe(true)
    expect(mergeEntries([localSend('look at that')], [record])).toHaveLength(2)
  })
})

describe('the same words again', () => {
  const queued = { id: 'q', role: 'member', text: 'status', state: 'queued', at: '2026-12-25T10:36:00.000Z' }
  const taken = { id: 'r', role: 'receipt', text: 'status', state: 'absorbed_mid_turn' }
  const line = (at) => ({ id: 'n', role: 'member', text: 'status', at })

  it('are the queued message itself when the queue is read, also after a long step', () => {
    for (const at of ['2026-12-25T10:36:20.000Z', '2026-12-25T11:20:00.000Z']) expect(states(mergeEntries([], [queued, taken, line(at)]))).toEqual([['member', 'status', 'read']])
    expect(mergeEntries([], [{ ...queued, at: undefined }, line(undefined)]), 'lines without a time, as before').toHaveLength(1)
  })

  it('are another message a day later, and stand in their own place', () => {
    const later = mergeEntries([], [queued, taken, { id: 'c', role: 'companion', text: 'All well.' }, line('2026-12-26T08:19:00.000Z')])
    expect(later.map((m) => m.id)).toEqual(['q', 'c', 'n'])
  })
})

describe('a long talk stays light', () => {
  const talk = Array.from({ length: 10 }, (_, n) => [{ id: `m${n}`, role: n % 2 ? 'companion' : 'member', text: `line ${n}` }, { id: `w${n}`, role: 'work', text: 'reads a file' }]).flat()

  it('counts only what Chat draws a line for', () => {
    expect(drawnLines(talk)).toBe(10)
    expect(drawnLines([{ role: 'work' }, { role: 'receipt' }, { role: 'peer' }, { role: 'plan-file' }, { role: 'picture' }, { role: 'voice' }])).toBe(2)
    expect(drawnLines([])).toBe(0)
  })

  it('asks for more than it shows, however long or short the talk on the page became', () => {
    const lines = (n) => Array.from({ length: n }, (_, i) => ({ id: `l${i}`, role: 'companion', text: `${i}` }))
    expect(pagesToAsk(lines(PAGE), 1)).toBe(2)
    expect(pagesToAsk(lines(PAGE - 3), 1), 'some lines became one').toBe(2)
    expect(pagesToAsk(lines(PAGE * 2 + 50), 1), 'a day of new lines').toBe(3)
    expect(pagesToAsk(lines(PAGE * 3 - 1), 3)).toBe(4)
    for (let n = 1; n < PAGE * 5; n += 7) expect(pagesToAsk(lines(n), 1) * PAGE).toBeGreaterThan(n)
  })

  it('keeps the newest lines with every step after the first of them', () => {
    const kept = newestLines(talk, 3)
    expect(kept.map((m) => m.id)).toEqual(['m7', 'w7', 'm8', 'w8', 'm9', 'w9'])
    expect(newestLines(talk, 1).map((m) => m.id)).toEqual(['m9', 'w9'])
  })

  it('leaves a talk that is not longer as it is', () => {
    expect(newestLines(talk, 10)).toEqual(talk)
    expect(newestLines(talk, 99)).toBe(talk)
    expect(newestLines([], 3)).toEqual([])
  })
})
