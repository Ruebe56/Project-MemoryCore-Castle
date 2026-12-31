// The pieces of the start. HOME waits only for what it shows; the rooms get ready after it is open, one
// after another, so a large gallery or a slow site never keeps the member on the start-up screen. A room
// opened before its turn reads for itself, as it always did.

// Runs one piece with a limit of its own: it never throws, and one that hangs is left behind.
// `times` gets how long it took, in milliseconds.
export async function timed(id, work, limit, times, now = () => performance.now()) {
  const from = now()
  let timer
  const late = new Promise((resolve) => (timer = setTimeout(resolve, limit)))
  await Promise.race([Promise.resolve().then(work).catch(() => {}), late])
  clearTimeout(timer)
  times[id] = Math.round(now() - from)
}

export async function oneByOne(rooms, times) {
  for (const { id, work, limit } of rooms) await timed(id, work, limit, times)
}
