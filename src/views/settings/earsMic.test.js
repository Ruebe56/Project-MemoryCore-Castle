import { readFileSync } from 'node:fs'
import { compileTemplate, parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

// alice-fixes (2026-12-09): Settings > Companion > Ears, the listener's microphone picker.
describe('CompanionPane.vue - Ears', () => {
  const source = readFileSync(new URL('./CompanionPane.vue', import.meta.url), 'utf8')
  const { descriptor, errors } = parse(source)
  const api = readFileSync(new URL('../../api/castle.js', import.meta.url), 'utf8')
  const lib = readFileSync(new URL('../../../src-tauri/src/lib.rs', import.meta.url), 'utf8')

  it('compiles', () => {
    expect(errors).toEqual([])
    const out = compileTemplate({ source: descriptor.template.content, filename: 'CompanionPane.vue', id: 't' })
    expect(out.errors).toEqual([])
  })

  it('shows the dropdown only when the ears listed their mics', () => {
    const t = descriptor.template.content
    expect(t).toMatch(/<SettingGroup id="ears"/)
    expect(t).toMatch(/<GlassSelect\s+v-if="mics"/)
    expect(t).toMatch(/:options="mics\.devices"/)
  })

  it('reaches the two commands, and they are registered', () => {
    expect(api).toMatch(/voiceMicList = \(\) => invoke\('voice_mic_list'\)/)
    expect(api).toMatch(/voiceMicChoose = \(name\) => invoke\('voice_mic_choose', \{ name \}\)/)
    expect(lib).toMatch(/voice_state::voice_mic_list,/)
    expect(lib).toMatch(/voice_state::voice_mic_choose,/)
  })

  it('a failed pick says so on the row instead of claiming it saved', () => {
    const s = descriptor.scriptSetup.content
    const fail = s.indexOf("rows.failed('ears-mic'")
    const ok = s.indexOf("rows.saved('ears-mic')")
    expect(fail).toBeGreaterThan(-1)
    expect(ok).toBeGreaterThan(fail)
  })
})
