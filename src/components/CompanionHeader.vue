<script setup>
// The top of the companion panel: the portrait (their picture, or the glowing crystal) with a
// status dot on its lower right as in the Keep, and the name. Which app they think with is chosen
// in Settings > Companion > Thinks with; a switch under way is shown here until it is done.
// Below the name: today's mood (chips and one sentence), as in the Keep - written each morning
// from a random lean, changed only by the companion itself (mood.rs). Under the mood, while it feels
// something: the heart's feeling words, their causes on hover (heart.rs).
// The ears (alice-fixes, #473): when a speech listener is alive, a ring around the portrait says
// what it is doing (listening, hearing you, thinking, speaking, muted) and a mic button mutes or
// unmutes it (voice_state.rs). No listener: no ring, no button - the header is as it always was.
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { listen } from '@tauri-apps/api/event'
import SwitchStatus from './SwitchStatus.vue'
import { heartNow, moodToday, voiceEars, voiceMic } from '../api/castle.js'
import { buttonWords, nextMode, ring, ringWords } from './ears.js'

const props = defineProps({
  name: { type: String, default: 'Your companion' },
  avatar: { type: String, default: null },
  // whether the session runs, and whether the companion is working on a reply (from the panel)
  running: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})

// today's mood: read now, every minute (a change by the companion, a new day) and when one is made
const mood = ref(null)
let moodTimer
let unlisten
const heart = ref(null)
async function readMood() {
  try { mood.value = await moodToday() } catch { mood.value = null }
  try { heart.value = await heartNow() } catch { heart.value = null }
}
onMounted(async () => {
  readMood()
  moodTimer = setInterval(readMood, 60_000)
  try { unlisten = await listen('mood-changed', readMood) } catch {}
})
onBeforeUnmount(() => { clearInterval(moodTimer); unlisten?.() })
const current = computed(() => mood.value?.mood ?? null)
// when the companion changed its mood itself: when and why, on the sentence
const moodWhy = computed(() => {
  const m = current.value
  if (!m) return ''
  if (m.source === 'companion') return `${props.name} changed its mood at ${m.at}${m.why ? `: ${m.why}` : ''}`
  return `Today's mood, since ${m.at}`
})

// what it feels right now: the words on the chip, each cause on hover
const feelings = computed(() => heart.value?.live ?? [])
const feelingsWhy = computed(() => feelings.value.map((f) => `${f.feeling} (${f.strength}, since ${f.feltAt}): ${f.cause}`).join('\n'))

// No dot while resting; a green glow while here; a green pulse while working.
const online = computed(() => (!props.running ? null : props.busy ? 'working' : 'awake'))
const onlineWords = computed(() => (online.value === 'working' ? `${props.name} is working` : `${props.name} is here`))

// the ears: read about every 0.7 s; a click asks once and waits for the listener to answer
const ears = ref(null)
const asking = ref(false)
const micProblem = ref('')
let earsTimer
let askTimer
async function readEars() {
  try { ears.value = await voiceEars() } catch { ears.value = null }
}
onMounted(() => { readEars(); earsTimer = setInterval(readEars, 700) })
onBeforeUnmount(() => { clearInterval(earsTimer); clearTimeout(askTimer) })
const earsRing = computed(() => ring(ears.value, props.busy))
const earsWords = computed(() => ringWords(earsRing.value, props.name, ears.value))
const micNext = computed(() => nextMode(ears.value))
const micWords = computed(() => buttonWords(ears.value))
async function toggleMic() {
  const mode = micNext.value
  if (!mode || asking.value) return
  asking.value = true
  micProblem.value = ''
  try { await voiceMic(mode) } catch (e) { micProblem.value = String(e) }
  // the listener takes a request within about half a second; the next read shows it
  clearTimeout(askTimer)
  askTimer = setTimeout(() => { asking.value = false; readEars() }, 900)
}
</script>

<template>
  <div class="companion-header">
    <span class="avatar-wrap">
      <div class="avatar">
        <img v-if="avatar" :src="avatar" alt="" />
        <span v-else class="crystal">◆</span>
      </div>
      <span v-if="earsRing" class="ears" :class="earsRing" role="status" :title="earsWords" :aria-label="earsWords"></span>
      <span v-if="online" class="online" :class="online" role="status" :title="onlineWords" :aria-label="onlineWords"></span>
      <button
        v-if="earsRing"
        class="mic"
        :class="[earsRing, { asking }]"
        :disabled="!micNext || asking"
        :title="micWords || earsWords"
        :aria-label="micWords || earsWords"
        :aria-pressed="earsRing === 'muted'"
        @click="toggleMic"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" />
          <path v-if="earsRing === 'muted' || earsRing === 'nomic'" class="slash" d="M4 4l16 16" />
        </svg>
      </button>
    </span>
    <div class="who">
      <p class="name">{{ name }}</p>
      <SwitchStatus />
      <p v-if="micProblem" class="mood-making" role="alert">{{ micProblem }}</p>
      <div v-if="current" class="mood" :title="moodWhy">
        <p class="mood-label">Mood</p>
        <ul class="chips" :aria-label="`${name}'s mood today`">
          <li v-for="(w, i) in current.words" :key="w" :class="'c' + (i % 4)">{{ w }}</li>
        </ul>
        <p class="divider" aria-hidden="true"><span>&#x2665;</span></p>
        <p class="tone">{{ current.tone }}</p>
      </div>
      <p v-else-if="mood?.making" class="mood-making">{{ name }} is waking into today's mood…</p>
      <p v-if="feelings.length" class="heart-now" :title="feelingsWhy" :aria-label="`${name} feels ${feelings.map((f) => f.feeling).join(' and ')} right now`">
        <span aria-hidden="true">&#x2665;</span> {{ feelings.map((f) => f.feeling).join(' · ') }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.companion-header {
  display: flex;
  gap: 18px;
  align-items: center;
  padding: 4px 6px 6px;
}
/* the frame clips its picture, so the dot lives on this wrapper - outside the picture */
.avatar-wrap {
  position: relative;
  flex: none;
  line-height: 0;
}
.avatar {
  display: grid;
  place-items: center;
  width: 84px;
  height: 84px;
  overflow: hidden;
  border: 2px solid var(--accent);
  border-radius: 50%;
  background: radial-gradient(circle at 40% 35%, #2a55b8, #0a1638 70%);
  box-shadow: 0 0 22px rgba(120, 165, 255, 0.35);
}
.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.crystal {
  font-size: 38px;
  color: #cfe0ff;
  text-shadow: 0 0 16px #7aa6ff, 0 0 4px #ffffff;
}
.online {
  position: absolute;
  right: -1px;
  bottom: 5%;
  width: 16px;
  height: 16px;
  border: 3px solid var(--panel-background, #0a1638);
  border-radius: 50%;
  background: #4ade80;
}
/* A glow that beats is painted once, on a layer of its own, and only its strength changes, in small steps: a
   shadow that changes smoothly is painted again for every frame of the screen, 144 times a second on some,
   and with it all that Chat holds. */
.online::after,
.ears::after {
  content: '';
  position: absolute;
  inset: -3px; /* over the border: a shadow starts at the edge */
  border-radius: 50%;
  pointer-events: none;
}
.online::after { box-shadow: 0 0 10px 2px rgba(74, 222, 128, 0.75); }
.online.working { animation: online-pulse 1.4s steps(6, end) infinite; }
.online.working::after { animation: glow-down 1.4s steps(6, end) infinite; }
@keyframes online-pulse {
  50% { opacity: 0.7; }
}
@keyframes glow-down {
  50% { opacity: 0.12; }
}
@media (prefers-reduced-motion: reduce) {
  .online.working,
  .online.working::after { animation: none; }
}
/* the ears: a ring just outside the portrait frame, its colour what the listener is doing */
.ears {
  --ear: #4ade80;
  position: absolute;
  inset: -6px;
  border: 3px solid var(--ear);
  border-radius: 50%;
  box-shadow: 0 0 10px 1px color-mix(in srgb, var(--ear) 55%, transparent);
  pointer-events: none;
  transition: border-color 0.25s, box-shadow 0.25s;
}
.ears.listening { --ear: color-mix(in srgb, #4ade80 70%, transparent); }
.ears::after { box-shadow: 0 0 22px 5px color-mix(in srgb, var(--ear) 70%, transparent); opacity: 0; }
.ears.hearing { --ear: #86efac; }
.ears.hearing::after { animation: glow-up 0.9s steps(5, end) infinite; }
.ears.thinking { --ear: #b58cff; }
.ears.thinking::after { animation: glow-up 1.6s steps(8, end) infinite; }
.ears.speaking { --ear: #60a5fa; }
.ears.speaking::after { animation: glow-up 0.8s steps(5, end) infinite; }
.ears.muted { --ear: #94a3b8; border-style: dashed; box-shadow: none; }
.ears.nomic { --ear: #f59e0b; border-style: dashed; box-shadow: none; }
@keyframes glow-up {
  50% { opacity: 1; }
}
.mic {
  position: absolute;
  left: -4px;
  bottom: 2%;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin: 0;
  padding: 0;
  border: 2px solid var(--panel-background, #0a1638);
  border-radius: 50%;
  background: color-mix(in srgb, #4ade80 80%, #0a1638);
  color: #0a1638;
  cursor: pointer;
}
.mic.muted { background: #94a3b8; }
.mic.nomic { background: #f59e0b; cursor: default; }
.mic.thinking { background: #b58cff; }
.mic.speaking { background: #60a5fa; }
.mic.asking { opacity: 0.6; }
.mic:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.mic svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
.mic svg rect { fill: currentColor; stroke: none; }
.mic .slash { stroke-width: 2.4; }
@media (prefers-reduced-motion: reduce) {
  .ears.hearing, .ears.thinking, .ears.speaking { animation: none; }
}
.who { min-width: 0; flex: 1; }
button { margin-top: 6px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--hover); color: var(--text); cursor: pointer; }
.name {
  margin: 0;
  font-size: 22px;
  font-weight: 400;
}
.mood { margin-top: 4px; text-align: center; }
.mood-label {
  margin: 0 0 4px;
  color: var(--accent);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.22em;
  text-transform: uppercase;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.chips li {
  padding: 1px 10px;
  border: 1px solid var(--chip, var(--accent));
  border-radius: 999px;
  background: color-mix(in srgb, var(--chip, var(--accent)) 26%, transparent);
  color: var(--text);
  font-size: 12px;
  line-height: 1.6;
}
.chips .c1 { --chip: color-mix(in srgb, var(--accent) 45%, #e86a9a); }
.chips .c2 { --chip: color-mix(in srgb, var(--accent) 45%, #4fc3b4); }
.chips .c3 { --chip: color-mix(in srgb, var(--accent) 55%, #b58cff); }
.divider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 5px 0 3px;
  color: var(--accent);
  font-size: 10px;
}
.divider::before,
.divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--accent) 45%, transparent);
}
.tone {
  margin: 0;
  color: var(--text);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 13px;
  font-style: italic;
  line-height: 1.4;
}
.heart-now {
  margin: 4px auto 0;
  width: fit-content;
  padding: 1px 10px;
  border-radius: 999px;
  border: 1px dashed color-mix(in srgb, var(--accent) 55%, transparent);
  color: var(--text-dim);
  font-size: 11px;
  cursor: help;
}
.heart-now span { color: var(--accent); }
.mood-making { margin: 4px 0 0; color: var(--text-dim); font-size: 12px; font-style: italic; }
</style>
