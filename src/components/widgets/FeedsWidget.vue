<script setup>
// HOME's FEEDS card: one small status list per `<memory folder>/feeds/*.json`. The companion (or
// any script) writes those files; Castle only reads them, every 20 seconds while HOME is visible.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { memoryFeeds, feedSwitch } from '../../api/castle.js'
import { staleNote, anyBusy, pick } from './feeds.js'

// `only`: this card shows that one feed (the POWER widget); `skip`: feeds that have their own card.
const props = defineProps({ only: { type: String, default: '' }, skip: { type: Array, default: () => [] } })
const all = ref(null)
const feeds = computed(() => pick(all.value, props.only, props.skip))
const now = ref(Date.now())
const pressed = ref({}) // "feed/id" -> true while a press waits for the feed to answer
const error = ref('')
let timer
let quick

async function read() {
  now.value = Date.now()
  if (document.visibilityState !== 'visible') return
  try {
    all.value = await memoryFeeds()
  } catch {
    // The last reading stays.
  }
  // While a switch is moving, look again every 3 seconds instead of every 20.
  const moving = anyBusy(feeds.value) || Object.keys(pressed.value).length > 0
  if (moving && !quick) quick = setInterval(read, 3000)
  if (!moving && quick) {
    clearInterval(quick)
    quick = null
  }
}

// The feed's own answer replaces the press once it says busy or has flipped.
function switchOf(f, r) {
  const key = `${f.name}/${r.id}`
  return pressed.value[key] ? 'busy' : r.switch
}

async function flip(f, r) {
  const key = `${f.name}/${r.id}`
  if (switchOf(f, r) === 'busy') return
  error.value = ''
  pressed.value = { ...pressed.value, [key]: true }
  try {
    await feedSwitch(f.name, r.id, r.switch !== 'on')
  } catch (e) {
    error.value = String(e)
  }
  // Give the feed's writer a moment to pick the request up, then trust only what it says.
  setTimeout(() => {
    const { [key]: _, ...rest } = pressed.value
    pressed.value = rest
    read()
  }, 2500)
  read()
}

onMounted(() => {
  read()
  timer = setInterval(read, 20000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearInterval(quick)
})
</script>

<template>
  <section class="widget card feeds">
    <p v-if="!feeds" class="empty">Checking…</p>
    <p v-else-if="!feeds.length && only" class="empty">No {{ only }} feed yet. A companion can write it to feeds/{{ only }}.json.</p>
    <p v-else-if="!feeds.length" class="empty">No feeds yet. A companion can write them to feeds/*.json in the memory folder.</p>
    <div v-for="f in feeds" :key="f.name" class="feed" :class="{ stale: staleNote(f, now) }">
      <h3><span class="icon">◉</span>{{ f.title }}<span v-if="staleNote(f, now)" class="note">{{ staleNote(f, now) }}</span></h3>
      <table v-if="f.columns?.length">
        <thead>
          <tr>
            <th scope="col"><span class="unseen">Name</span></th>
            <th v-for="c in f.columns" :key="c" scope="col" class="cell">{{ c }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in f.rows" :key="r.label" :class="r.state">
            <th v-if="r.cells.some(Boolean)" scope="row" :title="r.label">
              <span class="who"><span class="lamp" role="img" :aria-label="r.state" /><span class="name">{{ r.label }}</span><svg v-if="r.locked" class="lock" viewBox="0 0 16 16" role="img" aria-label="Always on"><title>Always on</title><path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" /><rect x="3" y="7" width="10" height="7" rx="1.8" /></svg></span>
            </th>
            <td v-for="(c, i) in r.cells.some(Boolean) ? r.cells : []" :key="i" class="cell">{{ c || '–' }}</td>
            <td v-if="!r.cells.some(Boolean)" :colspan="f.columns.length + 1" class="says"><span class="lamp" role="img" :aria-label="r.state" /> {{ r.label }}: {{ r.detail }}</td>
          </tr>
        </tbody>
      </table>
      <table v-else class="list">
        <tbody>
          <tr v-for="r in f.rows" :key="r.label" :class="r.state">
            <th scope="row" :title="r.label">
              <span class="who"><span class="lamp" role="img" :aria-label="r.state" /><span class="name">{{ r.label }}</span></span>
            </th>
            <td class="about" :title="r.detail">{{ r.detail }}</td>
            <td v-if="f.rows.some((x) => x.switch)" class="flip">
              <button
                v-if="r.switch"
                type="button"
                class="switch"
                :class="switchOf(f, r)"
                role="switch"
                :aria-checked="r.switch === 'on'"
                :aria-label="r.label"
                :disabled="switchOf(f, r) === 'busy'"
                :title="switchOf(f, r) === 'busy' ? 'Switching…' : r.switch === 'on' ? `Turn ${r.label} off` : `Turn ${r.label} on`"
                @click="flip(f, r)"
              ><span class="knob" /></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="error" class="err">{{ error }}</p>
  </section>
</template>

<style scoped>
.card {
  padding: 14px 18px;
  box-sizing: border-box;
}
h3 {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin: 0 0 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.14em;
}
.feed + .feed h3 {
  margin-top: 12px;
}
.icon {
  color: var(--accent);
}
.note {
  margin-left: auto;
  font-size: 11px;
  letter-spacing: 0;
  color: var(--text-dim);
}
.switch {
  position: relative;
  width: 26px;
  height: 14px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: transparent;
  cursor: pointer;
  transition: background 0.15s;
}
.switch .knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-dim);
  transition: left 0.15s;
}
.switch.on {
  background: color-mix(in srgb, var(--accent) 35%, transparent);
  border-color: var(--accent);
}
.switch.on .knob {
  left: 14px;
  background: var(--accent);
}
.switch.busy {
  cursor: wait;
  opacity: 0.6;
}
.switch.busy .knob {
  left: 8px;
  animation: blink 0.9s ease-in-out infinite alternate;
}
.switch:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: 2px;
}
@keyframes blink {
  to {
    opacity: 0.3;
  }
}
.err {
  margin: 8px 0 0;
  font-size: 11px;
  color: #e06a6a;
}
.lamp {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-dim);
  opacity: 0.5;
}
.on .lamp {
  background: #5ee08f;
  opacity: 1;
  box-shadow: 0 0 6px #5ee08f;
}
.warn .lamp {
  background: #f2c14e;
  opacity: 1;
}
.off .lamp {
  background: #e06a6a;
  opacity: 0.9;
}
.flip .switch {
  display: inline-block;
  vertical-align: middle;
}
/* a feed of numbers: each number column is as wide as its longest number, the name gets all the rest */
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
th,
td {
  padding: 2px 0;
  font-weight: 400;
  text-align: left;
}
thead th {
  padding: 0 0 2px;
  font-size: 11px;
  color: var(--text-dim);
}
.cell {
  width: 1%;
  padding-left: 12px;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
tbody tr + tr {
  border-top: 1px solid color-mix(in srgb, var(--line) 55%, transparent);
}
tbody th {
  max-width: 0;
}
.who {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
/* a list of states: the name is always whole, the words end on one line, the switches have a column of their own */
.list th {
  width: 1%;
  max-width: none;
  padding: 1px 0;
}
.list .name {
  max-width: 11em;
}
.list td {
  padding: 1px 0;
}
.list .about {
  max-width: 0;
  padding-left: 12px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  text-align: right;
  font-size: 12px;
  color: var(--text-dim);
}
.list .flip {
  width: 36px;
  text-align: right;
  line-height: 0;
}
.lamp {
  flex: none;
  display: inline-block;
}
.lock {
  flex: none;
  width: 12px;
  height: 12px;
  margin-left: -4px;
  fill: none;
  stroke: var(--text-dim);
  stroke-width: 1.6;
}
tr.off .cell {
  color: var(--text-dim);
}
.unseen {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.stale tbody {
  opacity: 0.55;
}
.empty {
  margin: 0;
  font-size: 13px;
  color: var(--text-dim);
}
</style>
