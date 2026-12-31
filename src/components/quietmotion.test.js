// What moves without end on HOME moves in small steps, and never as a shadow. A smooth motion is drawn as often as the
// screen can (144 times a second on some), and a shadow that changes is painted again each time, with all that Chat
// holds: one beating dot beside the portrait kept a whole processor core busy.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const ALWAYS_THERE = ['CompanionHeader.vue', 'ChatEntries.vue']

describe('what moves on HOME without end', () => {
  for (const file of ALWAYS_THERE) {
    const css = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').split('<style scoped>')[1]
    const endless = [...css.matchAll(/animation:\s*([\w-]+)([^;]*\binfinite\b[^;]*);/g)].map((m) => ({ name: m[1], how: m[0] }))

    it(`moves in small steps (${file})`, () => {
      expect(endless.length).toBeGreaterThan(0)
      for (const { how } of endless) expect(how).toMatch(/steps\(\d+/)
    })

    it(`changes only strength and place (${file})`, () => {
      for (const { name } of endless) {
        const frames = css.match(new RegExp(`@keyframes ${name} \\{((?:[^{}]|\\{[^{}]*\\})*)\\}`))
        expect(frames, name).not.toBeNull()
        const changed = [...frames[1].matchAll(/([a-z-]+):/g)].map((m) => m[1])
        expect(changed.filter((property) => !['opacity', 'transform'].includes(property)), name).toEqual([])
      }
    })
  }

  it('the gauges, which move every three seconds, move in small steps too', () => {
    for (const file of ['GaugeWidget.vue', 'DialGauge.vue']) {
      const css = readFileSync(new URL(`./widgets/${file}`, import.meta.url), 'utf8')
      expect(css.match(/transition:[^;]*stroke-dasharray[^;]*;/)[0], file).toMatch(/stroke-dasharray [\d.]+s steps\(\d+/)
    }
  })
})
