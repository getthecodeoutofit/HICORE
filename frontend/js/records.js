import { now, rank, finite, recommendations, profile, signals } from './monitor.js'
import {
  esc,
  cap,
  num,
  age,
  date,
  money,
  read,
  save,
  button,
  table,
  metrics,
  link,
  badge,
  options,
  today,
  select,
  panel,
  empty,
} from './ui.js'
const stored = read('hicore-dashboard-v2', {})
const legacy = (stored.jobs || [])
  .filter((j) => j.m?.startsWith('hicore-node-'))
  .map((j) => ({
    ...j,
    classic: true,
    stage: { todo: 'Open', sched: 'Scheduled', done: 'Completed', cx: 'Cancelled' }[j.s] || j.s,
    component: j.f,
    description: j.task,
    notes: j.note,
    findings: j.rep?.found,
    parts: j.rep?.parts,
    completion: j.rep?.did,
  }))
export const records = read('hicore-operations-v1', { jobs: [], events: [], assets: {}, tech: [] })
export const persist = () => save('hicore-operations-v1', records)
export const jobs = () => [...records.jobs, ...legacy]
export const active = (j) => !['Completed', 'Cancelled'].includes(j.stage)
export const overdue = (j) => !!(active(j) && j.due && j.due < today())
export const team = () => [...records.tech, ...HC.MECHS.map((x) => ({ id: x.id, name: x.name + ' (demo)' }))]
export const who = (j) => esc(team().find((t) => t.id === j?.mech)?.name || j?.who || 'Unassigned')
export const id = () => crypto.randomUUID().slice(0, 8).toUpperCase()
export const symptom = (m, f) =>
  f.evidence
    ?.map(
      (k) =>
        signals[k][0] +
        ' ' +
        num(m.row[k], 3) +
        ' ' +
        signals[k][1] +
        ' · limit ' +
        profile.thresholds[k][f.state === 3 ? 1 : 0],
    )
    .join(' / ') || f.text
export function observe(machines) {
  let changed = false
  for (const m of machines) {
    const existing = records.events.filter((e) => e.m === m.id && !e.ended)
    for (const e of existing) {
      if (
        !m.findings.some((f) => f.key === e.key) &&
        (m.online || (e.key === 'connection' && m.link === 'Reporting'))
      ) {
        e.ended = now()
        changed = true
      }
    }
    for (const f of m.findings) {
      if (f.text === 'No data' && !m.at) continue
      const old = existing.find((e) => e.key === f.key)
      const at = f.key === 'connection' ? now() : m.at
      if (!at || (old && old.last >= at)) continue
      if (old && old.state === f.state && old.text === f.text) {
        if (f.key !== 'connection') {
          old.last = at
          old.detail = symptom(m, f)
          changed = true
        }
        continue
      }
      if (old) old.ended = at
      records.events.unshift({
        m: m.id,
        key: f.key,
        state: f.state,
        text: f.text,
        detail: symptom(m, f),
        id: 'AL-' + id(),
        first: at,
        last: at,
      })
      changed = true
    }
  }
  if (changed) return persist()
  return true
}
export const eventState = (e) =>
  e.resolved ? 'Resolved' : e.ended ? 'Cleared' : e.ack ? 'Acknowledged' : 'Active'
export const current = (e) => !e.ended && !e.resolved
export const orderButton = (m, key = 'machine', ref = '', text = 'Create order') =>
  button('order', text, 'plus', '', `data-mid="${esc(m.id)}" data-key="${esc(key)}" data-ref="${esc(ref)}"`)
export function eventList(ms, items, filter, canEdit) {
  const events = items.filter(
    (e) =>
      ({
        All: true,
        Active: current(e) && !e.ack,
        Acknowledged: e.ack && current(e),
        Critical: e.state === 3,
        Resolved: e.resolved || e.ended,
        Connectivity: e.key === 'connection',
        Quality: e.key === 'sensor',
        Maintenance: e.key === 'maintenance',
        Incidents: e.key === 'incident',
      })[filter],
  )
  const lookup = new Map(ms.map((m) => [m.id, m]))
  return panel(
    'Event log',
    `<p class="foot">Grouped from readings seen in this browser. A resolved alert leaves the inspection queue only when its condition clears.</p>` +
      table(
        [
          'Event / machine',
          'Site',
          'Component',
          'Condition / evidence',
          'Severity',
          'First observed',
          'Last observed',
          'Duration',
          'Assigned to',
          'State',
          'Recommended action',
          'Actions',
        ],
        events.map((e) => {
          const m = lookup.get(e.m)
          return [
            link('m-' + e.m + '/alerts', e.m) + `<small>${esc(e.id)}</small>`,
            esc(m.site),
            cap(e.key),
            esc(e.detail) + `<small>${esc(e.notes)}</small>`,
            e.state >= 2 ? badge(e.state === 3 ? 'critical' : 'warning') : esc(e.text),
            date(e.first),
            date(e.last),
            age((e.ended || e.resolved || e.last) - e.first),
            who(e),
            badge(eventState(e)),
            esc(recommendations[e.key] || 'Review log'),
            button('event', 'Review', '', '', `data-id="${e.id}"`) +
              (canEdit ? orderButton(m, e.key, e.id) : ''),
          ]
        }),
        'No events in this view.',
      ),
    select(
      'event-filter',
      [
        'All',
        'Active',
        'Critical',
        'Acknowledged',
        'Resolved',
        'Connectivity',
        'Quality',
        'Maintenance',
        'Incidents',
      ],
      filter,
      'Event status',
    ) + button('export-events', 'CSV', 'export'),
  )
}
export const statuses = [
  'Open',
  'Assigned',
  'Scheduled',
  'In progress',
  'Awaiting parts',
  'Completed',
  'Cancelled',
]
const field = (name, label, val = '', type = 'text', attrs = '') =>
  `<label>${esc(label)}<input type="${type}" name="${name}" value="${esc(val)}" ${attrs}></label>`
const choice = (name, label, opts, val) =>
  `<label>${label}<select name="${name}">${options(opts, val)}</select></label>`
const technician = (val) =>
  choice('mech', 'Assigned technician', [['', 'Unassigned'], ...team().map((t) => [t.id, t.name])], val)
const notes = (name, label, v) =>
  `<label class="full">${label}<textarea name="${name}" maxlength="2000">${esc(v)}</textarea></label>`
export const eventForm = (e, edit) =>
  `<p class="full">${esc(e.m)} · ${esc(e.detail)} · ${date(e.first)}</p>` +
  choice('state', 'Status', ['Active', 'Acknowledged', 'Resolved'], eventState(e)) +
  (edit ? technician(e.mech) : '') +
  notes('notes', 'Notes', e.notes)
export function jobForm(ids, j) {
  return (
    choice('m', 'Machine', ids, j.m) +
    choice(
      'component',
      'Component',
      [...new Set(['machine', 'pump', 'filter', 'oil', 'sensor', 'connection', j.component].filter(Boolean))],
      j.component,
    ) +
    choice(
      'kind',
      'Service type',
      ['Inspection', 'Preventive', 'Condition-based', 'Predictive', 'Corrective'],
      j.kind,
    ) +
    choice('priority', 'Priority', ['Normal', 'High', 'Critical'], j.priority) +
    choice('stage', 'Status', statuses, j.stage) +
    technician(j.mech) +
    field('due', 'Scheduled date', j.due, 'date') +
    field('ref', 'Related event', j.ref, 'text', 'readonly') +
    field('description', 'Required work', j.description, 'text', 'required maxlength="240"') +
    field('parts', 'Parts / materials', j.parts) +
    ['materials', 'labour', 'downtime', 'downCost']
      .map((k, i) =>
        field(
          k,
          ['Parts cost (₹)', 'Labour (₹)', 'Downtime (h)', 'Downtime cost (₹)'][i],
          j[k],
          'number',
          'min="0" step="0.01"',
        ),
      )
      .join('') +
    notes('findings', 'Inspection findings', j.findings) +
    notes('completion', 'Completion notes', j.completion)
  )
}
export function orderTable(js) {
  return table(
    ['Work order', 'Machine', 'Work / parts', 'Priority', 'Service date', 'Technician', 'Status', 'Action'],
    js.map((j) => [
      esc(j.id),
      link('m-' + j.m + '/maintenance', j.m),
      esc(j.description) + `<small>${esc([j.component, j.parts, j.ref].filter(Boolean).join(' · '))}</small>`,
      esc(j.priority || '—'),
      esc(j.due || 'Unscheduled'),
      who(j),
      badge(j.stage) + (overdue(j) ? badge('Overdue') : ''),
      j.classic
        ? '<a href="?classic=1#service">Original record</a>'
        : button('edit', 'Details', '', '', `data-id="${j.id}"`),
    ]),
    'No work orders for this selection.',
  )
}
export function maintenance(js, filter, cal, month) {
  const ordered = js
    .filter((j) => filter === 'All' || (filter === 'Overdue' ? overdue(j) : filter === j.stage))
    .sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
  const controls =
    select('job-filter', ['All', ...statuses, 'Overdue'], filter, 'Order status') +
    button('export-jobs', 'CSV', 'export')
  if (!cal)
    return panel(
      'Work orders',
      orderTable(ordered) +
        '<p class="foot">Local records · Saved on this browser only. Original bookings remain in the classic schedule.</p>',
      controls,
    )
  const [year, n] = month.split('-').map(Number),
    days = new Date(Date.UTC(year, n, 0)).getUTCDate()
  const start = (new Date(Date.UTC(year, n - 1, 1)).getUTCDay() + 6) % 7
  return panel(
    'Service schedule',
    `<div class="scroll"><div class="calendar">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => '<b>' + x + '</b>').join('')}${Array.from(
      { length: days },
      (_, i) => {
        const day = month + '-' + String(i + 1).padStart(2, '0')
        return `<div style="${i ? '' : 'grid-column:' + (start + 1)}"><b>${i + 1}</b>${ordered
          .filter((j) => j.due === day)
          .map((j) =>
            j.classic
              ? link('service', j.m)
              : button('edit', j.m + ' · ' + j.stage, '', '', `data-id="${j.id}"`),
          )
          .join('')}</div>`
      },
    ).join('')}</div></div>`,
    `<input type="month" id="month" aria-label="Month" value="${month}">` + controls,
  )
}
const total = (a) => (a.some(finite) ? a.filter(finite).reduce((s, v) => s + v, 0) : null)
export const exposure = (ms) => total(ms.flatMap((m) => m.exposure))
const spend = (j) => (finite(j.labour) && finite(j.materials) ? j.labour + j.materials : null)
export function finances(ms, js) {
  const done = js.filter((j) => j.stage === 'Completed'),
    cost = (m) => done.filter((j) => j.m === m.id)
  const assumptions = profile.spec?.prices || {}
  const breakdown = Object.entries(assumptions).map(([key, [price, labour, h]]) => {
    const units = key === 'oil' ? profile.profile?.tank_l : 1
    return [
      cap(key),
      money(price) + ' × ' + num(units),
      money(labour),
      num(h) + ' h × ' + money(profile.spec.downtime),
      money(profile.costs?.[key]),
      ms
        .map((m) => money(m.p.components[key]?.cost))
        .filter((x) => x !== '—')
        .filter((x, i, a) => a.indexOf(x) === i)
        .join(' / ') || '—',
    ]
  })
  return (
    metrics([
      ['Failure exposure', money(exposure(ms)), 'Flagged components · estimate', 'finance'],
      ['Recorded repairs', money(total(done.map(spend))), 'Parts + labour · complete entries', 'service'],
      ['Recorded downtime', num(total(done.map((j) => j.downtime))) + ' h', 'Completed records', 'history'],
      ['Downtime costs', money(total(done.map((j) => j.downCost))), 'Entered separately', 'finance'],
    ]) +
    panel(
      'Business impact',
      table(
        ['Machine', 'Site', 'Exposure¹', 'Completed jobs', 'Repairs', 'Downtime (h)', 'Downtime cost'],
        ms.map((m) => [
          link('m-' + m.id + '/financial', m.id),
          esc(m.site),
          money(exposure([m])),
          cost(m).length,
          money(total(cost(m).map(spend))),
          num(total(cost(m).map((j) => j.downtime))),
          money(total(cost(m).map((j) => j.downCost))),
        ]),
      ) +
        '<p class="foot">¹ Sum of available failure costs for flagged components, including last known issues. Simulator estimates are scenarios. Missing prices and incomplete entries are excluded. No verified savings feed.</p>',
      button('print', 'Print'),
    ) +
    panel(
      'Failure cost assumptions',
      table(
        ['Component', 'Part × quantity', 'Labour', 'Downtime', 'Profile estimate', 'Snapshot cost'],
        breakdown,
      ) +
        '<p class="foot">Snapshot costs take precedence, then the configured profile. Oil quantity uses tank litres. Classic price scenarios use separate daily rates.</p>',
      '<a href="?classic=1#costs">Classic price scenarios</a>',
    ) +
    panel(
      'Monthly expenditure',
      table(
        ['Month', 'Site', 'Type', 'Jobs', 'Repairs', 'Downtime cost'],
        Object.entries(
          Object.groupBy(done, (j) =>
            [j.done?.slice(0, 7) || 'Undated', ms.find((m) => m.id === j.m)?.site, j.kind || 'Existing'].join(
              ' / ',
            ),
          ),
        ).map(([key, rows]) => [
          ...key.split(' / ').map(esc),
          rows.length,
          money(total(rows.map(spend))),
          money(total(rows.map((j) => j.downCost))),
        ]),
        'No completed work orders with cost history.',
      ),
    )
  )
}
