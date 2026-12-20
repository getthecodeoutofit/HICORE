import { now, finite } from './monitor.js'
export const $ = (id) => document.getElementById(id)
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const cap = (s) => esc(s?.[0]?.toUpperCase() + s?.slice(1))
export const num = (x, d = 2) => (finite(x) ? x.toLocaleString('en-IN', { maximumFractionDigits: d }) : '—')
export const money = (x) => (finite(x) ? '₹' + num(x) : '—')
export const percent = (x) => (finite(x) ? num(x * 100, 1) + '%' : '—')
export const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
export const zone = read('ops-zone', 'Asia/Kolkata') === 'UTC' ? 'UTC' : 'Asia/Kolkata'
const dateFormat = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', ...opts })
const stamp = dateFormat({
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
const short = dateFormat({ hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const date = (x, brief = false) =>
  finite(x) && x > 0 && x < 8.64e15 ? (brief ? short : stamp).format(x) : '—'
export const localISO = (t = now()) =>
  new Date(t + (zone === 'UTC' ? 0 : 19800000)).toISOString().slice(0, 19)
export const today = () => localISO().slice(0, 10)
export const parse = (v) => Date.parse(v + (zone === 'UTC' ? 'Z' : '+05:30'))
export const age = (ms) =>
  ms < 60000
    ? 'under 1 min'
    : ms < 36e5
      ? Math.floor(ms / 6e4) + ' min'
      : ms < 864e5
        ? Math.floor(ms / 36e5) + ' h'
        : Math.floor(ms / 864e5) + ' d'
const paths = {
  menu: 'M3 5h18M3 12h18M3 19h18',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  fleet: 'M2 14h13l3 3v3H2zM5 14V8h6l2 6M11 8l4-5 6 7v4h-3l-1-2M6 17h5',
  live: 'M2 12h5l3-9 4 18 3-9h5',
  alerts: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 3 4 0',
  predictions: 'M3 3v18h18M6 15l5-5 3 3 7-8m-6 0h6v6',
  history: 'M4 6a10 10 0 1 1-1 9M3 2v6h6m3-1v6l4 2',
  service: 'M14 6a5 5 0 0 0-5 6L3 18a2 2 0 0 0 3 3l6-6a6 6 0 0 0 8-8l-4 4-3-3 4-4z',
  jobs: 'M8 5H4v16h16V5h-4M8 3h8v4H8zM8 12h8m-8 4h6',
  calendar: 'M3 5h18v16H3zM3 10h18M7 3v4m10-4v4',
  finance: 'M5 4h14M5 9h14M6 4h4a5 5 0 1 1 0 10H6l9 7',
  settings: 'M3 6h4m4 0h10M7 4h4v4H7zM3 17h11m4 0h3m-7-2h4v4h-4z',
  diagnostics: 'M4 4h16v16H4zM8 8h8v8H8zM8 2v2m8-2v2M2 8h2m-2 8h2m4 4v2m8-2v2m4-14h2m-2 8h2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  plus: 'M12 4v16M4 12h16',
  export: 'M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6',
  sync: 'M4 10a8 8 0 0 1 14-4l2 3m0-6v6h-6M20 14a8 8 0 0 1-14 4l-2-3m0 6v-6h6',
  warning: 'M12 3 2 20h20zM12 9v5m0 3v.1',
  healthy: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m5 0 3 3 5-6',
  offline: 'M3 3l18 18M5 11q4-4 8-2m-4 6q3-3 6 0M12 19v.1M8 5q7-2 13 3',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  pin: 'M12 22S4 14 4 10a8 8 0 0 1 16 0c0 4-8 12-8 12M9 10a3 3 0 1 1 6 0 3 3 0 0 1-6 0',
  person: 'M8 7a4 4 0 1 1 8 0 4 4 0 1 1-8 0M4 21a8 7 0 0 1 16 0',
  close: 'M5 5l14 14M5 19 19 5',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
}
export const icon = (k) =>
  `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k] || paths.live}"/></svg>`
export function badge(s) {
  const type =
    {
      healthy: 'good',
      Reporting: 'good',
      Completed: 'good',
      critical: 'bad',
      Overdue: 'bad',
      warning: 'warn',
      Delayed: 'warn',
      'In progress': 'info',
      Scheduled: 'info',
      Acknowledged: 'info',
    }[s] || 'muted'
  return `<span class="badge ${type}">${icon({ good: 'healthy', warn: 'warning', bad: 'warning', muted: 'offline' }[type])}${cap(s || 'unknown')}</span>`
}
export const button = (cmd, label, sym = '', cls = '', attrs = '') =>
  `<button type="button" class="${cls}" data-action="${esc(cmd)}" ${attrs}>${sym ? icon(sym) : ''}${esc(label)}</button>`
export const link = (hash, label, cls = '') => `<a class="${cls}" href="#${esc(hash)}">${esc(label)}</a>`
export const options = (arr, val) =>
  arr
    .map((o) => {
      const [k, v] = Array.isArray(o) ? o : [o, o]
      return `<option value="${esc(k)}" ${String(k) === String(val) ? 'selected' : ''}>${esc(v)}</option>`
    })
    .join('')
export const select = (key, arr, val, title = key, extra = '') =>
  `<select id="${key}" aria-label="${esc(title)}" title="${esc(title)}" ${extra}>${options(arr, val)}</select>`
export const empty = (msg) => `<p class="empty">${esc(msg)}</p>`
export function panel(title, body, tools = '', cls = '') {
  return `<section class="panel ${cls}"><header><h2>${title}</h2><div class="tools">${tools}</div></header>${body}</section>`
}
export const table = (head, rows, msg = 'No matching records.', id = '') =>
  rows.length
    ? `<div class="scroll" tabindex="0" ${id ? 'id="' + id + '"' : ''}><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${v ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    : empty(msg)
export const metrics = (items) =>
  `<div class="metrics">${items.map(([label, value, hint, i, cls = '', route]) => `<${route ? 'a href="#' + route + '"' : 'div'} class="metric ${cls}"><span>${icon(i)}${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(hint)}</small></${route ? 'a' : 'div'}>`).join('')}</div>`
export function csv(name, rows) {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const quote = (v) => {
    const s = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '')
    return '"' + (typeof v === 'string' && /^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  }
  const src = [keys, ...rows.map((r) => keys.map((k) => r[k]))]
    .map((r) => r.map(quote).join(','))
    .join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', src], { type: 'text/csv;charset=utf-8' }))
  a.download = 'HICORE-' + name + '-' + today() + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
// Retain focus, open disclosures, table scroll offsets and uncommitted input across refreshes.
export function patch(root, html) {
  const t = document.createElement('template')
  t.innerHTML = html
  function sync(parent, fresh) {
    const nodes = [...fresh.childNodes]
    nodes.forEach((n, i) => {
      const old = parent.childNodes[i]
      if (!old) {
        parent.append(n)
        return
      }
      if (old.nodeName !== n.nodeName || old.id !== n.id) {
        old.replaceWith(n)
        return
      }
      if (n.nodeType === 3) {
        if (old.data !== n.data) old.data = n.data
        return
      }
      if (n.nodeType !== 1 || old.isEqualNode(n)) return
      if (old === document.activeElement && old.matches('select,input,textarea')) return
      for (const a of [...old.attributes])
        if (a.name !== 'open' && !n.hasAttribute(a.name)) old.removeAttribute(a.name)
      for (const a of n.attributes)
        if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value)
      sync(old, n)
      if (old.tagName === 'SELECT' && n.querySelector('option[selected]'))
        old.value = n.querySelector('option[selected]').value
    })
    while (parent.childNodes.length > nodes.length) parent.lastChild.remove()
  }
  sync(root, t.content)
}
