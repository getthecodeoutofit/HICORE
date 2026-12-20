import {
  config,
  cache,
  now,
  finite,
  model,
  profile,
  signals,
  rank,
  recommendations,
  selectMachine,
  refresh,
  start,
  quality,
  threshold,
  forecast,
} from './monitor.js'
import {
  $,
  esc,
  cap,
  num,
  age,
  date,
  money,
  percent,
  read,
  save,
  button,
  table,
  metrics,
  link,
  badge,
  icon,
  options,
  today,
  select,
  panel,
  empty,
  patch,
  csv,
  zone,
  localISO,
} from './ui.js'
import {
  analytics,
  chart,
  outlook,
  sensorTable,
  historyView,
  archive,
  fetchPage,
  cancelPage,
} from './analytics.js'
import {
  records,
  persist,
  jobs,
  active,
  overdue,
  team,
  who,
  id,
  symptom,
  observe,
  current,
  eventList,
  orderButton,
  eventForm,
  jobForm,
  orderTable,
  maintenance,
  exposure,
  finances,
} from './records.js'

const roles = { owner: 'Fleet owner', operator: 'Operator', tech: 'Technician', admin: 'Developer' }
const logo = `<div class="brand"><i></i><b>HICORE</b></div>`
const classic = (h, label) => `<a href="./?classic=1#${esc(h)}">${esc(label)} ${icon('arrow')}</a>`
const accounts = HC.auth.users()
const u = HC.auth.user()
const initial = read('ops-view', {})
const baseRole = { customer: 'owner', admin: 'admin', mechanic: 'tech' }[u?.role]
const role =
  baseRole === 'owner' && initial.user === u?.email && initial.role === 'operator' ? 'operator' : baseRole
const tech = role === 'tech',
  operator = role === 'operator',
  admin = role === 'admin'
const canManage = !operator
const prefs = read('hc-ops-prefs', {})
const scope = 'hc-scope-' + (u?.email || '')
const filter = {
  site: '',
  machine: '',
  query: '',
  state: [],
  link: [],
  type: [],
  work: [],
  sort: 'Priority',
  desc: false,
  view: 'Table',
  ...read(scope, {}),
}
let page = 0,
  jobStatus = 'All',
  eventStatus = 'All',
  month = today().slice(0, 7),
  route = '',
  tab = '',
  machine,
  all = [],
  ms = [],
  js = [],
  events = [],
  shown = [],
  formHandler,
  dirty = false,
  noticeTimer
const routes = {
  today: 'Overview',
  fleet: 'Fleet management',
  live: 'Live monitoring',
  alerts: 'Alerts & events',
  machine: 'Machine health',
  predictions: 'Predictive maintenance',
  history: 'History & analytics',
  service: 'Maintenance',
  jobs: 'Work orders',
  calendar: 'Service schedule',
  finance: 'Financial overview',
  registry: 'Machine registry',
  settings: 'Settings',
  diagnostics: 'Diagnostics',
}
const nav = [
  ['Operations', ['today', ...(operator ? [] : ['fleet']), 'live', 'alerts']],
  ['Asset intelligence', ['machine', 'predictions', 'history']],
  ['Maintenance', operator ? ['service'] : ['service', 'jobs', 'calendar']],
  ...(!operator && !tech ? [['Business', ['finance']]] : []),
  ['Administration', [...(!operator && !tech ? ['registry'] : []), 'settings']],
  ...(admin ? [['Developer', ['diagnostics']]] : []),
]
const sections = nav.flatMap((n) => n[1])
const tabNames = {
  overview: 'Overview',
  live: 'Live telemetry',
  components: 'Components',
  predictions: 'Predictions',
  sensors: 'Sensors',
  trends: 'Trends',
  alerts: 'Events',
  maintenance: 'Maintenance',
  ...(!tech && !operator ? { financial: 'Financial impact' } : {}),
  technical: 'Technical details',
}
const roleChoices = accounts.map((a) => [a.email, a.title + ' · ' + a.name])
const say = (msg) => {
  clearTimeout(noticeTimer)
  $('toast').textContent = msg
  $('toast').hidden = false
  noticeTimer = setTimeout(() => ($('toast').hidden = true), 4000)
}
const applyTheme = () => {
  const key = localStorage.getItem('hicore-theme') || 'light'
  document.documentElement.dataset.theme =
    key === 'auto' ? (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light') : key
}
applyTheme()
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applyTheme)
function signIn(email, mode) {
  const person = HC.auth.signIn(email, HC.auth.DEMO_PASSWORD)
  if (person) {
    save('ops-view', { user: person.email, role: mode })
    const dest = !u && location.hash && location.hash !== '#login' ? location.hash : '#today'
    history.replaceState(null, '', dest)
    location.reload()
  }
}
function login() {
  document.title = 'HICORE · Workspace access'
  document.body.innerHTML = `<main class="welcome"><section>
    ${logo}<div><div class="eyebrow">Fleet operations</div><h1>Hydraulic condition monitoring</h1><p>Review equipment condition, forecast risk and service schedules across your fleet.</p></div>
    <div class="diagram" aria-hidden="true">${icon('fleet')}</div><small>HICORE &nbsp; / &nbsp; Equipment intelligence</small></section>
    <div><div class="eyebrow">Demonstration access</div><h2>Open your workspace</h2><p>Choose a view. Demo roles control what appears in this browser.</p>
    ${Object.entries(roles)
      .map(
        ([key, label], i) =>
          `<button class="role" data-view="${key}">${icon(['overview', 'fleet', 'service', 'diagnostics'][i])}<span><b>${label}</b><small>${['Fleet condition, service and expenditure', 'Machine readings and incident reports', 'Assigned jobs and component diagnostics', 'Cloud, telemetry and model diagnostics'][i]}</small></span>${icon('arrow')}</button>`,
      )
      .join('')}
    <details><summary>Choose a specific demo account</summary><form id="lf"><label>Account${select('le', roleChoices, accounts[0].email, 'Account')}</label><label>Demo password<input id="lp" type="password" required autocomplete="current-password"></label><small>Session password · <b id="lpw">${esc(HC.auth.DEMO_PASSWORD)}</b></small><button class="primary">Sign in</button><p id="lerr" role="alert"></p></form></details>
    <footer>${classic('login', 'Classic dashboard')}<a href="legacy.html">Legacy portal</a></footer></div></main>`
  document.querySelectorAll('[data-view]').forEach(
    (b) =>
      (b.onclick = () => {
        const v = b.dataset.view
        signIn(
          accounts.find(
            (a) =>
              a.role === { owner: 'customer', operator: 'customer', tech: 'mechanic', admin: 'admin' }[v],
          ).email,
          v,
        )
      }),
  )
  $('lf').onsubmit = (e) => {
    e.preventDefault()
    if ($('lp').value === HC.auth.DEMO_PASSWORD) signIn($('le').value)
    else $('lerr').textContent = 'Check the demo password.'
  }
}
const orders = (m) => js.filter((j) => j.m === m.id)
const pending = (m) => orders(m).filter(active)
const score = (m) =>
  Math.max(
    m.severity === 3 ? 5 : 0,
    pending(m).some(overdue) ? 4 : 0,
    m.fault || m.severity === 2 ? 3 : 0,
    m.link !== 'Reporting' ? 2 : 0,
    pending(m).length ? 1 : 0,
  )
const orderLink = (j) =>
  j.classic ? classic('service', j.id) : button('edit', j.id, '', 'minor', `data-id="${esc(j.id)}"`)
function context() {
  all = [...cache.roster]
    .filter(
      (k) =>
        admin ||
        u.customer === 'SEM' ||
        (tech && jobs().some((j) => j.m === k && j.mech === u.mechanic && j.stage !== 'Cancelled')),
    )
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((k) => {
      const m = model(k),
        meta = records.assets[k] || {}
      return { ...m, ...meta, type: meta.type || m.meta.type || 'Unspecified' }
    })
  ms = all.filter((m) => !filter.site || m.site === filter.site)
  machine = ms.find((m) => m.id === filter.machine) || ms[0]
  if (machine && operator) ms = [machine]
  const ids = new Set(ms.map((m) => m.id))
  js = jobs().filter((j) => ids.has(j.m) && (!tech || u.mechanic === j.mech))
  events = records.events.filter((e) => ids.has(e.m))
}
function navigate() {
  if (location.hash === '#content') return $('content').focus()
  const [hash, sub] = location.hash.slice(1).split('/')
  const mid = hash.startsWith('m-') ? hash.slice(2) : null
  route = mid ? 'machine' : sections.includes(hash) ? hash : 'today'
  tab =
    mid && Object.hasOwn(tabNames, sub)
      ? sub
      : { live: 'live', predictions: 'predictions' }[route] || 'overview'
  if (mid) {
    filter.machine = mid
    if (!all.some((x) => x.id === mid && x.site === filter.site)) filter.site = ''
  }
  context()
  if (mid && machine?.id !== mid) machine = null
  if (machine) filter.machine = machine.id
  save(scope, filter)
  document.body.classList.remove('open')
  $('content').replaceChildren()
  cancelPage()
  selectMachine(['machine', 'live', 'predictions', 'diagnostics'].includes(route) ? machine?.id : null)
  if (route === 'history' && machine && (archive.id !== machine.id || !archive.rows.length))
    fetchPage(machine.id, render)
  render()
  window.scrollTo(0, 0)
  $('content').focus({ preventScroll: true })
}
function shell() {
  document.body.className = prefs.compact ? 'compact' : ''
  document.body.innerHTML = `<a href="#content" class="skip">Skip to workspace</a>
  <aside id="sidebar"><div class="brandrow">${logo}${button('menu', '', 'close', 'mobile', 'aria-label="Close navigation"')}</div>
  <nav>${nav.map(([name, list]) => `<h2>${name}</h2>${list.map((r) => `<a href="#${r}" title="${routes[r]}" aria-label="${routes[r]}" id="nav-${r}">${icon(r === 'today' ? 'overview' : r === 'machine' || r === 'registry' ? 'fleet' : r)}<span>${routes[r]}</span>${r === 'alerts' ? '<em id="count"></em>' : ''}</a>`).join('')}`).join('')}</nav>
  <div class="sidefoot">${icon('person')}<span><b>${esc(u.name)}</b><small>${roles[role]} · Demo</small></span>${button('logout', '', 'arrow', '', 'title="Sign out" aria-label="Sign out"')}</div></aside>
  <button id="veil" data-action="menu" aria-label="Close navigation"></button>
  <div class="workspace"><header class="top">${button('menu', '', 'menu', 'plain', 'aria-label="Toggle navigation" aria-controls="sidebar"')}<b class="org">${esc(u.customer && u.customer !== 'SEM' ? HC.CUST[u.customer]?.name : 'HICORE lab')}</b><div id="scope"></div>
  <div class="search">${icon('search')}<input id="find" type="search" autocomplete="off" placeholder="Search machines or sites" aria-label="Search machines or sites"><div id="results" hidden></div></div>
  <div id="network" aria-live="off"></div>${button('refresh', '', 'sync', 'plain', 'aria-label="Refresh fleet" title="Refresh"')}<a class="bell" href="#alerts" aria-label="Notification centre">${icon('alerts')}<i></i></a>
  <details class="profile"><summary aria-label="Account and role">${esc(u.name.slice(0, 2).toUpperCase())}</summary><div><b>${esc(u.name)} · Demo</b><label>Switch demo view${select('role', Object.entries(roles), role, 'Role')}</label><a href="#settings">Accounts & preferences</a>${button('logout', 'Sign out')}</div></details></header>
  <main id="content" tabindex="-1"></main></div><dialog id="modal"></dialog><div id="toast" role="status" hidden></div>`
}
const machineLink = (m) => link('m-' + m.id, m.name || m.id) + (m.name ? `<small>${esc(m.id)}</small>` : '')
const linkState = (m) => badge(m.link) + `<small>${date(m.at)}</small>`
const status = (m) => badge(m.status) + (m.at && !m.online ? '<small>Last known</small>' : '')
const source = (m) => `<span class="source">${esc(m.source)}</span>`
const windowFor = (m, k) =>
  m.p.current && finite(m.p.components[k]?.rul) ? num(m.p.components[k].rul, 1) + ' h RUL' : '—'
const issuesFor = (m) => m.findings.filter((f) => f.state >= 2)
function queue(list) {
  const rows = list
    .slice()
    .sort((a, b) => score(b) - score(a))
    .flatMap((m) => {
      const work = pending(m)
      const findings = m.findings.slice().sort((a, b) => b.state - a.state)
      if (!findings.length && work.length)
        findings.push({ key: 'machine', text: work[0].description, state: 0 })
      return findings.map((f) => {
        const j = work.find((o) => o.component === f.key) || work[0],
          event = events.find((e) => current(e) && e.m === m.id && e.key === f.key)
        const priority = f.state === 3 ? 'P1' : f.state === 2 || overdue(j || {}) ? 'P2' : 'P3'
        return [
          `<b class="priority ${priority}">${priority}</b>`,
          machineLink(m) + `<small>${esc(m.site)}</small>`,
          cap(f.key),
          esc(f.text) +
            (m.at && !m.online && f.key !== 'connection'
              ? '<small>Last known · ' + date(m.at) + '</small>'
              : ''),
          f.state >= 2 ? badge(f.state === 3 ? 'critical' : 'warning') : badge(m.link),
          esc(recommendations[f.key] || recommendations.machine),
          esc(j?.due || windowFor(m, f.key)),
          who(j),
          j ? badge(overdue(j) ? 'Overdue' : j.stage) : event?.ack ? 'Acknowledged' : 'Open',
          j
            ? orderLink(j)
            : canManage
              ? orderButton(m, f.key, event?.id, 'Schedule')
              : link('m-' + m.id, 'Review'),
        ]
      })
    })
  return panel(
    'Priority actions',
    table(
      [
        'Priority',
        'Machine / site',
        'Component',
        'Detected condition',
        'Severity',
        'Recommended action',
        'Service / RUL',
        'Technician',
        'Status',
        'Action',
      ],
      rows.slice(0, route === 'today' ? 8 : rows.length),
      'No outstanding actions for this selection.',
    ),
    route === 'today' ? link('service', 'All actions →') : button('export-events', 'Event CSV', 'export'),
    'priority-table',
  )
}
const bar = (label, n, total, cls) =>
  `<div class="bar"><span>${esc(label)}</span><div><i class="${cls}" style="width:${total ? (n / total) * 100 : 0}%"></i></div><b>${n}</b></div>`
function observedTrend() {
  const samples = new Map()
  for (const m of ms)
    for (const r of m.history) {
      if (!rank(r.status)) continue
      const hour = localISO(r.ts_epoch_ms).slice(0, 13)
      if (!samples.has(hour)) samples.set(hour, new Map())
      const bucket = samples.get(hour)
      bucket.set(m.id, Math.max(rank(r.status), bucket.get(m.id) || 0))
    }
  const times = [...samples.keys()].sort().slice(-12)
  if (!times.length) return ''
  return panel(
    'Recorded condition by hour',
    table(
      ['Hour · ' + zone, 'Machines sampled', 'Healthy', 'Warning', 'Critical'],
      times.reverse().map((t) => {
        const counts = [...samples.get(t).values()]
        return [
          t.replace('T', ' ') + ':00',
          counts.length,
          ...[1, 2, 3].map((rank) => counts.filter((v) => v === rank).length),
        ]
      }),
    ) +
      '<p class="foot">Highest reported severity per machine in each observed hour. Only loaded observations are counted. Missing hours are omitted.</p>',
    link('history', 'Browse history'),
  )
}
function overview() {
  const n = ms.length,
    online = ms.filter((m) => m.online),
    critical = ms.filter((m) => m.severity === 3).length
  const attention = ms.filter((m) => issuesFor(m).length).length
  const open = js.filter(active),
    late = open.filter(overdue)
  const flags = events.filter(current)
  const sites = [...new Set(ms.map((m) => m.site))]
  return (
    metrics([
      [
        'Machines',
        n,
        sites.length + (sites.length === 1 ? ' site' : ' sites') + ' in scope',
        'fleet',
        '',
        operator ? 'machine' : 'fleet',
      ],
      [
        'Reporting',
        online.length + ' / ' + n,
        (n ? percent(online.length / n) : '—') + ' coverage',
        'live',
        'good',
        'live',
      ],
      [
        'Offline',
        ms.filter((m) => m.link === 'Offline').length,
        ms.filter((m) => !m.at).length + ' without readings',
        'offline',
        '',
        'alerts',
      ],
      [
        'Needs attention',
        attention,
        critical + ' critical · last known',
        'warning',
        attention ? 'warn' : '',
        'service',
      ],
      [
        'Open alerts',
        flags.length,
        flags.filter((e) => !e.ack).length + ' unacknowledged',
        'alerts',
        critical ? 'bad' : '',
        'alerts',
      ],
      ['Work orders', open.length, late.length + ' overdue', 'jobs', late.length ? 'bad' : '', 'service'],
    ]) +
    `<div class="three">${panel('Fleet condition', `<div class="inset">${['healthy', 'warning', 'critical', 'unknown'].map((s, i) => bar(cap(s), ms.filter((m) => m.status === s).length, n, ['green', 'orange', 'danger', 'grey'][i])).join('')}</div>`, '<small>Last known</small>')}
  ${panel(
    'Component condition',
    table(
      ['System', 'Healthy', 'Warning', 'Critical', 'Unknown'],
      ['pump', 'filter', 'oil'].map((k) => [
        cap(k),
        ...['healthy', 'warning', 'critical', 'unknown'].map(
          (s) => ms.filter((m) => m.conditions[k] === s).length,
        ),
      ]),
    ),
    '<small>Last known</small>',
  )}
  ${operator || tech ? panel('Shift activity', empty(open.length + ' pending orders · ' + flags.length + ' open alerts'), link('service', 'Review')) : panel('Estimated exposure', `<div class="inset impact"><strong>${money(exposure(ms))}</strong><p>${finite(exposure(ms)) ? 'Available failure cost estimates' : 'No priced component warnings'} · includes simulations</p>${link('finance', 'View cost breakdown →')}</div>`, icon('finance'))}</div>` +
    queue(ms) +
    `<div class="two">${panel('Upcoming service', orderTable(open.sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z')).slice(0, 4)), link('service', 'Plan service'))}
  ${panel(
    'Recent activity',
    table(
      ['Time', 'Machine', 'Activity'],
      [
        ...events.map((e) => [e.last, e.m, e.text]),
        ...ms
          .filter((m) => m.p.time)
          .map((m) => [m.p.time, m.id, m.p.trained ? 'Forecast updated' : 'Baseline updated']),
      ]
        .sort((a, b) => b[0] - a[0])
        .slice(0, 6)
        .map(([t, k, v]) => [date(t), link('m-' + k, k), esc(v)]),
      'No events observed yet.',
    ),
    link('alerts', 'Event log'),
  )}</div>` +
    panel(
      'Site comparison',
      table(
        ['Site', 'Machines', 'Reporting', 'Warnings', 'Critical', 'Work orders'],
        sites.map((s) => {
          const list = ms.filter((m) => m.site === s)
          return [
            esc(s),
            list.length,
            list.filter((m) => m.online).length,
            list.filter((m) => m.severity === 2).length,
            list.filter((m) => m.severity === 3).length,
            list.flatMap(pending).length,
          ]
        }),
      ),
      classic('home', 'Classic globe'),
    ) +
    observedTrend()
  )
}

const fields = {
  Machine: (m) => m.id,
  Name: (m) => m.name,
  Site: (m) => m.site,
  Type: (m) => m.type,
  Manufacturer: (m) => m.make,
  Model: (m) => m.model,
  Source: (m) => m.source,
  Connectivity: (m) => m.link,
  'Last reported': (m) => date(m.at),
  Condition: (m) => m.status,
  Pump: (m) => m.conditions.pump,
  Filter: (m) => m.conditions.filter,
  Oil: (m) => m.conditions.oil,
  Alerts: (m) => events.filter((e) => e.m === m.id && current(e)).length,
  'Shortest RUL (h)': (m) =>
    m.p.current
      ? Object.values(m.p.components)
          .map((c) => c.rul)
          .filter(finite)
          .sort((a, b) => a - b)[0]
      : null,
  Service: (m) => pending(m)[0]?.due,
  Technician: (m) => team().find((t) => t.id === pending(m)[0]?.mech)?.name,
  Exposure: (m) => exposure([m]),
}
const cols = () =>
  Object.keys(fields).filter(
    (k) =>
      k === 'Machine' ||
      (
        prefs.columns || ['Site', 'Source', 'Connectivity', 'Last reported', 'Condition', 'Alerts', 'Service']
      ).includes(k),
  )
const work = (m) => (pending(m).some(overdue) ? 'Overdue' : pending(m).length ? 'Pending' : 'None')
function fleet(registry = false) {
  const filters = { state: (m) => m.status, link: (m) => m.link, type: (m) => m.type, work }
  shown = ms.filter(
    (m) =>
      Object.values(fields)
        .slice(0, 6)
        .some((fn) =>
          String(fn(m) || '')
            .toLowerCase()
            .includes(filter.query.toLowerCase()),
        ) && Object.entries(filters).every(([k, fn]) => !filter[k].length || filter[k].includes(fn(m))),
  )
  const by = Object.hasOwn(fields, filter.sort) ? fields[filter.sort] : null
  shown.sort(
    (a, b) =>
      (filter.desc ? -1 : 1) *
      (by
        ? filter.sort === 'Last reported'
          ? (a.at || 0) - (b.at || 0)
          : String(by(a) ?? '').localeCompare(String(by(b) ?? ''), undefined, { numeric: true })
        : score(b) - score(a)),
  )
  const selectList = (k, label, opts, checked) =>
    `<details class="chooser"><summary>${label} ${checked.length ? '(' + checked.length + ')' : ''}</summary><div>${opts.map((v) => `<label><input type="checkbox" data-filter="${k}" value="${esc(v)}" ${checked.includes(v) ? 'checked' : ''}>${esc(v)}</label>`).join('')}</div></details>`
  const toolbar = `<div class="toolbar"><input id="query" type="search" placeholder="Filter machines" aria-label="Filter machines" value="${esc(filter.query)}">
    ${Object.entries(filters)
      .map(([k, fn], i) =>
        selectList(
          k,
          ['Condition', 'Connectivity', 'Type', 'Service'][i],
          [...new Set(all.map(fn))],
          filter[k],
        ),
      )
      .join('')}
    ${selectList('columns', 'Columns', Object.keys(fields).slice(1), cols().slice(1))}
    ${select('sort', ['Priority', ...Object.keys(fields)], filter.sort, 'Sort by') + button('sort', filter.desc ? 'Descending' : 'Ascending') + button('reset', 'Reset')}</div>`
  page = Math.min(page, Math.max(0, Math.ceil(shown.length / 25) - 1))
  const batch = shown.slice(page * 25, page * 25 + 25)
  const act = (m) =>
    registry ? button('register', 'Edit details', '', '', `data-mid="${m.id}"`) : link('m-' + m.id, 'Open →')
  const cell = (m, k) =>
    k === 'Machine'
      ? machineLink(m)
      : k === 'Exposure'
        ? money(exposure([m]))
        : k === 'Condition'
          ? status(m)
          : ['Connectivity', 'Pump', 'Filter', 'Oil'].includes(k)
            ? badge(fields[k](m))
            : esc(fields[k](m) ?? '—')
  return panel(
    (registry ? 'Machine registry' : 'Fleet') + ' · ' + shown.length,
    toolbar +
      (filter.view === 'Grid' && batch.length
        ? `<div class="cards">${batch.map((m) => panel(machineLink(m), `<div class="inset">${linkState(m)}<p>${esc(m.site)} · ${esc(m.source)}</p>${act(m)}</div>`, status(m))).join('')}</div>`
        : table(
            [...cols().map(esc), 'Action'],
            batch.map((m) => [...cols().map((k) => cell(m, k)), act(m)]),
          )) +
      `<div class="toolbar">${button('prev', 'Previous', '', '', page ? '' : 'disabled')}Page ${page + 1} of ${Math.max(1, Math.ceil(shown.length / 25))}${button('next', 'Next', '', '', (page + 1) * 25 >= shown.length ? 'disabled' : '')}</div>`,
    select('view', ['Table', 'Grid'], filter.view, 'Layout') +
      button('export-fleet', 'Export', 'export') +
      classic('home', 'Demo map'),
  )
}
function asset(m) {
  const rows = m.history,
    parts = Object.keys(m.conditions)
  const header = `<section class="panel asset"><div class="toolbar">${link('m-' + m.id, m.id)}${status(m)}${badge(m.link)}${source(m)}<span>${esc(m.site)} · ${esc(m.model || m.type)} · ${date(m.at)}</span>
    <span>${events.filter((e) => current(e) && e.m === m.id).length} open · ${pending(m).length} open orders</span></div>
    <div class="tabs">${Object.entries(tabNames)
      .map(([k, v]) => link('m-' + m.id + '/' + k, v, k === tab ? 'active' : ''))
      .join('')}</div></section>`
  const intro = `<div id="rig-alert" role="status" class="notice">${icon(m.fault || issuesFor(m).length ? 'warning' : 'live')}<span>${m.at ? (m.online ? 'Latest readings' : 'Last recorded readings') : 'No readings yet'} · ${esc(m.source)} · Excavator-equivalent readings. ${m.row?.source === 'sim' ? 'Simulated pressure.' : 'Pressure inputs use potentiometers. Gateway data can include test values.'}${m.conflict ? ' Profile mismatch. Verify calibration.' : ''}</span></div>`
  const values = `<div class="readings">${Object.entries(signals)
    .slice(0, 7)
    .map(
      ([k, [label, unit]]) =>
        `<div><small>${label}</small><strong>${num(m.row?.[k], k === 'vibration_rms_mms' ? 2 : 1)} <small>${unit}</small></strong><small>${esc(quality(m.row, k))}${threshold(m.row, k) > 1 ? ' · ' + (threshold(m.row, k) === 3 ? 'Critical' : 'Warning') : ''}</small></div>`,
    )
    .join('')}</div>`
  const partTable = () =>
    panel(
      'Component evidence',
      table(
        [
          'System',
          'Last condition',
          'Detected condition',
          'Recommended action',
          'Service estimate',
          'Maintenance',
        ],
        parts.map((k) => {
          const issue = m.findings.find((f) => f.key === k)
          return [
            cap(k),
            badge(m.conditions[k]),
            issue ? esc(symptom(m, issue)) : '—',
            issue ? esc(recommendations[k] || 'Request inspection') : 'Review readings',
            windowFor(m, k),
            link(
              'm-' + m.id + '/maintenance',
              orders(m).filter((j) => j.component === k).length + ' records',
            ),
          ]
        }),
      ),
    )
  const sensor = () => panel('Sensor readings', sensorTable(m), button('export-readings', 'CSV', 'export'))
  const panels = {
    overview: () => values + partTable() + analytics(rows, m.p, false) + outlook(m),
    live: () => values + analytics(rows, m.p) + sensor(),
    components: () =>
      partTable() +
      parts
        .map((k) =>
          panel(
            cap(k),
            sensorTable(m, k),
            button('component-chart', 'Trend', 'live', '', `data-key="${esc(k)}"`),
          ),
        )
        .join('') +
      outlook(m),
    predictions: () => outlook(m) + analytics(rows, m.p) + partTable(),
    sensors: () => sensor() + analytics(rows, null),
    trends: () =>
      analytics(rows, null) +
      panel(
        'Reading history',
        table(
          [
            'Time · ' + zone,
            'Source',
            ...Object.values(signals)
              .slice(0, 7)
              .map(([n, v]) => n + ' · ' + v),
          ],
          rows
            .slice()
            .reverse()
            .map((r) => [
              date(r.ts_epoch_ms),
              esc(r.source),
              ...Object.keys(signals)
                .slice(0, 7)
                .map((k) => num(r[k], 3)),
            ]),
        ),
        link('history', 'Full archive →'),
      ),
    alerts: () =>
      eventList(
        [m],
        events.filter((e) => e.m === m.id),
        eventStatus,
        canManage,
      ),
    maintenance: () =>
      queue([m]) +
      panel(
        'Service history',
        orderTable(orders(m)),
        canManage ? orderButton(m) : button('incident', 'Report incident'),
      ),
    financial: () => finances([m], orders(m)),
    technical: () =>
      panel(
        'Unit details',
        table(
          ['Machine', 'Last received', 'Source', 'Firmware', 'Operating mode', 'Quality'],
          [
            [
              m.id,
              date(m.at),
              esc(m.source),
              esc(m.row?.fw_version || '—'),
              m.row?.pump_on == null ? '—' : m.row.pump_on ? 'Pump on' : 'Pump off',
              m.fault ? 'Check signals' : m.row ? 'See channel status' : 'Unknown',
            ],
          ],
        ),
        admin ? link('diagnostics', 'Diagnostics') : '',
      ) +
      sensor() +
      (admin ? payload(m) : ''),
  }
  return header + intro + panels[tab]()
}
const payload = (m) =>
  panel(
    'Technical records',
    ['Telemetry', 'Model', 'Calibration']
      .map(
        (label, i) =>
          `<details><summary>${label}</summary><pre>${esc(JSON.stringify([m.row, m.prediction, profile][i] ?? null, null, 2))}</pre></details>`,
      )
      .join(''),
  )
function settings() {
  return (
    `<div class="two">${panel(
      'Workspace preferences',
      `<div class="form">
    <label>Appearance${select('theme', ['light', 'dark', 'auto'], localStorage.getItem('hicore-theme') || 'light', 'Appearance')}</label>
    <label>Time zone${select('zone', ['Asia/Kolkata', 'UTC'], zone, 'Time zone')}</label>
    <label>Fleet polling${select(
      'interval',
      [4, 15, 30, 60].map((n) => [n, n + ' seconds']),
      interval(),
      'Fleet polling',
    )}</label>
    <label>Demo account${select('account', roleChoices, u.email, 'Account')}</label></div>
    <p class="foot">Demo roles are browser views. Work orders, notes, assignments, registry edits and observed events stay in this browser. They are not synchronised across devices.</p>`,
    )}
    ${panel('Other workspaces', `<div class="links">${classic('today', 'Classic dashboard') + classic('data', 'Demo replay & configuration') + classic('home', 'Globe & sites') + classic('history', 'Original activity & print') + classic('service', 'Original service bookings') + classic('savings', 'Estimated savings')}<a href="legacy.html">Legacy role portal</a>${admin ? '<a href="flow.html">Cloud flow</a><a href="review.html">Model review</a><a href="data.html">Data & models</a>' : ''}</div><p class="foot">Legacy samples, generated prices, sites and example contacts are separate demonstration records.</p>`)}</div>` +
    (!operator
      ? panel(
          'Technicians',
          table(
            ['Technician', 'Source', 'Assigned orders'],
            team()
              .filter((t) => !tech || t.id === u.mechanic)
              .map((t) => [
                esc(t.name),
                HC.MECH[t.id] ? 'Demo' : 'Local',
                js.filter((j) => j.mech === t.id).length,
              ]),
          ),
          !tech ? button('technician', 'Add technician', 'plus') : '',
        )
      : '')
  )
}
function diagnostics(m) {
  return (
    panel(
      'Cloud connectivity',
      table(
        ['Request', 'Result', 'Last attempt', 'Latency'],
        Object.entries(cache.log).map(([k, r]) => [esc(k), esc(r.status), date(r.at), r.ms + ' ms']),
      ),
      esc(cache.channel) + ' · WebSocket',
    ) +
    panel(
      'Model diagnostics',
      table(
        ['Machine', 'Device', 'Firmware', 'Source', 'Model', 'Trained', 'Snapshot', 'Validation'],
        ms.map((m) => [
          machineLink(m),
          esc(m.row?.device_id || '—'),
          esc(m.row?.fw_version || '—'),
          source(m),
          esc(m.p.version || '—'),
          m.p.version ? String(m.p.trained) : '—',
          date(m.p.time),
          m.conflict ? 'Profile mismatch' : esc(m.issues.join(', ')) || '—',
        ]),
      ),
    ) +
    (m ? payload(m) : '')
  )
}
const interval = () => prefs.poll || read('hicore-dashboard-v2', {}).poll || config.fleetRefreshSec || 4
function render() {
  context()
  const mid = location.hash.match(/^#m-([^/]+)/)?.[1]
  if (mid && machine?.id !== mid) machine = null
  const m = machine,
    ids = ms.map((m) => m.id)
  const inMachine = ['live', 'predictions', 'machine'].includes(route)
  for (const r of sections) $('nav-' + r).setAttribute('aria-current', r === route ? 'page' : 'false')
  $('count').textContent = events.filter(current).length || ''
  document.querySelector('.bell i').hidden = !events.some((e) => current(e) && !e.ack)
  patch(
    $('scope'),
    select('site', [['', 'All sites'], ...[...new Set(all.map((m) => m.site))]], filter.site, 'Site') +
      select(
        'rig-asset',
        all.filter((m) => !filter.site || filter.site === m.site).map((m) => [m.id, m.name || m.id]),
        m?.id,
        'Machine',
      ),
  )
  patch(
    $('network'),
    `<b class="${cache.errors.fleet ? 'error' : ''}">${cache.errors.fleet ? 'Sync error' : cache.sync ? 'Connected' : config.liveData ? 'Connecting' : 'Disabled'}</b><small>${cache.sync ? date(cache.sync, true) : esc(cache.channel)}</small>`,
  )
  const title =
    inMachine && m
      ? m.name || m.id
      : operator && route === 'today'
        ? 'Shift overview'
        : tech && route === 'today'
          ? 'My assignments'
          : routes[route]
  document.title = title + ' · HICORE'
  const pages = {
    today: overview,
    fleet: () => fleet(),
    registry: () => fleet(true),
    history: () => historyView(ids, m),
    alerts: () => eventList(ms, events, eventStatus, canManage),
    service: () => queue(ms) + maintenance(js, jobStatus, false, month),
    jobs: () => maintenance(js, jobStatus, false, month),
    calendar: () => maintenance(js, jobStatus, true, month),
    finance: () => finances(ms, js),
    settings,
    diagnostics: () => diagnostics(m),
  }
  const waiting = !cache.sync && !cache.errors.fleet && config.liveData
  const noData = !ms.length || (!m && (inMachine || route === 'history'))
  const online = ms.filter((x) => x.online).length
  const banner = cache.errors.fleet
    ? 'Connection error. Showing retained records while retrying.'
    : !config.liveData
      ? 'Cloud connection disabled.'
      : ms.length && !online && !waiting
        ? 'No machines reporting. Showing last known conditions and saved records.'
        : ''
  const head = `<div class="headline"><div><div class="crumb">${nav.find((n) => n[1].includes(route))[0]} <span>/</span> ${routes[route]}</div><h1>${esc(title)}</h1></div><div class="tools">
    ${operator && route === 'today' && m ? link('m-' + m.id + '/live', 'My machine', 'btn') : ''}
    ${inMachine ? button('print', 'Report', 'export') + link('history', 'History', 'btn') : ''}
    ${m && (route === 'today' || inMachine || ['service', 'jobs', 'calendar'].includes(route)) ? (operator ? button('incident', 'Report incident', 'plus', 'primary') : button('order', 'Create work order', 'plus', 'primary')) : ''}</div></div>`
  const body =
    route === 'settings'
      ? settings()
      : noData
        ? panel(
            'Machine access',
            empty(
              tech
                ? 'No matching assignments. Check your original schedule or choose another demo account.'
                : 'No machines match this site or account.',
            ),
            classic(tech ? 'jobs' : 'today', 'Classic workspace'),
          )
        : waiting && route === 'today'
          ? '<div class="loading" role="status">Synchronising fleet…</div>'
          : inMachine
            ? asset(m)
            : pages[route]()
  patch(
    $('content'),
    head +
      (banner ? `<div class="notice" role="status">${icon('offline')}${banner}</div>` : '') +
      body +
      `<footer>${zone} · ${esc(cache.channel)} · ${ms.some((m) => m.source === 'Simulator') ? 'Bench & simulation' : 'Bench monitoring'} · Demo access</footer>`,
  )
}

function modal(title, html, handler) {
  const box = $('modal')
  dirty = false
  formHandler = handler
  box.innerHTML = `<form><header><h2>${title}</h2>${button('close', '', 'close', 'plain', 'aria-label="Close"')}</header><div class="form">${html}</div><footer>${button('close', 'Cancel')}<button class="primary">Save</button></footer></form>`
  box.showModal()
}
function close() {
  if (!dirty || confirm('Discard unsaved changes?')) {
    dirty = false
    $('modal').close()
  }
}
function log(m, key, text, detail) {
  const at = now()
  records.events.unshift({
    first: at,
    last: at,
    m,
    key,
    text,
    detail,
    id: 'EV-' + id(),
    state: 0,
    ended: key === 'maintenance' ? at : null,
  })
}
function commit() {
  if (!persist()) {
    $('modal').querySelector('footer').textContent =
      'Browser storage is full or blocked. This edit is temporary. Close with Esc.'
    return false
  }
  dirty = false
  $('modal').close()
  say('Saved in this browser')
  render()
}
const input = (k, label, value = '', attrs = '') =>
  `<label>${label}<input name="${k}" value="${esc(value)}" maxlength="120" ${attrs}></label>`
function action(a, b) {
  const { mid, key, ref, id: rid } = b.dataset
  const m = ms.find((m) => m.id === mid) || machine
  switch (a) {
    case 'menu':
      if (innerWidth <= 1024) document.body.classList.toggle('open')
      else {
        prefs.compact = document.body.classList.toggle('compact')
        save('hc-ops-prefs', prefs)
      }
      return
    case 'logout':
      HC.auth.signOut()
      location.replace('./#login')
      location.reload()
      return
    case 'refresh':
      refresh()
      return
    case 'reset':
      Object.assign(filter, {
        state: [],
        type: [],
        link: [],
        work: [],
        site: '',
        query: '',
        sort: 'Priority',
        desc: false,
      })
      $('query').value = ''
      page = 0
      break
    case 'sort':
      filter.desc = !filter.desc
      break
    case 'next':
      page++
      break
    case 'prev':
      page = Math.max(0, page - 1)
      break
    case 'prediction-history':
      archive.kind = 'predictions'
      archive.rows = []
      archive.from = ''
      archive.to = ''
      archive.range = 'latest'
      if (route === 'history') return fetchPage(m.id, render)
      location.hash = 'history'
      return
    case 'wide':
      chart.wide = !chart.wide
      break
    case 'print':
      document.body.classList.toggle('print-archive', route === 'history')
      try {
        window.print()
      } finally {
        document.body.classList.remove('print-archive')
      }
      return
    case 'clear':
      Object.assign(archive, { from: '', to: '', range: 'latest' })
      break
    case 'more':
    case 'fetch':
      return fetchPage(m.id, render, a === 'more')
    case 'archive-csv':
      return csv(archive.id + '-' + archive.kind, archive.rows)
    case 'export-events':
      return csv('events', events)
    case 'export-jobs':
      return csv('work-orders', js)
    case 'export-fleet':
      return csv(
        'fleet',
        shown.map((m) => Object.fromEntries(Object.entries(fields).map(([k, fn]) => [k, fn(m)]))),
      )
    case 'export-readings':
      return csv(m.id, route === 'history' ? archive.rows : m.history)
    case 'component-chart':
      Object.assign(chart, {
        channel:
          { filter: 'filter_dp_norm', oil: 'oil_cleanliness_iso4um', pump: 'pump_vol_eff_index' }[key] ||
          'oil_temp_c',
        raw: false,
      })
      location.hash = 'm-' + m.id + '/trends'
      return
    case 'technician':
      return modal('Add local technician', input('name', 'Full name', '', 'required'), (d) => {
        records.tech.push({ name: d.name, id: 'T-' + id() })
        commit()
      })
    case 'register':
      return modal(
        'Machine details · ' + m.id,
        ['name', 'type', 'model', 'make', 'site']
          .map((k) => input(k, cap(k), m[k], k === 'site' ? 'required' : ''))
          .join(''),
        (d) => {
          records.assets[m.id] = d
          filter.site = ''
          commit()
        },
      )
    case 'incident':
      return modal(
        'Report incident · ' + m.id,
        '<label class="full">What happened?<textarea name="description" required maxlength="1500"></textarea></label>',
        (d) => {
          log(m.id, 'incident', 'Incident', d.description)
          commit()
        },
      )
    case 'event': {
      const e = events.find((x) => x.id === rid)
      if (!e) return
      return modal('Event · ' + esc(e.id), eventForm(e, canManage), (d) => {
        if (d.state === 'Resolved' && !confirm('Resolve this event in this browser?')) return
        Object.assign(e, {
          notes: d.notes,
          mech: d.mech || e.mech,
          ack: d.state !== 'Active',
          resolved: d.state === 'Resolved' ? now() : null,
        })
        commit()
      })
    }
    case 'order':
    case 'edit': {
      if (!canManage) return
      const existing = js.find((x) => x.id === rid),
        issue = m.findings.find((f) => f.key === key)
      const j = existing || {
        m: m.id,
        component: key || 'machine',
        ref,
        description: issue ? recommendations[key] : '',
        kind: issue ? 'Condition-based' : 'Inspection',
        mech: u.mechanic,
        priority: issue?.state === 3 ? 'Critical' : 'Normal',
      }
      return modal(
        existing ? 'Work order · ' + esc(j.id) : 'Create work order',
        jobForm(
          ms.map((m) => m.id),
          j,
        ),
        (d) => {
          if (d.stage === 'Scheduled' && !d.due) return say('Select a service date.')
          if (d.stage === 'Assigned' && !d.mech) return say('Select a technician.')
          if (d.stage === 'Completed' && !d.completion.trim())
            return say('Add completion notes before closing.')
          if (d.ref && d.m !== j.m) return say('Select the machine linked to this alert.')
          if (
            ['Completed', 'Cancelled'].includes(d.stage) &&
            d.stage !== j.stage &&
            !confirm('Mark this order as ' + d.stage.toLowerCase() + '?')
          )
            return
          for (const k of ['materials', 'labour', 'downCost', 'downtime'])
            d[k] = d[k] === '' ? null : Number(d[k])
          Object.assign(j, d, {
            id: j.id || 'WO-' + id(),
            done: d.stage === 'Completed' ? j.done || today() : null,
          })
          if (!existing) records.jobs.unshift(j)
          const related = records.events.find((e) => e.id === j.ref && e.m === j.m)
          if (related) related.mech = j.mech
          log(j.m, 'maintenance', j.stage, j.id + ' · ' + j.description)
          commit()
        },
      )
    }
  }
  save(scope, filter)
  if (a === 'clear') return fetchPage(machine.id, render)
  render()
}
function eventsInit() {
  $('modal').oninput = () => (dirty = true)
  $('modal').oncancel = (e) => {
    e.preventDefault()
    close()
  }
  $('modal').onsubmit = (e) => {
    e.preventDefault()
    formHandler(Object.fromEntries(new FormData(e.target)))
  }
  addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
  addEventListener('hashchange', navigate)
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (chart.wide) {
        chart.wide = false
        render()
      }
      document.body.classList.remove('open')
      $('results').hidden = true
      document.querySelectorAll('details[open]').forEach((d) => (d.open = false))
    }
  })
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search')) $('results').hidden = true
    document.querySelectorAll('details[open]').forEach((d) => {
      if (!d.contains(e.target)) d.open = false
    })
    const b = e.target.closest('[data-action]')
    if (b) action(b.dataset.action, b)
    if (e.target.closest('a')) {
      $('results').hidden = true
      document.body.classList.remove('open')
    }
  })
  $('find').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase()
    const matches = all
      .filter((m) => [m.id, m.name, m.site, m.model].join(' ').toLowerCase().includes(q))
      .slice(0, 12)
    $('results').hidden = !q
    $('results').innerHTML =
      matches.map((m) => link('m-' + m.id, (m.name || m.id) + ' · ' + m.site)).join('') || empty('No matches')
  }
  $('find').onkeydown = (e) => {
    if (e.key === 'Enter') $('results').querySelector('a')?.click()
  }
  document.addEventListener('input', (e) => {
    const el = e.target
    if (el.id === 'query') {
      page = 0
      filter.query = el.value
      save(scope, filter)
      render()
    }
    if (['ar-from', 'ar-to'].includes(el.id)) {
      cancelPage()
      archive[el.id.slice(3)] = el.value
      archive.range = 'custom'
      archive.rows = []
      archive.cursor = null
      archive.message = 'Fetch records for the selected interval.'
      render()
    }
  })
  document.addEventListener('change', (e) => {
    const el = e.target,
      k = el.id,
      v = el.value
    if (el.closest('dialog')) return
    const f = el.dataset.filter
    if (f) {
      const checked = [...el.closest('details').querySelectorAll(':checked')].map((x) => x.value)
      if (f === 'columns') {
        prefs.columns = checked
        save('hc-ops-prefs', prefs)
      } else filter[f] = checked
      page = 0
    }
    if (['site', 'sort', 'view'].includes(k)) {
      filter[k] = v
      page = 0
    }
    if (k === 'theme') {
      localStorage.setItem('hicore-theme', v)
      applyTheme()
    }
    if (k === 'zone') {
      save('ops-zone', v)
      location.reload()
      return
    }
    if (k === 'interval') {
      prefs.poll = Number(v)
      save('hc-ops-prefs', prefs)
    }
    if (k === 'role' || k === 'account') {
      const chosen =
        k === 'account'
          ? v
          : accounts.find(
              (a) =>
                a.role === { owner: 'customer', operator: 'customer', admin: 'admin', tech: 'mechanic' }[v],
            ).email
      signIn(chosen, k === 'account' ? '' : v)
      return
    }
    if (k === 'snapshot') archive.snapshot = +v
    if (k === 'month' && v) month = v
    if (k === 'job-filter') jobStatus = v
    if (k === 'event-filter') eventStatus = v
    if (['ar-asset', 'rig-asset'].includes(k)) filter.machine = v
    if (k === 'site' || k === 'ar-asset' || k === 'rig-asset') {
      context()
      if (machine && route === 'machine') {
        save(scope, filter)
        const hash = '#m-' + machine.id + (tab === 'overview' ? '' : '/' + tab)
        if (location.hash === hash) render()
        else location.hash = hash
        return
      }
      if (
        k === 'rig-asset' &&
        route !== 'history' &&
        !['live', 'predictions', 'diagnostics'].includes(route) &&
        !operator
      ) {
        location.hash = 'm-' + v
        return
      }
      if (machine) filter.machine = machine.id
      save(scope, filter)
      if (route === 'history' && machine) return fetchPage(machine.id, render)
      if (['live', 'predictions', 'diagnostics'].includes(route)) selectMachine(machine?.id)
    }
    if (k === 'ar-kind') {
      archive.kind = v
      return fetchPage(machine.id, render)
    }
    if (k === 'ar-range') {
      archive.range = v
      if (v === 'custom') return
      archive.from = v === 'latest' ? '' : localISO(now() - Number(v) * 36e5)
      archive.to = ''
      return fetchPage(machine.id, render)
    }
    if (k === 'rig-sensor') chart.channel = Object.keys(signals)[+v]
    if (k === 'rig-raw') {
      chart.raw = el.checked
      chart.channel = chart.raw ? 'bench_temp_c' : 'filter_dp_norm'
      chart.compare = ''
    }
    if (k === 'compare') chart.compare = v
    if (k === 'zoom') chart.zoom = +v
    save(scope, filter)
    render()
  })
}
if (!u) login()
else {
  shell()
  eventsInit()
  navigate()
  start(() => {
    try {
      context()
      if (cache.sync && !cache.errors.fleet && !observe(ms))
        say('Browser storage unavailable. Changes are temporary.')
      render()
    } catch (error) {
      say('Unable to update this view. Retaining the previous readings.')
      console.error(error)
    }
  }, interval)
}
