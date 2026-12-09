import { readFileSync } from 'node:fs'
import { compileTemplate, parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

// alice-fixes: the arrow back to the newest message. It must sit OUTSIDE the scroller (or it
// scrolls away with the lines it is meant to bring back), and the dot means a new message only.
describe('ChatEntries.vue - back to the latest', () => {
  const source = readFileSync(new URL('./ChatEntries.vue', import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source)

  it('compiles', () => {
    expect(errors).toEqual([])
    const out = compileTemplate({ source: descriptor.template.content, filename: 'ChatEntries.vue', id: 't' })
    expect(out.errors).toEqual([])
  })

  it('puts the arrow beside the scroller, not inside it', () => {
    const root = descriptor.template.ast.children.filter((n) => n.type === 1)
    expect(root).toHaveLength(1)
    const feed = root[0]
    expect(feed.props.find((p) => p.name === 'class')?.value?.content).toBe('feed')
    const kids = feed.children.filter((n) => n.type === 1)
    const scroller = kids.find((n) => n.props.some((p) => p.name === 'class' && p.value?.content === 'messages'))
    const arrow = kids.find((n) => n.props.some((p) => p.name === 'class' && p.value?.content === 'to-latest'))
    expect(scroller, 'the scroller is a child of the feed').toBeTruthy()
    expect(arrow, 'the arrow is a child of the feed').toBeTruthy()
    expect(JSON.stringify(scroller.children)).not.toContain('to-latest')
  })

  it('uses the shared arrow', () => {
    expect(descriptor.scriptSetup.content).toMatch(/import ToLatestButton from '\.\/ToLatestButton\.vue'/)
  })

  it('shows only when away, and the dot follows the message count', () => {
    const script = descriptor.scriptSetup.content
    expect(descriptor.template.content).toMatch(/v-if="away"/)
    expect(script).toMatch(/\(\) => props\.items\.length/)
    expect(script).toMatch(/now > before && away\.value/)
    // reaching the bottom by hand clears it
    expect(script).toMatch(/if \(stick\) unseen\.value = false/)
  })
})

describe('TerminalPanel.vue - back to the latest in the Log', () => {
  const source = readFileSync(new URL('./TerminalPanel.vue', import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source)

  it('compiles', () => {
    expect(errors).toEqual([])
    const out = compileTemplate({ source: descriptor.template.content, filename: 'TerminalPanel.vue', id: 't' })
    expect(out.errors).toEqual([])
  })

  it('shows the arrow only on the Log while away, beside the terminal surface', () => {
    const t = descriptor.template.content
    expect(t).toMatch(/<ToLatestButton v-if="view === 'log' && logAway"/)
    // a sibling of the surface (inside it, xterm would own and clear it)
    const surface = t.indexOf('ref="surface" class="surface"></div>')
    expect(surface).toBeGreaterThan(-1)
    expect(t.indexOf('<ToLatestButton', surface)).toBeGreaterThan(surface)
  })

  it('follows the terminal: user scroll, new output, and a jump to the bottom', () => {
    const s = descriptor.scriptSetup.content
    expect(s).toMatch(/term\.onScroll\(checkLogScroll\)/)
    expect(s).toMatch(/term\.onWriteParsed\(checkLogScroll\)/)
    expect(s).toMatch(/buffer\.viewportY < buffer\.baseY - 1/)
    expect(s).toMatch(/term\?\.scrollToBottom\(\)/)
  })
})
