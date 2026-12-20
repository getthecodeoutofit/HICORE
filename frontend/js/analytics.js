import { signals, profile, finite, threshold, quality, forecast, request, now } from './monitor.js'
import {
  esc,
  cap,
  date,
  zone,
  num,
  percent,
  money,
  localISO,
  parse,
  button,
  select,
  table,
  panel,
  empty,
  badge,
  metrics,
  link,
} from './ui.js'
export const chart = { channel: 'filter_dp_norm', compare: '', zoom: 1, raw: false, wide: false }
const keys = () => (chart.raw ? Object.keys(signals).slice(12) : Object.keys(signals).slice(0, 12))
const entries = () => keys().map((k) => [Object.keys(signals).indexOf(k), signals[k][0]])
const measured = (r, k) => (['Valid', 'Unverified'].includes(quality(r, k)) ? r[k] : null)
const sampleGap = (rows) => {
  const intervals = rows
    .slice(1)
    .map((r, i) => r.ts_epoch_ms - rows[i].ts_epoch_ms)
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
  return Math.min(120000, Math.max(3000, (intervals[Math.floor((intervals.length - 1) / 2)] || 1000) * 3))
}
function summary(rows, k) {
  const values = rows.map((r) => measured(r, k)).filter(finite)
  const gap = sampleGap(rows)
  const diff = values.at(-1) - values[0]
  return metrics([
    ['Latest', num(measured(rows.at(-1), k), 3), signals[k][1], 'live'],
    [
      'Min / max',
      values.length ? num(Math.min(...values)) + ' / ' + num(Math.max(...values)) : '—',
      signals[k][1],
      'predictions',
    ],
    [
      'Mean',
      num(values.reduce((s, v) => s + v, 0) / values.length, 3),
      values.length + ' usable readings',
      'overview',
    ],
    ['Change', values.length > 1 ? num(diff, 3) : '—', 'First to last · ' + signals[k][1], 'history'],
    [
      'Gaps',
      rows.slice(1).filter((r, i) => r.ts_epoch_ms - rows[i].ts_epoch_ms > gap).length,
      'Over ' + num(gap / 1000) + ' s',
      'offline',
    ],
    [
      'Violations',
      profile.thresholds?.[k] ? rows.filter((r) => threshold(r, k) > 1).length : '—',
      'Warning or critical samples',
      'warning',
    ],
  ])
}

function plot(rows, k, p, id) {
  const [label, unit] = signals[k]
  const points = rows.map((r) => [r.ts_epoch_ms, measured(r, k)])
  const future = (p?.curve || [])
    .map((v) => [v.hours, v[k]])
    .filter(([, v]) => Array.isArray(v) && finite(v[1]))
  const t = profile.thresholds?.[k]
  const vals = [...points.map((v) => v[1]), ...future.flatMap((v) => v[1]), ...(t?.slice(0, 2) || [])].filter(
    finite,
  )
  if (!points.some((v) => finite(v[1])) && !future.length)
    return empty('No usable readings for ' + label.toLowerCase() + '.')
  const min = Math.min(...vals),
    max = Math.max(...vals),
    span = Math.max(0.01, max - min, Math.abs(max) * 0.05)
  const start = points[0]?.[0],
    end = points.at(-1)?.[0],
    gap = sampleGap(rows)
  const edge = future.length ? 424 : 824
  const x = (ts) => edge - ((edge - 65) * (end - ts)) / Math.max(1, end - start),
    y = (v) => 202 - (161 * (v - min)) / span
  const fx = (i) => edge + ((i + 1) * (824 - edge)) / future.length
  const text = (x, y, s, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}">${esc(s)}</text>`
  let body = ''
  for (let i = 0; i < 5; i++) {
    const v = min + (span * i) / 4
    body += `<path class="gridline" d="M65 ${y(v)}H824"/>` + text(56, y(v) + 4, num(v, 3), 'end')
  }
  if (t) for (const i of [0, 1]) body += `<path class="limit l${i}" d="M65 ${y(t[i])}H824"/>`
  if (start) {
    body += text(65, 232, date(start, true), 'start')
    if (end > start) body += text(edge, 232, date(end, true), 'end')
  }
  let path = ''
  points.forEach(([time, v], i) => {
    if (!finite(v)) return
    const prev = points[i - 1],
      move = !prev || !finite(prev[1]) || time - prev[0] > gap
    path += (move ? 'M' : 'L') + x(time) + ' ' + y(v) + ' '
  })
  body += `<path d="${path}" class="measurement"/>`
  const stride = Math.ceil(points.length / 320)
  points.forEach(([ts, v], i) => {
    if (!finite(v) || (i % stride && i !== points.length - 1)) return
    body += `<circle cx="${x(ts)}" cy="${y(v)}" r="${i === points.length - 1 ? 4 : points.length > 50 ? 1.6 : 3}" class="dot"><title>${date(ts)} · ${num(v, 3)} ${unit}</title></circle>`
  })
  const band =
    future.length && future.every(([, a]) => finite(a[0]) && finite(a[2]) && a[0] <= a[1] && a[1] <= a[2])
  if (future.length) {
    const line = (n) => future.map(([, a], i) => fx(i) + ',' + y(a[n]))
    body +=
      `<path class="divider" d="M${edge} 25V218"/>` +
      text(edge + 8, 17, p.trained ? 'Forecast' : 'Baseline', 'start')
    if (band)
      body += `<polygon class="${p.trained ? 'band' : 'spread'}" points="${[...line(0), ...line(2).reverse()].join(' ')}"/>`
    const last = points.at(-1)?.[1]
    body += `<polyline class="projection" points="${finite(last) ? edge + ',' + y(last) + ' ' : ''}${line(1).join(' ')}"/>`
    future.forEach(([h, a], i) => {
      body +=
        text(fx(i), 232, '+' + h + ' h') +
        `<circle class="projected" cx="${fx(i)}" cy="${y(a[1])}" r="4"><title>+${h} h · ${num(a[1], 3)} ${unit}${band ? ' (' + num(a[0], 3) + ' – ' + num(a[2], 3) + ')' : ''}</title></circle>`
    })
  }
  return `<figure><figcaption id="${id === 'hc' ? 'cht' : 'compare-title'}">${label} · ${unit} <strong>${num(points.at(-1)?.[1], 3)}</strong></figcaption>
    <div class="scroll" tabindex="0"><svg id="${id}" class="series" role="img" aria-label="${label} · ${unit} · ${points.length} samples" viewBox="0 0 890 250">${body}</svg></div>
    <div class="legend"><span>Measured · ${date(start)} – ${date(end)}</span>${t ? `<span class="amber">Warning ${t[0]}</span><span class="red">Critical ${t[1]}</span>` : ''}
    ${future.length ? `<span class="blue">Dashed · ${p.trained ? 'Forecast' : 'Persistence baseline'}${band ? (p.trained ? ' + model interval' : ' + observed spread') : ''} · ${date(p.time)} · operating hours</span>` : ''}</div></figure>`
}
export function analytics(history, p, stats = true) {
  const k = chart.channel
  const rows = history.slice(-Math.max(1, Math.ceil(history.length / chart.zoom)))
  return panel(
    'Sensor trends',
    `<div class="toolbar">
  ${select('rig-sensor', entries(), Object.keys(signals).indexOf(k), 'Sensor')}
  ${select(
    'compare',
    [
      ['', 'Compare sensor'],
      ...keys()
        .filter((a) => a !== k)
        .map((a) => [a, signals[a][0]]),
    ],
    chart.compare,
    'Comparison',
  )}
  ${select(
    'zoom',
    [
      [1, 'All samples'],
      [2, '2× zoom'],
      [4, '4× zoom'],
      [10, '10× zoom'],
    ],
    chart.zoom,
    'Zoom recent readings',
  )}
  <label><input id="rig-raw" type="checkbox" ${chart.raw ? 'checked' : ''}> Bench / raw</label></div>
  ${plot(rows, k, p, 'hc')}${chart.compare ? plot(rows, chart.compare, p, 'compare') : ''}${stats && rows.length ? summary(rows, k) : ''}`,
    button('wide', chart.wide ? 'Restore' : 'Expand', 'expand') + button('export-readings', 'CSV', 'export'),
    'analysis ' + (chart.wide ? 'wide' : ''),
  )
}
export function outlook(m) {
  const p = m.p
  return panel(
    'Maintenance forecast',
    `<div class="inset"><b>${p.trained ? 'Trained forecast' : 'Failure forecast unavailable'}</b>
  <p>${p.time ? (p.current ? 'Updated ' : 'Archived · ') + date(p.time) : 'No forecast snapshot'}${p.trained ? ' · Operating hours remaining' : p.curve.length ? ' · Persistence baseline only. Remaining life unavailable.' : ' · Remaining life unavailable.'}</p></div>
  <div id="rig-cards">${Object.entries(p.components)
    .map(
      ([
        k,
        c,
      ]) => `<div><b>${cap(k)}</b> ${badge(m.conditions[k])}<p>Remaining life <strong>${finite(c.rul) ? num(c.rul, 1) + ' h' : 'Unavailable'}</strong></p>
  <small>RUL P10 / P50 / P90 · ${c.q.map((x) => num(x, 1)).join(' / ')} h</small></div>`,
    )
    .join('')}</div>
  ${table(
    ['Failure risk', ...p.horizons.map((h) => num(h) + ' h')],
    Object.entries(p.components).map(([k, c]) => [cap(k), ...p.horizons.map((h) => percent(c.risk[h]))]),
  )}
  <p class="foot">A dash means no estimate. Review measured limits before scheduling an inspection.</p>
  ${
    p.curve.length
      ? `<details><summary>${p.trained ? 'Forecast intervals' : 'Baseline and observed spread'} by signal</summary>${table(
          ['Signal', 'Operating hours', 'Lower', 'Central value', 'Upper', 'Unit'],
          p.curve.flatMap((v) =>
            Object.keys(signals)
              .filter((k) => Array.isArray(v[k]))
              .map((k) => [
                signals[k][0],
                num(v.hours),
                ...[0, 1, 2].map((i) => num(v[k][i], 3)),
                signals[k][1],
              ]),
          ),
        )}</details>`
      : ''
  }`,
    button('prediction-history', 'Forecast history', 'history'),
  )
}
export function sensorTable(m, part) {
  return (
    table(
      [
        'Signal',
        'Scale / source',
        'Value',
        'Unit',
        'Below warning¹',
        'Warning',
        'Critical',
        'Δ to warning²',
        'Quality',
        'Condition',
      ],
      Object.entries(signals)
        .filter(([, v]) => !part || v[2] === part)
        .map(([k, [label, unit]]) => {
          const t = profile.thresholds?.[k],
            r = m.row,
            q = quality(r, k),
            level = m.conflict ? 0 : threshold(r, k)
          const index = Object.keys(signals).indexOf(k)
          const scale =
            index >= 14
              ? 'Raw bench'
              : index >= 12
                ? 'Bench'
                : index >= 7
                  ? 'Calculated'
                  : index >= 5
                    ? 'Scaled potentiometer'
                    : 'Excavator equivalent'
          return [
            label,
            scale,
            num(r?.[k], 3),
            unit,
            t ? (t[2] === 1 ? '&lt; ' : '&gt; ') + t[0] : '—',
            t?.[0],
            t?.[1],
            level ? num((r[k] - t[0]) * t[2], 3) : '—',
            esc(q),
            level ? badge(['', 'healthy', 'warning', 'critical'][level]) : '—',
          ]
        }),
    ) +
    '<p class="foot">¹ Non-warning side of the configured limit, where applicable. ² Positive deviation exceeds the warning limit. Raw and derived values use different scales.</p>'
  )
}

export const archive = {
  kind: 'history',
  rows: [],
  from: '',
  to: '',
  range: 'latest',
  cursor: null,
  id: '',
  waiting: false,
  message: '',
}
const pages = new Map()
let ctrl
export function cancelPage() {
  ctrl?.abort()
  ctrl = null
  archive.waiting = false
}
export async function fetchPage(id, render, more = false) {
  cancelPage()
  const a = archive
  if (!more) a.snapshot = 0
  if (!more) Object.assign(a, { rows: [], cursor: null, id })
  const start = a.from ? parse(a.from) : 1,
    end = a.to ? parse(a.to) + 999 : now() + 300000
  if (!finite(start + end) || start > end || start < 1) {
    a.message = 'Check the start and end times.'
    render()
    return
  }
  const before = more ? a.cursor : Math.floor(end)
  const sig = [id, a.kind, a.from, a.to].join('|')
  const context = (ctrl = new AbortController())
  a.waiting = true
  a.message = 'Retrieving records…'
  if (!more && pages.has(sig)) Object.assign(a, pages.get(sig))
  render()
  try {
    const records = await request(a.kind, id, before, context.signal)
    if (context !== ctrl) return
    const batch = records.filter((r) => r.ts_epoch_ms >= start).sort((u, v) => v.ts_epoch_ms - u.ts_epoch_ms)
    a.rows = more ? a.rows.concat(batch) : batch
    a.cursor = batch.length === 120 && batch.at(-1).ts_epoch_ms > start ? batch.at(-1).ts_epoch_ms - 1 : null
    a.message = ''
    if (pages.size > 15) pages.delete(pages.keys().next().value)
    pages.set(sig, { rows: a.rows, cursor: a.cursor })
  } catch {
    if (context === ctrl) a.message = 'Retrieval failed. Any displayed records are cached. Retry.'
  } finally {
    if (context === ctrl) {
      ctrl = null
      a.waiting = false
      render()
    }
  }
}
export function historyView(ids, m) {
  const a = archive,
    reading = a.kind === 'history',
    d = a.rows,
    snapshot = forecast(d[a.snapshot || 0]),
    fields = Object.keys(signals).slice(0, 7)
  const predicted = [
    'oil_temp_c',
    'filter_dp_norm',
    'pump_vol_eff_index',
    'vibration_rms_mms',
    'oil_cleanliness_iso4um',
  ]
  const body = reading
    ? d.map((r) => [date(r.ts_epoch_ms), esc(r.source), esc(r.status), ...fields.map((k) => num(r[k], 3))])
    : d.flatMap((r) => {
        const p = forecast(r)
        return (p.curve.length ? p.curve : [null]).map((v) => [
          date(p.time),
          p.trained ? 'Trained' : 'Baseline',
          esc(r.status),
          v?.hours,
          ...predicted.map((k) => num(v?.[k]?.[1], 3)),
          ...['pump', 'oil', 'filter'].map((k) => num(p.components[k].rul)),
        ])
      })
  const range = [
    ['latest', 'Latest'],
    [1, '1 hour'],
    [6, '6 hours'],
    [24, '24 hours'],
    [168, '7 days'],
    [720, '30 days'],
    [2160, '90 days'],
    ['custom', 'Custom'],
  ]
  return (
    panel(
      'Stored records',
      `<div class="toolbar">
    ${
      select('ar-asset', ids, m.id, 'Machine') +
      select(
        'ar-kind',
        [
          ['history', 'Sensor readings'],
          ['predictions', 'Forecast snapshots'],
        ],
        a.kind,
        'Record type',
      ) +
      select('ar-range', range, a.range, 'Date range')
    }
    <label>From <input type="datetime-local" id="ar-from" value="${esc(a.from)}" step="1"></label><label>To <input type="datetime-local" id="ar-to" value="${esc(a.to)}" step="1"></label>
    ${button('fetch', 'Fetch', '', 'primary', 'id="ar-fetch"') + button('clear', 'Reset', '', '', 'id="ar-clear"')}</div>
    <p class="foot" role="status" id="ar-summary">${esc(a.message || (d.length ? m.id + ' · ' + d.length + ' loaded · ' + date(d.at(-1).ts_epoch_ms) + ' – ' + date(d[0].ts_epoch_ms) + ' · ' + zone + (a.cursor ? ' · Older records may be available' : '') : 'No stored records for this selection.'))}</p>
    ${d.length ? table(['Recorded · ' + zone, reading ? 'Source' : 'Projection', 'Condition', ...(reading ? [] : ['Hours']), ...(reading ? fields : predicted).map((k) => signals[k].slice(0, 2).join(' · ')), ...(reading ? [] : ['Pump RUL h', 'Oil RUL h', 'Filter RUL h'])], body, '', 'ar-table') : ''}
    ${a.cursor ? button('more', 'Load older records', '', '', 'id="ar-more"') : ''}`,
      button('archive-csv', 'CSV', 'export', '', 'id="ar-csv" ' + (d.length ? '' : 'disabled')) +
        button('print', 'Print', '', '', 'id="ar-print" ' + (d.length ? '' : 'disabled')),
      'archive',
    ) +
    (d.length
      ? reading
        ? analytics(d.slice().reverse(), null)
        : panel(
            'Snapshot at observation time',
            '',
            select(
              'snapshot',
              d.map((r, i) => [i, date(r.ts_epoch_ms)]),
              a.snapshot || 0,
              'Forecast snapshot',
            ),
          ) +
          outlook({
            ...m,
            p: snapshot,
            conditions: Object.fromEntries(
              Object.entries(snapshot.components).map(([k, c]) => [k, c.status]),
            ),
          }) +
          analytics(
            m.history.filter((r) => r.ts_epoch_ms <= snapshot.time),
            snapshot,
            false,
          )
      : '')
  )
}
