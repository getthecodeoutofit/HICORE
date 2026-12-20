// All clocks in this module are UTC milliseconds. Apply a time zone only at presentation.
export const finite = Number.isFinite
export const list = (v) => (Array.isArray(v) ? v : [])
export const config = window.HICORE_CONFIG
export const freshness = config.freshness
export const signals = {
  oil_temp_c: ['Oil temperature', '°C', 'oil', 0],
  flow_lpm: ['Flow', 'L/min', 'pump', 1],
  oil_cleanliness_iso4um: ['Cleanliness proxy', 'ISO 4 µm', 'oil', 2],
  oil_level_pct: ['Reservoir level', '%', 'oil', 3],
  vibration_rms_mms: ['Vibration', 'mm/s', 'pump', 4],
  filter_dp_bar: ['Filter ΔP', 'bar', 'filter', 5],
  pump_dp_bar: ['Pump ΔP', 'bar', 'pump', 6],
  filter_dp_norm: ['Normalised filter ΔP', 'bar', 'filter', 5],
  pump_vol_eff_index: ['Pump efficiency index', 'ratio', 'pump', 1],
  oil_level_cm: ['Reservoir height', 'cm', 'oil', 3],
  viscosity_cst: ['Viscosity', 'cSt', 'oil', 0],
  dp_ratio: ['Pressure ratio', 'ratio', 'filter', 5],
  bench_temp_c: ['Bench temperature', '°C', 'oil', 0],
  turbidity_pct: ['Turbidity', '% light lost', 'oil', 2],
  temp_ticks: ['Temperature', 'ticks', 'oil', 0],
  flow_pulses_per_s: ['Flow', 'pulses/s', 'pump', 1],
  turbidity_raw: ['Light sensor', 'ADC', 'oil', 2],
  echo_us: ['Level echo', 'µs', 'oil', 3],
  vibration_raw_rms: ['Vibration', 'RMS counts', 'pump', 4],
  filter_dp_raw: ['Potentiometer 1', 'ADC', 'filter', 5],
  pump_dp_raw: ['Potentiometer 2', 'ADC', 'pump', 6],
}
export const configIds = Object.keys(config.liveMachines || {})
export const levels = ['unknown', 'healthy', 'warning', 'critical']
export const rank = (s) => Math.max(0, levels.indexOf(s))
export const recommendations = {
  filter: 'Inspect the return filter and restriction indicator',
  pump: 'Check pump flow, pressure and vibration',
  oil: 'Inspect oil level, cooling and cleanliness',
  sensor: 'Verify the sensor and its connection',
  machine: 'Arrange an inspection',
  connection: 'Check the machine connection',
}
export const cache = {
  roster: new Set(configIds),
  machines: new Map(),
  sync: 0,
  channel: 'Connecting',
  errors: {},
  log: {},
  offset: 0,
  assetsReady: false,
}
export const now = () => Date.now() + cache.offset
const pending = new Map()
const validId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id)
export async function request(kind, id, before, abort) {
  const params = new URLSearchParams({ kind })
  if (id) params.set('machine', id)
  if (before) params.set('before', before)
  const key = String(params)
  if (pending.has(key) && !abort) return pending.get(key)
  const work = (async () => {
    const start = Date.now(),
      controller = new AbortController()
    const cancel = () => controller.abort()
    const timer = setTimeout(cancel, 11000)
    abort?.addEventListener('abort', cancel, { once: true })
    try {
      const r = await fetch(kind === 'profile' ? '/spec.json' : '/api/data?' + params, {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!r.ok) throw Error('HTTP ' + r.status)
      const t = Number(r.headers.get('X-HICORE-Server-Time'))
      if (t > 0) cache.offset = t - (start + Date.now()) / 2
      const data = await r.json()
      if (['assets', 'fleet', 'history', 'predictions'].includes(kind) && !Array.isArray(data))
        throw Error('Invalid response')
      if (kind === 'status' && data?.asset_id !== id) throw Error('Unexpected machine')
      if (
        ['history', 'predictions'].includes(kind) &&
        data.some((d) => d.asset_id !== id || !Number.isSafeInteger(d.ts_epoch_ms) || d.ts_epoch_ms > before)
      )
        throw Error('Invalid page')
      if (kind === 'socket' && !data?.url) throw Error('Stream unavailable')
      cache.log[kind] = { at: now(), ms: Date.now() - start, status: r.status }
      delete cache.errors[kind]
      return data
    } catch (e) {
      if (!abort?.aborted) {
        cache.errors[kind] = controller.signal.aborted ? 'Timeout' : e.message
        cache.log[kind] = { at: now(), ms: Date.now() - start, status: cache.errors[kind] }
      }
      throw e
    } finally {
      clearTimeout(timer)
      abort?.removeEventListener('abort', cancel)
    }
  })()
  if (!abort) pending.set(key, work)
  try {
    return await work
  } finally {
    if (!abort) pending.delete(key)
  }
}

export let profile = {}
const hours = (x) => (finite(x) && x >= 0 ? x : null)
const prob = (x) => (finite(x) && x >= 0 && x <= 1 ? x : null)
export function forecast(p) {
  const trained = p?.trained === true && !/^persistence/i.test(p?.model_version || '')
  const horizons = new Set([8, 50, 250, 1000, ...list(profile.profile?.horizons)])
  const curve = list(p?.curve)
    .filter((v) => finite(v?.hours) && v.hours > 0)
    .sort((a, b) => a.hours - b.hours)
  curve.forEach((v) => horizons.add(v.hours))
  const components = {}
  for (const key of new Set(['pump', 'filter', 'oil', ...Object.keys(p?.components || {}).filter(validId)])) {
    const c = p?.components?.[key] || {},
      risk = {}
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue
    for (const [h, value] of Object.entries(c.probabilities || {})) {
      if (!finite(+h) || +h <= 0) continue
      horizons.add(+h)
      risk[+h] = trained ? prob(value) : null
    }
    if (trained) risk[8] ??= prob(c.probability)
    const q = trained ? [hours(c.rul?.q10), hours(c.rul?.q50), hours(c.rul?.q90)] : [null, null, null]
    components[key] = {
      risk,
      q,
      rul: trained ? (hours(c.rul_h) ?? q[1]) : null,
      cost: hours(c.cost),
      status: levels[rank(c.status)],
    }
  }
  return {
    trained,
    components,
    curve,
    horizons: [...horizons].sort((a, b) => a - b),
    version: p?.model_version,
    time: p?.observed_ms || p?.ts_epoch_ms,
  }
}
export function quality(row, k) {
  if (!finite(row?.[k])) return 'Missing'
  if (row.can_fault) return 'CAN fault'
  const i = signals[k]?.[3]
  if (
    Number.isInteger(row.sensor_ok) &&
    (!(row.sensor_ok & (1 << i)) ||
      (['pump_vol_eff_index', 'dp_ratio'].includes(k) && !(row.sensor_ok & 64)) ||
      (k === 'filter_dp_norm' && (row.sensor_ok & 3) !== 3))
  )
    return 'Invalid'
  if (
    list(row.issues).some(
      (s) =>
        typeof s === 'string' &&
        [k, profile.spec?.fields[i], profile.spec?.raw[i]].some((f) => s.endsWith(':' + f)),
    )
  )
    return 'Check signal'
  return Number.isInteger(row.sensor_ok) ? 'Valid' : 'Unverified'
}
export function threshold(row, k) {
  const t = profile.thresholds?.[k]
  if (
    !Array.isArray(t) ||
    !t.slice(0, 3).every(finite) ||
    t.length !== 3 ||
    !['Valid', 'Unverified'].includes(quality(row, k))
  )
    return 0
  if (k === 'pump_vol_eff_index' && !(row.pump_dp_bar >= 80)) return 0
  if (
    k === 'filter_dp_bar' &&
    (row.pump_on === false || (row.oil_temp_c < 40 && row[k] < profile.profile?.bypass))
  )
    return 0
  return (row[k] - t[1]) * t[2] >= 0 ? 3 : (row[k] - t[0]) * t[2] >= 0 ? 2 : 1
}
const mismatch = (row) =>
  !!(
    row &&
    ((row.profile_hash && profile.profile_hash && row.profile_hash !== profile.profile_hash) ||
      (row.thresholds_hash && profile.thresholds_hash && row.thresholds_hash !== profile.thresholds_hash))
  )
const recent = (t) => finite(t) && now() - t >= -5000 && now() - t <= freshness.expired
function merge(b, detail = false) {
  const id = b?.asset_id
  if (!validId(id)) return
  cache.roster.add(id)
  const old = cache.machines.get(id) || {}
  const valid = (r) =>
    r &&
    (!r.asset_id || r.asset_id === id) &&
    Number.isSafeInteger(r.ts_epoch_ms) &&
    r.ts_epoch_ms > 0 &&
    r.ts_epoch_ms < 8.64e15
  const rows = new Map(list(old.history).map((r) => [r.ts_epoch_ms, r]))
  for (const r of [...list(b.history), b.live]) if (valid(r)) rows.set(r.ts_epoch_ms, r)
  const history = [...rows.values()].sort((a, b) => a.ts_epoch_ms - b.ts_epoch_ms).slice(-120)
  let p = old.prediction
  if (
    b.prediction &&
    (!b.prediction.asset_id || b.prediction.asset_id === id) &&
    (!p || (forecast(b.prediction).time || 0) >= (forecast(p).time || 0))
  )
    p = b.prediction
  cache.machines.set(id, {
    history,
    prediction: p,
    liveAt: valid(b.live) ? b.live.ts_epoch_ms : detail ? old.liveAt : null,
  })
}
export function model(id) {
  const { history = [], prediction, liveAt } = cache.machines.get(id) || {}
  const row = history.at(-1),
    at = row?.ts_epoch_ms
  const online = recent(at) && liveAt === at
  const link =
    cache.errors.fleet && !at
      ? 'Connection error'
      : !at
        ? 'No data'
        : online
          ? now() - at > freshness.delayed
            ? 'Delayed'
            : 'Reporting'
          : 'Offline'
  const conflict = mismatch(row)
  const p = forecast(mismatch(prediction) || conflict ? null : prediction)
  p.current = online && recent(p.time) && !conflict
  const issues = list(row?.issues).filter((s) => typeof s === 'string')
  const bad = Object.keys(signals)
    .slice(0, 7)
    .filter((k) => row && !['Valid', 'Unverified'].includes(quality(row, k)))
  const fault = !!(
    bad.length ||
    issues.length ||
    row?.can_fault ||
    conflict ||
    (row?.fault_flag && rank(row.status) < 2)
  )
  const conditions = {},
    findings = []
  for (const [key, c] of Object.entries(p.components)) {
    const keys = Object.keys(signals).filter((k) => signals[k][2] === key)
    const evidence = keys.filter((k) => !conflict && threshold(row, k) >= 2)
    const state = Math.max(
      0,
      ...keys.map((k) => (conflict ? 0 : threshold(row, k))),
      p.current ? rank(c.status) : 0,
      p.current && c.risk[8] >= 0.5 ? 2 : 0,
    )
    conditions[key] = levels[state]
    if (state >= 2)
      findings.push({
        key,
        state,
        text: evidence.map((k) => signals[k][0]).join(', ') || 'Component warning',
        evidence,
      })
  }
  let severity = Math.max(
    conflict ? 0 : rank(row?.status),
    p.current ? rank(prediction?.status) : 0,
    ...Object.values(conditions).map(rank),
  )
  if (!row || conflict || bad.length === 7 || row.can_fault || (fault && severity === 1)) severity = 0
  if (severity >= 2 && !findings.some((f) => f.state === severity))
    findings.push({ key: 'machine', state: severity, text: 'Condition outside limits' })
  if (fault)
    findings.push({
      key: 'sensor',
      state: 2,
      text: conflict
        ? 'Profile mismatch'
        : [...bad.map((k) => signals[k][0]), ...issues].join(', ') ||
          (row?.can_fault ? 'Check CAN link' : 'Verify sensor quality'),
    })
  if (link !== 'Reporting') findings.push({ key: 'connection', state: 1, text: link })
  const meta = Object.hasOwn(config.liveMachines || {}, id) ? config.liveMachines[id] : {}
  const site = HC.SITE[meta.site]?.short || meta.site || 'Unassigned'
  const source =
    row?.source === 'sim'
      ? 'Simulator'
      : row?.source === 'real'
        ? 'ESP32 · bench'
        : row?.source || 'Unknown source'
  return {
    id,
    meta,
    site,
    p,
    row,
    at,
    history,
    prediction,
    conditions,
    findings,
    link,
    online,
    conflict,
    source,
    issues,
    status: levels[severity],
    severity,
    fault,
    exposure: findings
      .filter((f) => f.state >= 2 && p.components[f.key])
      .map((f) => p.components[f.key].cost ?? profile.costs?.[f.key])
      .filter(finite),
  }
}

// A fleet response omits history. Backfill each silent asset once, in sequence.
const checked = new Set()
let restoring = false
async function lastKnown() {
  if (restoring) return
  restoring = true
  try {
    for (const id of cache.roster) {
      if (checked.has(id) || id === selected || cache.machines.get(id)?.history.length) continue
      checked.add(id)
      await new Promise((resolve) => setTimeout(resolve, 450))
      if (id === selected || cache.machines.get(id)?.history.length) continue
      try {
        merge(await request('status', id), true)
        update()
      } catch {}
    }
  } finally {
    restoring = false
  }
}
let selected,
  detailAbort,
  refreshTimer,
  update = () => {},
  next = 0,
  failures = 0
export function selectMachine(id) {
  if (selected === id) return
  selected = id
  detailAbort?.abort()
  detailAbort = null
  if (id && profile.spec) detail()
}
async function detail() {
  if (!selected || detailAbort || !config.liveData) return
  const id = selected,
    ctrl = (detailAbort = new AbortController())
  try {
    const bundle = await request('status', id, null, ctrl.signal)
    if (!ctrl.signal.aborted && id === selected) merge(bundle, true)
  } catch {
  } finally {
    if (detailAbort === ctrl) {
      detailAbort = null
      update()
    }
  }
}
export async function refresh() {
  if (!config.liveData || cache.busy) return
  cache.busy = true
  try {
    const fleet = await request('fleet')
    if (fleet.some((b) => !validId(b?.asset_id))) throw Error('Invalid fleet')
    for (const b of fleet) merge(b)
    cache.sync = now()
    lastKnown()
    failures = 0
  } catch (e) {
    cache.errors.fleet ??= e.message
    failures++
  } finally {
    cache.busy = false
    update()
  }
}
async function stream() {
  try {
    const { url } = await request('socket')
    const ws = new WebSocket(url)
    ws.onopen = () => {
      cache.channel = 'Connected'
      update()
    }
    ws.onmessage = () => {
      if (refreshTimer || document.hidden) return
      refreshTimer = setTimeout(() => {
        refreshTimer = null
        refresh()
        detail()
      }, 750)
    }
    ws.onclose = () => {
      cache.channel = 'Reconnecting'
      update()
      setTimeout(stream, 15000)
    }
    ws.onerror = () => ws.close()
  } catch {
    cache.channel = 'Polling only'
    update()
    setTimeout(stream, 30000)
  }
}
export async function start(onChange, interval) {
  update = onChange
  profile = await request('profile').catch(() => ({}))
  if (!config.liveData) {
    cache.channel = 'Disabled'
    update()
    return
  }
  const roster = async () => {
    try {
      const ids = await request('assets')
      ids.filter(validId).forEach((id) => cache.roster.add(id))
      cache.assetsReady = true
    } catch {}
  }
  const thresholds = async () => {
    try {
      const t = await request('thresholds')
      if (t?.thresholds && (!profile.profile_hash || profile.profile_hash === t.profile_hash))
        profile = { ...profile, ...t }
      else cache.errors.thresholds = 'Profile mismatch'
    } catch {}
  }
  await Promise.all([roster(), thresholds()])
  stream()
  next = now() + interval() * 1000
  refresh()
  detail()
  setInterval(() => {
    if (document.hidden) return
    if (now() >= next) {
      next = now() + 1000 * Math.min(60, interval() * 2 ** failures)
      refresh()
    }
  }, 1000)
  setInterval(
    () => {
      if (!document.hidden) detail()
    },
    1000 * (config.machineRefreshSec || 3),
  )
  setInterval(async () => {
    if (!document.hidden) {
      await Promise.all([roster(), thresholds()])
      update()
    }
  }, 60000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      refresh()
      detail()
    }
  })
}
