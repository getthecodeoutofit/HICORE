/* Additions brought over from the second HICORE dashboard: rough spells, 30 days of readings, market-linked prices,
   currency, live site weather and the site manager's daily log.
   js/app.js owns the page and the cloud link; it calls HC.plus(app) once and uses the functions that come back.
   Nothing here writes to the cloud. Site logs and operator notes stay in this browser (localStorage). */
(function () {
  'use strict';
  const HC = window.HC, MK = HC.market, EP = HC.ep, LG = HC.LOG, RD = HC.readings;
  const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked: lasts for this visit */ } };

  /* ---------- money: worked out in rupees, shown in the currency chosen in Settings ---------- */
  const CURS = { INR: ['₹', 'en-IN', 'Rupee ₹'], USD: ['US$', 'en-US', 'US dollar'], EUR: ['€', 'en-IE', 'Euro €'], GBP: ['£', 'en-GB', 'Pound £'], AED: ['AED ', 'en-AE', 'UAE dirham'] };
  let curr = read('hicore-currency'); if (!Object.hasOwn(CURS, curr || '')) curr = 'INR';
  HC.money = n => {
    if (curr === 'INR') return '₹' + Math.round(n).toLocaleString('en-IN');
    const v = n / MK.fx()[curr], s = Math.abs(v) >= 1000 ? 10 : 1;
    return CURS[curr][0] + (Math.round(v / s) * s).toLocaleString(CURS[curr][1]);
  };

  /* ---------- prices: the owner's own rates today, moved by the markets behind each part ---------- */
  const samplePrices = HC.priceSeries, market = () => MK.ready() && MK.status !== 'sample';
  HC.priceSeries = (k, today, days, ahead) => {
    if (!market()) return samplePrices(k, today, days, ahead);
    const s = MK.series(k, days, ahead, []), f = today / s.hist.at(-1).v;
    const by = p => ({ d: p.d, v: p.v * f, ...(p.lo ? { lo: p.lo * f, hi: p.hi * f } : {}) });
    return { hist: s.hist.map(by), fc: s.fc.map(by) };
  };

  const WMO = { 0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
    56: 'freezing drizzle', 57: 'freezing drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'freezing rain', 71: 'light snow', 73: 'snow',
    75: 'heavy snow', 77: 'snow grains', 80: 'light showers', 81: 'showers', 82: 'heavy showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm',
    96: 'thunderstorm with hail', 99: 'thunderstorm with hail' };

  HC.plus = function (app) {
    const { S, U, $, esc, IC, SN, API, fd, ft, nowD, addD, dayIdx, ymd, pd, hpd, site, num, machineName, machines, byId, jobOf, readingsOf, offNorm, toast, byRank, inr } = app;
    const put = (el, html) => { if (el.dataset.sig !== html) { el.dataset.sig = html; el.innerHTML = html; } };
    const dayMon = d => fd(d).replace(/^\w+ /, '');

    /* ================= rough spells ================= */
    const DEMO_SEED = 77, isDemo = m => app.DM.on && m.id === app.DM.id;
    /* The walkthrough machine on its current day: health, condition and service window all follow its spells. */
    function demoFix() {
      const b = HC.sampleMachines({}).find(m => m.id === app.DM.id), h0 = hpd(b), top = Math.min(96, b.base || 94);
      const st = EP.demo(app.DM.p, h0, DEMO_SEED), a = st.a, h = st.failed ? 8 : EP.health(a, h0, top), hi = b.hi.slice(0, 30 - st.day);
      for (let d = 1; d < st.day; d++) hi.push(EP.health(EP.demo(d / EP.DEMO_DAYS, h0, DEMO_SEED).a, h0, top));
      hi.push(h);
      const svc = a.cond === 'ok' ? null : a.merged || st.failed ? { kind: 'now' } : a.proj ? { kind: 'days', lo: Math.max(1, Math.floor(a.proj[0])), hi: Math.max(2, Math.ceil(a.proj[1])) } : null;
      return { f: a.cond === 'ok' ? null : 'pump', on: 20, fix: { hi, h, st: a.cond, svc } };
    }
    let epM = null;
    function spells(m) {
      const box = $('mep'); epM = m;
      box.hidden = m.src !== 'sample' || m.st === 'nd';          /* cloud and simulated machines send no spell history: show nothing rather than guess */
      if (box.hidden || !box.clientWidth) return;
      const st = isDemo(m) && EP.demo(app.DM.p, hpd(m), DEMO_SEED), eps = st ? st.eps : EP.history(m, hpd(m)), a = st ? st.a : EP.assess(eps, hpd(m), 1);
      const n = eps.filter(e => e.d > -14).length;
      const say = !n ? 'None. A healthy machine has a rough spell now and then; none in two weeks is a good sign.'
        : m.st === 'ok' && !st ? `${n === 1 ? 'One' : n} in two weeks, and ${n === 1 ? 'it' : 'they'} did not keep coming back. That is normal.` : EP.plain(a, st || null);
      const W = Math.max(280, box.clientWidth - 40);
      const work = d => { const l = dayLog(m, d); return l && (l.work || l.dust || l.said) ? { l: l.work === 'park' ? 0 : { light: 1, normal: 2, hard: 3 }[l.load] || 0, said: !!l.said, t: dayWords(l) } : null; };
      put(box, `<div class="ex-head"><h2>Rough spells, last 14 working days</h2><span class="tag">Sample data</span></div>
        <p>${esc(say)}</p><p class="mut sm">A rough spell is a few minutes when a reading leaves this machine’s normal and comes back. One means little. When they return more often and last longer, a part is wearing out.</p>
        <div class="epc">${EP.dots({ eps, work, W, H: 220, date: d => d === 0 ? 'Today' : dayMon(addD(d)), label: `${machineName(m.id)}: ${n} rough spells in the last 14 working days` })}</div>
        <p class="lgnd epl"><span><i class="sp"></i>a rough spell; bigger = longer</span><span><i class="bw"></i>how hard the work was</span><span><i class="bw said"></i>the operator noticed something</span></p>`);
    }

    /* ================= 30 days of readings, and the file for Excel ================= */
    let rk = '', rdM = null;
    const days30 = () => Array.from({ length: RD.DAYS }, (_, i) => addD(i - RD.DAYS + 1));
    function readings(m) {
      const box = $('mrd'); rdM = m;
      box.hidden = m.src !== 'sample';
      if (box.hidden || !box.clientWidth) return;
      const R0 = readingsOf(m), ch = HC.CH.filter(c => R0[c[0]]), hist = RD.history(m, R0, ymd(nowD())) || {};
      if (!R0[rk]) rk = (ch.find(c => offNorm(...R0[c[0]])) || ch[0])[0];
      const c = ch.find(x => x[0] === rk), bad = x => m.sensor && x[1].startsWith(m.sensor), W = Math.max(280, box.clientWidth - 40);
      const tiles = ch.map(x => { const [k, l, u, dp] = x, [a, b] = R0[k], gone = bad(x) || m.st === 'nd';
        return `<button type="button" class="rdt${!gone && offNorm(a, b) ? ' off' : ''}" data-rd="${k}" aria-pressed="${rk === k}"><span>${esc(l)}</span><b>${gone ? '—' : num(a, dp)}<small>${esc(u)}</small></b><em>${bad(x) ? 'check the sensor' : 'normal ' + num(b, dp)}</em></button>`; }).join('');
      put(box, `<div class="ex-head"><h2>Every reading, last 30 days</h2><div class="acts"><span class="tag">Sample data</span><button class="btn" type="button" data-rdcsv="1">Save for Excel</button></div></div>
        <div class="rdts" role="group" aria-label="Pick a reading">${tiles}</div>
        <p class="mut sm">${esc(c[1])}, one value a day, in ${esc(c[2])}</p>
        <div class="epc">${bad(c) ? '<p class="mut">This sensor needs checking, so its history is not shown.</p>' : RD.chart({ vals: hist[rk], normal: R0[rk][1], W, H: 230, unit: c[2], dp: c[3], st: offNorm(...R0[rk]) ? m.st : 'ok', dates: days30().map(dayMon), label: `${c[1]}, last 30 days` })}</div>`);
    }
    function saveReadings() {
      const m = rdM, hist = m && RD.history(m, readingsOf(m), ymd(nowD())); if (!hist) return;
      const ch = HC.CH.filter(c => !(m.sensor && c[1].startsWith(m.sensor)));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([RD.csv({ ch, hist, days: days30().map(ymd) })], { type: 'text/csv;charset=utf-8' }));
      a.download = `HICORE ${m.id} sample readings ${ymd(nowD())}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      toast(`${m.id}: 30 days of readings saved`);
    }
    if (window.ResizeObserver) {
      new ResizeObserver(() => { if (epM && !$('mep').hidden) spells(epM); }).observe($('mep'));
      new ResizeObserver(() => { if (rdM && !$('mrd').hidden) readings(rdM); }).observe($('mrd'));
    }

    /* ================= costs ================= */
    function pricesHead() {
      const live = market(), i = MK.info || {}, last = live && pd(i.last.brent);
      $('cs-tag').textContent = !MK.ready() ? 'Loading prices' : MK.status === 'live' ? 'Follows live markets' : live ? 'Follows saved market data' : 'Sample prices';
      $('cs-src').textContent = !MK.ready() ? '' : live ? `Each price is your own rate today, moved by what it is made of: crude oil, the rupee, iron ore and labour. Market data: ${i.source}, crude oil up to ${dayMon(last)}${MK.status === 'saved' ? ` (saved copy of ${dayMon(pd(i.saved || i.last.brent))}, because the live source did not answer)` : ''}. Later days are estimates.`
        : 'The market data did not load, so these price movements are a sample.';
      if (live) for (const it of HC.PRICE_ITEMS) if (MK.ITEM[it.k]) it.why = MK.ITEM[it.k].why;
    }
    /* rows = [{ m, pts }], pts[w].cost = expected cost when the repair starts w weeks from now. */
    function fixOrWait(rows) {
      const now = rows.reduce((t, r) => t + r.pts[0].cost, 0), extra = rows.reduce((t, r) => t + r.pts[4].cost - r.pts[0].cost, 0), r = v => Math.round(v / 1000) * 1000;
      $('cs-fix').hidden = !rows.length;
      $('cs-fix').innerHTML = rows.length ? `<b>${rows.length} ${rows.length === 1 ? 'machine needs' : 'machines need'} work.</b> Fixing ${rows.length === 1 ? 'it' : 'them'} now costs about <b>${inr(r(now))}</b>. Waiting four weeks would ${extra >= 0 ? 'add' : 'save'} about <b>${inr(r(Math.abs(extra)))}</b>${extra >= 0 ? ', because a worn part can break first' : ''}.` : '';
    }
    function verdict(m, pts) {
      const p = pts[4], extra = Math.round((p.cost - pts[0].cost) / 1000) * 1000, pc = Math.round(p.p * 100);
      return `<p class="fxv ${extra > 0 ? m.st : 'ok'}"><b>${extra > 0 ? 'Repair early.' : 'Waiting costs little.'}</b> ${extra > 0 ? `Waiting four weeks is likely to add about ${inr(extra)}. The estimate puts the chance that it breaks first at ${pc > 95 ? 'more than 95' : 'about ' + pc} %.` : 'The estimate does not rise in the next four weeks.'}</p>`;
    }
    function outlook(s, it) {
      const now = s.hist.at(-1).v, f = s.fc[29], ch = f.v / now * 100 - 100;
      return Math.abs(ch) < 0.5 ? `${it.name}: likely to stay about the same over the next 30 days, between ${inr(f.lo)} and ${inr(f.hi)}.`
        : `${it.name}: likely to ${ch > 0 ? 'rise' : 'fall'} about ${Math.abs(ch).toFixed(1)} % in the next 30 days, to about ${inr(f.v)} (between ${inr(f.lo)} and ${inr(f.hi)}).`;
    }

    /* ================= currency switch in Settings ================= */
    function showCurr() {
      put($('curm'), Object.entries(CURS).map(([k, c]) => `<button type="button" data-cu="${k}" aria-pressed="${k === curr}">${c[2]}</button>`).join(''));
      const f = MK.fx(); $('cur-r').textContent = curr === 'INR' ? '' : `Now at ₹${f[curr].toFixed(2)} for 1 ${{ USD: 'US dollar', EUR: 'euro', GBP: 'pound', AED: 'dirham' }[curr]}, the rate of ${fd(pd(f.on))}.`;
    }

    /* ================= weather and altitude at each site ================= */
    const wx = {}; let wxAt = 0;
    async function loadWx() {
      if (document.hidden || !U() || Date.now() - wxAt < 9 * 60000) return;
      wxAt = Date.now();
      const list = HC.SITES.filter(x => Number.isFinite(x.lat) && x.id !== 'lab');
      for (let i = 0; i < list.length; i += 12) {                /* the server answers up to 12 places at a time */
        const part = list.slice(i, i + 12);
        try {
          const r = await fetch('/api/site?p=' + encodeURIComponent(part.map(x => `${x.lat.toFixed(2)},${x.lon.toFixed(2)}`).join(';')), { cache: 'no-store', signal: AbortSignal.timeout(12000) });
          const d = r.ok ? await r.json() : null;
          if (Array.isArray(d) && d.length === part.length) part.forEach((x, j) => { if (d[j] && Number.isFinite(d[j].temp_c)) wx[x.id] = d[j]; });
        } catch { /* the typical climate stays on show */ }
      }
      app.render();
    }
    let wxN = 0;
    setInterval(() => { if (HC.SITES.length !== wxN) { wxN = HC.SITES.length; wxAt = 0; } loadWx(); }, 3000);   /* excavator sites join the list after their first answer */
    const deg = v => `${String(Math.round(v)).replace('-', '−')} °C`;
    const wxNow = x => { const w = wx[x.id]; return w ? `${deg(w.temp_c)}, ${WMO[w.code] || 'weather code ' + w.code}` : x.amb; };
    function wxMore(x) {
      const w = wx[x.id]; if (!w) return x.id === 'lab' ? '' : 'Typical for the site. Live weather has not loaded.';
      const [hh, mm] = (w.time || '').slice(11, 16).split(':').map(Number);
      return ['Live', w.feels_c != null && `feels ${deg(w.feels_c)}`, w.humidity_pct != null && `humidity ${Math.round(w.humidity_pct)} %`, w.wind_kmh != null && `wind ${Math.round(w.wind_kmh)} km/h`,
        w.rain_mm > 0 && `rain ${w.rain_mm} mm`, w.low_c != null && w.high_c != null && `${deg(w.low_c)} to ${deg(w.high_c)} today`,
        w.time && `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'} at the site, Open-Meteo`].filter(Boolean).join(' · ');
    }
    const wxCell = x => { const more = wxMore(x); return esc(wxNow(x)) + (more ? `<br><span class="mut sm">${esc(more)}</span>` : ''); };
    const alt = x => { const w = wx[x.id], a = w && Number.isFinite(w.elevation_m) ? w.elevation_m : x.alt; return a == null ? '—' : Math.round(a).toLocaleString('en-IN') + ' m'; };

    /* ================= the site manager's daily log ================= */
    const LKEY = 'hicore-site-log-v1';
    let L = { logs: {}, days: {}, reports: [] };
    const load = () => { try { const d = JSON.parse(read(LKEY) || '{}'); L = { logs: d.logs || {}, days: d.days || {}, reports: Array.isArray(d.reports) ? d.reports.filter(r => r && LG.isFeel(r.k)) : [] }; } catch { /* unreadable: start empty */ } };
    load();
    const store = () => keep(LKEY, JSON.stringify(L));
    addEventListener('storage', e => { if (e.key === LKEY) { load(); app.render(); } });
    const logKey = (m, d) => `${m.id}#${ymd(addD(d))}`;
    function dayLog(m, d) {
      const l = L.logs[logKey(m, d)], s = L.days[`${m.s}#${ymd(addD(d))}`], told = L.reports.filter(r => r.m === m.id && dayIdx(new Date(r.t)) === d);
      if (l || s || told.length) return Object.assign({}, s && { dust: s.dust, ground: s.ground }, l, told.length ? { said: told.at(-1).k, told } : {});
      return LG.sample(m, -d, addD(d), hpd(m));
    }
    function dayWords(l) {
      if (!l) return 'Nothing written';
      return [l.work === 'park' ? 'Parked' : l.work ? [LG.name(LG.WORK, l.work), l.load, l.hrs && `${l.hrs} h`].filter(Boolean).join(', ') : '',
        [l.dust && { low: 'little dust', some: 'some dust', high: 'heavy dust' }[l.dust], l.ground && { dry: 'dry ground', wet: 'wet ground', water: 'standing water' }[l.ground]].filter(Boolean).join(', '),
        l.oil ? `${l.oil} L of oil added` : '', l.down ? `${l.down} h broken down` : '', l.said ? `the operator noticed: ${LG.name(LG.FEELS, l.said).toLowerCase()}` : '']
        .filter(Boolean).map(x => x[0].toUpperCase() + x.slice(1)).join('. ') || 'Nothing written';
    }
    /* On a machine's page. */
    function logBox(m) {
      const ds = Array.from({ length: 7 }, (_, i) => [-i, dayLog(m, -i)]), any = ds.some(x => x[1]);
      if (!any) return '';
      return `<div class="slg"><h3>Site log, last 7 days</h3><ul>${ds.map(([d, l]) => `<li${l && l.said ? ' class="said"' : ''}><b>${d === 0 ? 'Today' : d === -1 ? 'Yesterday' : fd(addD(d))}</b><span>${esc(dayWords(l))}${(l && l.told || []).filter(r => r.note).map(r => ` “${esc(r.note)}”`).join('')}</span></li>`).join('')}</ul><p class="mut sm">${ds.some(x => x[1] && x[1].sample) ? 'Days before the first entry are sample data.' : 'Written by the site manager.'}</p></div>`;
    }
    const quote = r => `“${LG.name(LG.FEELS, r.k)}${r.note ? ': ' + r.note : ''}”`;
    /* Operator notes as alerts for the owner; app.js adds what was done with each one. */
    const alerts = () => L.reports.map(r => ({ id: r.id, m: r.m, st: 'dr', s: 'new', note: true, t: new Date(r.t), msg: `The operator noticed: ${quote(r)}. Written by ${r.by}, site manager` }));
    /* Under a mechanic's job: what the operator noticed on that machine in the last week. */
    const jobNotes = j => { const t = j.s === 'done' ? [] : L.reports.filter(r => r.m === j.m && API.now() - r.t < 7 * 864e5).slice(-2); return t.length ? `<p class="opn"><b>The operator noticed</b> ${t.map(r => `${esc(quote(r))} (${esc(r.by)}, ${fd(new Date(r.t))})`).join('; ')}</p>` : ''; };
    function siteLine(x, ms) {
      const d = L.days[`${x.id}#${ymd(nowD())}`], f = ms.filter(m => LG.filled(L.logs[logKey(m, 0)])).length;
      return d || f ? `<p class="sln">${IC.ok}<span>Site log today: ${[d && (d.dust || d.ground) ? dayWords({ dust: d.dust, ground: d.ground }).toLowerCase() : '', `${f} of ${ms.length} machines filled in`].filter(Boolean).join(', ')}</span></p>` : '';
    }

    const CAN = { act: ['Go easy on it today', 'Light work only. Stop it if it gets weak, hot or noisy.'], plan: ['It can work', 'A service is being planned.'],
      ok: ['Good to go', 'Nothing is wrong with it.'], nd: ['No signal from HICORE', 'HICORE can’t judge it right now. Check that the light on its HICORE unit is on.'] };
    const TODAY = { pump: 'Keep it on lighter work until it is serviced.', filter: 'Work as usual. Tell the mechanic if it gets slow.', contam: 'Keep the oil cap clean and closed.', heat: 'Have the dust cleaned off the oil cooler, and let it idle a few minutes before stopping.',
      cav: 'Check the oil level before starting, and look for a loose suction hose.', water: 'Keep the tank breather dry, and drain water from the tank if you can.', oil: 'Check the oil level before starting.' };
    let sm = '', tellK = '';
    const today = () => ymd(nowD());
    const setLog = (m, p) => { L.logs[logKey(m, 0)] = Object.assign(LG.cleanLog({ ...L.logs[logKey(m, 0)], ...p }), { by: U().name, t: API.now() }); store(); siteView(); };
    const setDay = p => { const id = `${U().site}#${today()}`; L.days[id] = Object.assign(LG.cleanDay({ ...L.days[id], ...p }), { by: U().name, t: API.now() }); store(); siteView(); };
    function siteView() {
      const u = U(); if (u?.role !== 'site') return;
      const st = HC.SITE[u.site], ms = machines().sort(byRank), box = $('smp');
      if (!ms.length) { put(box, `<h1>${esc(st.name)}</h1><p class="empty">No machines on this site yet.</p>`); return; }
      const filled = x => LG.filled(L.logs[logKey(x, 0)]), m = ms.find(x => x.id === sm) || ms.find(x => !filled(x)) || ms[0]; sm = m.id;
      const n = k => ms.filter(x => x.st === k).length, sd = L.days[`${u.site}#${today()}`] || {}, l = L.logs[logKey(m, 0)] || {}, y = dayLog(m, -1), ck = l.checks || [];
      const chips = (list, on, attr) => `<div class="chs" role="group">${list.map(([k, t]) => `<button type="button" class="chb" data-${attr}="${k}" aria-pressed="${on === k}">${esc(t)}</button>`).join('')}</div>`;
      const need = m.st === 'act' || m.st === 'plan', fx = need && m.f && HC.F[m.f], j = jobOf(m), told = L.reports.filter(r => r.m === m.id && dayIdx(new Date(r.t)) === 0);
      const row = (t, h) => `<div class="smr"><h3>${t}</h3><div>${h}</div></div>`;
      const step = (k, v, lab, unit, by) => `<span class="stp"><small>${lab}</small><button type="button" data-step="${k}:-${by}" aria-label="${lab}: less"${v > 0 ? '' : ' disabled'}>−</button><b>${v}<small> ${unit}</small></b><button type="button" data-step="${k}:${by}" aria-label="${lab}: more">+</button></span>`;
      const done = ms.filter(filled).length;
      put(box, `<div class="smh"><div><h1>${esc(st.name)}</h1><p class="mut">${fd(nowD())} · ${esc(wxNow(st))} · ${n('ok') + n('plan')} of ${ms.length} can work${n('act') ? `, ${n('act')} to go easy on` : ''}${n('nd') ? `, ${n('nd')} without signal` : ''}</p></div>
          <div class="smd0"><div><h3>Dust today</h3>${chips(LG.DUST, sd.dust, 'dust')}</div><div><h3>Ground</h3>${chips(LG.GROUND, sd.ground, 'ground')}</div></div></div>
        <div class="smg"><div class="sml" role="group" aria-label="Machines on this site">${ms.map(x => `<button type="button" class="smb ${x.st}" data-sm="${x.id}" aria-pressed="${x.id === m.id}">${IC[x.st]}<span><b>${esc(machineName(x.id))}</b><small>${esc(CAN[x.st][0])}</small></span><em class="${filled(x) ? 'ok' : ''}">${filled(x) ? IC.ok + 'Log filled' : 'Log to fill'}</em></button>`).join('')}
            <p class="mut sm smf">${done === ms.length ? 'Every log is filled. Thank you.' : `${done} of ${ms.length} logs filled today.`} Logs are kept in this browser for now, so the owner sees them only on this device.</p></div>
          <section class="cbx smx" aria-label="${esc(machineName(m.id))}">
            <div class="smv ${m.st}"><i>${IC[m.st]}</i><div><p class="big">${esc(CAN[m.st][0])}</p><p>${esc([fx && fx.sent, m.st === 'plan' && TODAY[m.f] || CAN[m.st][1]].filter(Boolean).join(' '))}</p></div>${j && j.s === 'sched' ? `<p class="smj"><b>${esc(j.who)}</b> comes on <b>${fd(pd(j.due))}</b></p>` : ''}</div>
            <div class="smt"><h2>${esc(machineName(m.id))} today</h2>${y && y.work && !l.work ? `<button type="button" class="btn" data-yes="1">Same as yesterday: ${esc(y.work === 'park' ? 'parked' : LG.name(LG.WORK, y.work).toLowerCase() + (y.load ? ', ' + y.load : ''))}</button>` : ''}</div>
            ${row('Work', chips(LG.WORK, l.work, 'work'))}${l.work === 'park' ? '' : row('How hard', chips(LG.LOAD, l.load, 'load'))}
            ${row('Checked before starting', `<div class="chs">${LG.CHECKS.map(([k, t]) => `<button type="button" class="chb" data-chk="${k}" aria-pressed="${ck.includes(k)}">${esc(t)}</button>`).join('')}${ck.length < 4 ? '<button type="button" class="chb all" data-chk="all">All four</button>' : ''}</div>`)}
            ${row('Oil and stops', `<div class="stps">${step('oil', l.oil || 0, 'Oil added', 'L', 5)}${step('down', l.down || 0, 'Broken down', 'h', 1)}</div>`)}
            ${row('The operator noticed', tellK ? `<form class="smn" data-tell="1"><label for="sm-n">${esc(LG.name(LG.FEELS, tellK))}: where, or when? <span class="mut">You can leave this empty.</span></label><div><input id="sm-n" type="text" maxlength="200" autocomplete="off" placeholder="For example: near the swing motor, after lunch"><button class="btn pri" type="submit">Tell the owner</button><button class="btn" type="button" data-tellx="1">Back</button></div></form>`
              : `<div class="chs"><button type="button" class="chb" data-none="1" aria-pressed="${l.none === true && !told.length}">Nothing odd</button>${LG.FEELS.map(([k, t]) => `<button type="button" class="chb" data-feel="${k}">${esc(t)}</button>`).join('')}</div>${told.length ? `<p class="dvs">${IC.ok}<span>${told.map(r => `${esc(quote(r))} added to the owner’s alerts at ${ft(new Date(r.t))}`).join('<br>')}</span></p>` : ''}`)}
          </section></div>`);
    }
    document.addEventListener('click', e => {
      const cu = e.target.closest('[data-cu]'); if (cu) { curr = cu.dataset.cu; keep('hicore-currency', curr); showCurr(); app.render(); return; }
      const rd = e.target.closest('[data-rd]'); if (rd) { rk = rd.dataset.rd; readings(rdM); $('mrd').querySelector(`[data-rd="${rk}"]`)?.focus({ preventScroll: true }); return; }
      if (e.target.closest('[data-rdcsv]')) { saveReadings(); return; }
      if (U()?.role !== 'site') return;
      const t = e.target.closest('#smp button'); if (!t || t.type === 'submit') return;
      const d = t.dataset, m = byId(sm), on = t.getAttribute('aria-pressed') === 'true', l = m && L.logs[logKey(m, 0)] || {}, back = q => $('smp').querySelector(q)?.focus({ preventScroll: true });
      if (d.sm) { sm = d.sm; tellK = ''; siteView(); back(`[data-sm="${sm}"]`); if (innerWidth < 900) $('smp').querySelector('.smx').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (d.dust) { setDay({ dust: on ? undefined : d.dust }); back(`[data-dust="${d.dust}"]`); return; }
      if (d.ground) { setDay({ ground: on ? undefined : d.ground }); back(`[data-ground="${d.ground}"]`); return; }
      if (!m) return;
      if (d.work) { setLog(m, { work: on ? undefined : d.work, load: d.work === 'park' ? undefined : l.load }); back(`[data-work="${d.work}"]`); }
      else if (d.load) { setLog(m, { load: on ? undefined : d.load }); back(`[data-load="${d.load}"]`); }
      else if (d.chk) { const c = l.checks || []; setLog(m, { checks: d.chk === 'all' ? LG.CHECKS.map(x => x[0]) : on ? c.filter(x => x !== d.chk) : c.concat(d.chk) }); back(`[data-chk="${d.chk === 'all' ? 'track' : d.chk}"]`); }
      else if (d.step) { const [k, by] = d.step.split(':'); setLog(m, { [k]: Math.max(0, Math.min(k === 'oil' ? 500 : 24, (l[k] || 0) + Number(by))) }); back(`[data-step="${d.step}"]:not(:disabled)`); }
      else if (d.none) { setLog(m, { none: on ? undefined : true }); back('[data-none]'); }
      else if (d.yes) { const y = dayLog(m, -1) || {}; setLog(m, { work: y.work, load: y.load }); back(`[data-work="${y.work}"]`); }
      else if (d.feel) { tellK = d.feel; siteView(); back('#sm-n'); }
      else if (d.tellx) { tellK = ''; siteView(); }
    });
    document.addEventListener('submit', e => {
      if (!e.target.dataset.tell) return;
      const m = byId(sm); if (!m || !LG.isFeel(tellK)) return;
      L.reports.push({ id: 'RP-' + crypto.randomUUID().slice(0, 12), m: m.id, k: tellK, note: $('sm-n').value.trim().slice(0, 200), by: U().name, t: API.now() });
      tellK = ''; store(); siteView(); app.render(); toast('Added to the owner’s alerts');
    });

    /* Ask for the market once. Costs, currency and headlines redraw when it arrives. */
    MK.load(MK.dayOf(nowD()), () => { showCurr(); app.render(); });
    showCurr();
    return { demoFix, spells, readings, pricesHead, fixOrWait, verdict, outlook, wxNow, wxCell, alt, logBox, alerts, jobNotes, siteLine, siteView, reset: () => { sm = tellK = ''; } };
  };
})();
