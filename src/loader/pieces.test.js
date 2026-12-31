import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { oneByOne, timed } from './pieces.js'

describe('the pieces of the start', () => {
  it('says how long a piece took, and one that fails or hangs holds nothing up', async () => {
    const times = {}
    let clock = 100
    await timed('home', () => { clock = 350.4 }, 1000, times, () => clock)
    expect(times.home).toBe(250)
    await timed('broken', () => { throw new Error('no') }, 1000, times)
    await timed('hangs', () => new Promise(() => {}), 20, times)
    expect(Object.keys(times)).toEqual(['home', 'broken', 'hangs'])
  })

  it('gets the rooms ready one after another', async () => {
    const seen = []
    const room = (id) => ({ id, limit: 1000, work: async () => { seen.push(`${id} begins`); await null; seen.push(`${id} ends`) } })
    await oneByOne([room('library'), room('studio')], {})
    expect(seen).toEqual(['library begins', 'library ends', 'studio begins', 'studio ends'])
  })

  it('HOME waits for no room it does not show, and not for the internet', () => {
    const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
    const before = app.slice(app.indexOf('const loading = Promise.allSettled(['), app.indexOf('loaderDone()'))
    const after = app.slice(app.indexOf('loaderDone()'))
    for (const work of ['prepareStudio', 'prepareAppearance', 'prepareWorld', 'prepareLibrary', 'loadBackup']) {
      expect(before).not.toContain(work)
      expect(after).toContain(work)
    }
  })
})
