window.HC.maintenance = function (state, previous, scope, refresh, notify) {
  const tenants = HC.CUSTOMERS.map(c => c.code);
  const owner = id => id.startsWith('hicore-node-') ? 'SEM' : id.slice(0, 3);
  const prefix = 'hicore-maintenance-pending:';
  const signal = 'hicore-maintenance-changed';
  const id = row => row.customer + '/' + row.key;
  const pending = new Map();
  const local = new Map();
  let applied = null;
  let remote = new Map(), busy = false, retry = false, timer, warned = false;
  const store = fn => { try { return fn(localStorage); } catch {} };
  const queue = (customer, key, value, legacy=false) => {
    // The maintenance job schema excludes local price overrides and replay metadata.
    const change = {customer, key, value:structuredClone(value), legacy};
    if (key.startsWith('job#')) {
      delete change.value.cost;
      delete change.value.demo;
    }
    const name = id(change);
    change.rev = remote.get(name)?.rev || null;
    const ticket = prefix + crypto.randomUUID();
    pending.set(ticket, change);
    store(s => s.setItem(ticket, JSON.stringify(change)));
  };
  const readQueue = () => store(s => {
    for (const ticket of Object.keys(s)) if (ticket.startsWith(prefix) && !pending.has(ticket)) {
      const value = JSON.parse(s.getItem(ticket));
      if (value) pending.set(ticket, value);
    }
  });
  const remove = ticket => {
    pending.delete(ticket);
    store(s => s.removeItem(ticket));
  };
  const track = () => {
    local.clear();
    for (const j of state.jobs) if (!j.demo) local.set(j.id, JSON.stringify(j, (k,v)=>k==='cost'?undefined:v));
  };
  const rates = Object.fromEntries(tenants.map(c => [c, {...HC.R0}]));
  const select = () => { state.rates = rates[scope()] || rates.HCL; };
  const rateFor = machine => rates[owner(machine)] || state.rates;

  readQueue();
  if (!previous.maintenanceMigrated) {
    const queued = new Set([...pending.values()].map(id));
    for (const j of Array.isArray(previous.jobs) ? previous.jobs : []) if (!j.demo && tenants.includes(owner(j.m)) && !queued.has(owner(j.m) + '/job#' + j.id)) {
      queue(owner(j.m), 'job#' + j.id, j, true);
    }
    for (const [k, v] of Object.entries(previous.rates || {})) {
      if (Object.hasOwn(HC.R0,k) && Number.isFinite(v) && v >= 0 && v !== HC.R0[k]) {
        for (const c of tenants) if (!queued.has(c + '/rate#' + k)) queue(c, 'rate#' + k, v, true);
      }
    }
  }
  for (const row of pending.values()) {
    if (row.key.startsWith('rate#')) rates[row.customer][row.key.slice(5)] = row.value;
    else {
      const i = state.jobs.findIndex(j => j.id === row.value.id);
      if (i < 0) state.jobs.push(structuredClone(row.value));
      else state.jobs[i] = structuredClone(row.value);
    }
  }
  track();
  select();

  function schedule(ms=250) {
    clearTimeout(timer);
    timer = setTimeout(sync, ms);
  }
  function changed() {
    for (const j of state.jobs) {
      if (!j.demo && local.get(j.id) !== JSON.stringify(j, (k,v)=>k==='cost'?undefined:v)) queue(owner(j.m), 'job#' + j.id, j);
    }
    track();
    if (pending.size) schedule();
  }
  function rate(k,v) {
    for (const customer of scope() ? [scope()] : tenants) {
      rates[customer][k] = v;
      for (const [ticket, row] of pending) {
        if (row.customer === customer && row.key === 'rate#' + k) remove(ticket);
      }
      queue(customer,'rate#' + k,v);
    }
    schedule(650);
  }
  function apply() {
    const rows = new Map(remote);
    for (const row of pending.values()) rows.set(id(row), row);
    const jobs = [];
    for (const c of tenants) Object.assign(rates[c], HC.R0);
    for (const {customer,key,value} of rows.values()) {
      if (key.startsWith('job#')) jobs.push(structuredClone(value));
      else rates[customer][key.slice(5)] = value;
    }
    state.jobs = jobs.concat(state.jobs.filter(j => j.demo));
    select();
    refresh();
    track();
  }
  async function request(rows) {
    const options = rows ? {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(rows)} : {};
    const response = await fetch('/api/maintenance', {...options, cache:'no-store',signal:AbortSignal.timeout(18000)});
    if (!response.ok) throw Error('Sync unavailable');
    const result = await response.json();
    if (!Array.isArray(result) || (rows && (rows.length!==result.length ||
      result.some((r,i)=>!r || (!r.conflict && (!r.rev || id(r)!==id(rows[i])))))))
      throw Error('Invalid maintenance acknowledgement');
    return result;
  }
  async function sync() {
    const user=HC.auth.user();
    if (!user) return;
    if (busy) { retry = true; return; }
    busy = true;
    try {
      const rows = await request();
      if (HC.auth.user()!==user) return;
      const before = remote;
      remote = new Map(rows.map(r => [id(r),r]));
      readQueue();
      const batch = new Map();
      const jobOwners = new Map(rows.filter(r => r.key.startsWith('job#')).map(r => [r.key,r.customer]));
      let conflict = false;
      for (const [ticket,row] of pending) {
        const old = remote.get(id(row));
        const job = row.key.startsWith('job#');
        if (job && ((jobOwners.has(row.key) && jobOwners.get(row.key) !== row.customer) ||
            old && (old.value.m !== row.value.m ||
            old.value.created && row.value.created && old.value.created !== row.value.created))) {
          const j = row.value;
          j.id = j.id.split('-').slice(0,2).join('-') + '-' + j.m.replaceAll('-','').toUpperCase() + '-' + Math.floor(j.created || j.booked || j.doneAt || 0).toString(36).toUpperCase();
          row.key = 'job#' + j.id;
          row.rev = null;
          store(s => s.setItem(ticket, JSON.stringify(row)));
          retry = true;
          continue;
        }
        if (old && JSON.stringify(old.value) === JSON.stringify(row.value)) { remove(ticket); continue; }
        if (old && job) {
          const update = ['todo','sched'].includes(old.value.s) &&
            (['done','cx'].includes(row.value.s) || row.value.s === 'sched' && (old.value.s === 'todo' || row.value.conf && !old.value.conf));
          if (!update) {
            if (!row.legacy && ['done','cx'].includes(row.value.s)) conflict = true;
            remove(ticket);
            continue;
          }
        }
        if (old && !job && (row.legacy && old.rev !== 'defaults-v1' || (row.rev && row.rev !== old.rev && before.get(id(row))?.rev !== old.rev))) {
          if (!row.legacy) conflict = true;
          remove(ticket);
          continue;
        }
        if (!batch.has(id(row)) && batch.size >= 6) { retry = true; continue; }
        const earlier = batch.get(id(row));
        if (earlier && row.legacy && !earlier.row.legacy) { remove(ticket); continue; }
        if (earlier) remove(earlier.ticket);
        batch.set(id(row), {ticket,row});
      }
      if (batch.size) {
        const items = [...batch.values()];
        const result = await request(items.map(({row}) => ({
          customer:row.customer, key:row.key, value:row.value, rev:remote.get(id(row))?.rev || null
        })));
        if (HC.auth.user()!==user) return;
        result.forEach((r,i) => {
          if (r.conflict) { retry = true; return; }
          remote.set(id(r),r);
          remove(items[i].ticket);
        });
        store(s => s.setItem(signal, crypto.randomUUID()));
      }
      if (!retry && (!applied || warned || conflict || applied.size !== remote.size ||
          [...remote].some(([key,r]) => applied.get(key)?.rev !== r.rev))) {
        apply();
        applied = remote;
      }
      if (conflict) notify('Another device updated this record. The saved version has been kept.');
      warned = false;
    } catch {
      if (!warned || pending.size) notify('Maintenance sync unavailable. Retrying automatically.');
      warned = true;
    } finally {
      busy = false;
      if (retry) { retry = false; schedule(); }
    }
  }
  window.addEventListener('storage', e => { if (e.key === signal) schedule(); });
  window.addEventListener('online', () => schedule());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(); });
  setInterval(() => { if (!document.hidden) sync(); }, 20000);
  const status=()=>warned?'Maintenance unavailable. Retrying automatically':
    pending.size?pending.size+' maintenance changes waiting to sync':
    applied?'Maintenance connected':'Checking maintenance connection';
  return {changed, rate, rateFor, select, sync, status};
};
