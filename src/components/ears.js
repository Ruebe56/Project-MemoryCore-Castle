// The companion's ears in the header (alice-fixes, #473): what the ring around the portrait shows
// and what the mic button does. The listener's own state comes from voice_state.rs (`off` when no
// listener is alive); `busy` is the panel's own "working on a reply", which the listener cannot know.

const WORDS = {
  listening: (n) => `${n} is listening for her name`,
  hearing: () => 'Hearing you…',
  thinking: (n) => `${n} is thinking`,
  speaking: (n) => `${n} is speaking`,
  muted: () => 'Mic muted',
  nomic: () => 'No microphone found',
}

/**
 * The ring to show: null for no ring and no button (no listener), else one of
 * listening | hearing | thinking | speaking | muted | nomic.
 * Speaking and hearing win over thinking: they are what is happening in the room right now.
 */
export function ring(ears, busy) {
  const state = ears?.state
  if (!state || state === 'off') return null
  if (state === 'speaking' || state === 'hearing' || state === 'muted' || state === 'nomic') return state
  return busy ? 'thinking' : 'listening'
}

export function ringWords(r, name, ears) {
  if (!r) return ''
  const words = WORDS[r](name)
  const left = Math.round(ears?.window ?? 0)
  return r === 'listening' && left > 0 ? `${words} (no name needed for ${left} s)` : words
}

/** What a click asks for: unmute when muted, else mute. Null when there is nothing to switch. */
export function nextMode(ears) {
  const state = ears?.state
  if (!state || state === 'off' || state === 'nomic') return null
  return state === 'muted' ? 'alice' : 'mute'
}

export function buttonWords(ears) {
  const next = nextMode(ears)
  if (next === 'alice') return 'Unmute the mic'
  if (next === 'mute') return 'Mute the mic'
  return ''
}
