import { describe, expect, it } from 'vitest'
import { buttonWords, nextMode, ring, ringWords } from './ears.js'

describe('ears ring', () => {
  it('shows nothing without a live listener', () => {
    expect(ring(null, false)).toBe(null)
    expect(ring({ state: 'off' }, true)).toBe(null)
    expect(ring({}, false)).toBe(null)
  })
  it('listening becomes thinking while a reply is being written', () => {
    expect(ring({ state: 'listening' }, false)).toBe('listening')
    expect(ring({ state: 'listening' }, true)).toBe('thinking')
  })
  it('what happens in the room wins over thinking', () => {
    for (const s of ['speaking', 'hearing', 'muted', 'nomic']) expect(ring({ state: s }, true)).toBe(s)
  })
  it('names the open window only while listening', () => {
    expect(ringWords('listening', 'Alice', { window: 12.4 })).toBe('Alice is listening for her name (no name needed for 12 s)')
    expect(ringWords('listening', 'Alice', { window: 0 })).toBe('Alice is listening for her name')
    expect(ringWords('thinking', 'Alice', { window: 30 })).toBe('Alice is thinking')
    expect(ringWords(null, 'Alice', {})).toBe('')
  })
})

describe('mic button', () => {
  it('mutes when listening, unmutes when muted', () => {
    expect(nextMode({ state: 'listening' })).toBe('mute')
    expect(nextMode({ state: 'hearing' })).toBe('mute')
    expect(nextMode({ state: 'speaking' })).toBe('mute')
    expect(nextMode({ state: 'muted' })).toBe('alice')
    expect(buttonWords({ state: 'muted' })).toBe('Unmute the mic')
    expect(buttonWords({ state: 'listening' })).toBe('Mute the mic')
  })
  it('has nothing to switch with no listener or no microphone', () => {
    expect(nextMode({ state: 'off' })).toBe(null)
    expect(nextMode({ state: 'nomic' })).toBe(null)
    expect(nextMode(null)).toBe(null)
    expect(buttonWords({ state: 'off' })).toBe('')
  })
})
