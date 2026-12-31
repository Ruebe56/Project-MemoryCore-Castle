import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { measureLetters } from './logwidth.js'

describe("the width of the Log's letters", () => {
  it('is measured again through an option that changes, with the colours as they were', () => {
    const theme = { background: '#0000', foreground: '#eee' }
    const heard = []
    let kept = theme
    // like xterm's own options: a change is told only when the value is another one
    const options = {
      get theme() { return kept },
      set theme(next) { if (next !== kept) { kept = next; heard.push(next) } },
    }
    measureLetters({ options })
    expect(heard).toEqual([theme])
  })

  it('is measured again when a hidden Log comes into sight, before the lines are fitted', () => {
    const vue = readFileSync(new URL('./TerminalPanel.vue', import.meta.url), 'utf8')
    const fit = vue.slice(vue.indexOf('function fitNow()'), vue.indexOf('function scheduleFit()'))
    expect(fit).toMatch(/clientWidth === 0\) \{\s+measuredHidden = true\s+return/)
    expect(fit).toMatch(/if \(measuredHidden\) \{\s+measuredHidden = false\s+measureLetters\(term\)/)
    expect(fit.indexOf('measureLetters(term)')).toBeLessThan(fit.indexOf('fit.fit()'))
  })
})
