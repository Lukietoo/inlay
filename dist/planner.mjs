import { fitBudget, parseBudget, planRoom } from './optimizer.mjs'

const el = (id) => document.getElementById(id)
const money = (cents) =>
  '$' +
  (cents / 100).toLocaleString('en-US', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })

// The live preview never mutates the room. Only the apply handler commits it.
export function createPlanner({ prepare, preview, finish }) {
  const panel = el('planner'),
    field = el('limit'),
    range = el('slider'),
    submit = el('apply-plan')
  const remembered = new WeakMap()
  let session
  function update() {
    const s = session
    if (!s) return
    const cents = parseBudget(field.value)
    const valid = cents !== null
    field.setAttribute('aria-invalid', String(!valid))
    if (valid) {
      s.max = Math.max(s.max, Math.ceil(cents / 100))
      range.max = s.max
      range.value = Math.round(cents / 100)
      range.style.setProperty('--fill', (100 * range.value) / range.max + '%')
      range.setAttribute('aria-valuetext', money(cents))
    }
    const plan = s.frontier && fitBudget(s.frontier, cents)
    const cheapest = s.frontier?.plans[0]
    const shown = valid && (plan || cheapest)
    s.plan = plan
    s.cents = cents
    const offers = []
    if (shown) s.frontier.indices.forEach((i, k) => (offers[i] = shown.picks[k]))
    preview(offers)
    el('plan-heading').textContent = shown && !plan ? 'Minimum' : 'Room total'
    el('plan-total').textContent = shown ? money(shown.total) : '—'
    submit.disabled = !plan || s.busy
    panel.dataset.error = String(!valid || !!s.error || (!!s.frontier && !plan))
    el('plan-summary').textContent = shown
      ? shown.picks.map((p) => p.name + ' ' + money(p.price)).join(', ')
      : ''
    let msg,
      detail = 'USD before tax and shipping'
    if (!valid) msg = 'Enter a budget from $0 to $999,999.99.'
    else if (s.error) msg = s.error
    else if (!s.frontier) msg = 'Matching the furniture…'
    else if (s.frontier.missing.length) {
      const missing = s.frontier.missing.map((k) => s.frontier.indices[k])
      const gone = missing.filter((i) => s.frontier.locked.includes(i))
      const list = (indices) => indices.map((i) => s.items[i][0]).join(', ')
      msg = gone.length
        ? 'Locked but unavailable: ' + list(gone) + '.'
        : 'Missing matches for ' + list(missing) + '.'
      detail = gone.length
        ? 'Unlock it or choose another price, then try again.'
        : 'Check the affected tags and try again.'
    } else if (!shown) msg = 'Include at least one item first.'
    else {
      const n = shown.picks.length
      const availability = shown.picks.every((p) => p.live)
        ? 'Store prices'
        : 'Includes saved prices · ' + s.date
      msg = plan
        ? n + (n === 1 ? ' piece' : ' pieces') + ' · ' + money(cents - plan.total) + ' left'
        : money(cheapest.total - cents) + ' over budget'
      const { locked, lockedTotal } = s.frontier
      if (!plan && lockedTotal > cents)
        msg = (locked.length === 1 ? 'Locked piece is ' : 'Locked pieces are ') + money(lockedTotal - cents) + ' over budget'
      detail = (s.busy ? 'Checking stores…' : availability) + ' · Before tax and shipping'
      if (locked.length)
        detail =
          (locked.length === 1 ? s.items[locked[0]][0] : locked.length + ' pieces') +
          ' locked at ' +
          money(lockedTotal) +
          ' · ' +
          detail
      const far = shown.picks.filter((p) => p.far).length
      if (far) detail += ' · ' + far + (far === 1 ? ' looser match' : ' looser matches')
      if (s.colorOnly) detail += ' · Includes color-only matches'
    }
    el('plan-status').textContent = msg
    el('plan-note').textContent = detail
  }
  async function open(room, mask) {
    const s = (session = { room, items: room.items, mask, busy: true, max: 5000 })
    field.value = money(remembered.get(room) ?? 150000).slice(1)
    panel.showModal()
    range.focus({ preventScroll: true })
    update()
    if (!room.items.some((_, i) => !(mask & (1 << i)))) {
      s.error = room.items.length ? 'Include at least one item first.' : 'Add a tag to your photo first.'
      update()
      return
    }
    try {
      const book = await prepare(room, mask)
      if (s !== session) return
      s.date = new Date(book.date + 'T12:00:00Z').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
      const rebuild = () => {
        s.frontier = planRoom(book, s.items, mask)
        s.colorOnly = s.frontier.indices.some((i) => !s.items[i].feature?.vector)
        s.max = Math.max(s.max, Math.ceil((s.frontier.plans.at(-1)?.total || 0) / 50000) * 500)
        update()
      }
      rebuild()
      await book.refresh(s.frontier.indices.map((i) => s.items[i].kind))
      if (s !== session) return
      s.busy = false
      rebuild()
    } catch {
      if (s !== session) return
      s.error = 'Could not load matches. Close and retry.'
      s.frontier = null
      update()
    }
  }
  function close(apply = false) {
    const s = session
    if (!s || (apply && (!s.plan || s.busy))) return
    session = null
    panel.close()
    if (apply) remembered.set(s.room, s.cents)
    finish(apply ? s : null)
  }
  range.oninput = () => {
    field.value = Number(range.value).toLocaleString('en-US')
    update()
  }
  field.onfocus = () => {
    field.value = field.value.replaceAll(',', '')
    field.select()
  }
  field.oninput = update
  field.onblur = () => {
    const cents = parseBudget(field.value)
    if (cents !== null) field.value = money(cents).slice(1)
  }
  field.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      range.focus()
    }
  }
  panel.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  panel.onclick = (e) => {
    if (e.target !== panel) return
    const b = panel.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close()
  }
  panel.querySelector('.x').onclick = () => close()
  submit.onclick = () => close(true)
  return {
    open,
    close,
    get active() {
      return !!session
    },
  }
}
