/* Connect board: the lab PC's browser sits between the rig's ESP32 and the HICORE cloud.
     board --USB serial (Web Serial, Chrome/Edge)--> this page --> /api/device (this site) --> HICORE cloud
   The board prints "@HELLO {...}" when it starts and "@HICORE {...}" every 10 s. This page answers with
     time <ms>      the server's clock (never the PC's: the lab PCs' clocks can be wrong and can't be fixed)
     ack <seq>      the cloud took the frame (keeps the status light from turning blue)
     state <grade>  the cloud's grade for the status light: ok, plan, act, nodata or learning
   Nothing is stored in this browser: the operator password lives in this page's memory until it is closed. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = new TextEncoder();
  const TILES = [
    ['oil_temperature_c', 'Oil temperature', '°C', 1],
    ['oil_flow_lpm', 'Flow', 'L/min', 2],
    ['oil_level_pct', 'Tank level', '%', 0],
    ['pump_vibration_rms_mm_s', 'Pump vibration', 'mm/s', 2],
    ['oil_particles_ge_4um_per_ml', 'Particles', 'per mL', 0],
    ['oil_air_index', 'Air in oil', '', 2],
    ['engine_speed_rpm', 'Engine speed', 'rpm', 0],
    ['state', 'Machine state', '', 0]
  ];
  const GRADE = { ok: 'Healthy', plan: 'Plan a service', act: 'Act now', nodata: 'No data', learning: 'Learning' };
  const S = { port: null, reader: null, writer: null, hello: null, pw: '', offset: 0, until: null, source: null,
    sent: 0, stored: 0, dup: 0, q: [], lastTime: 0, frames: 0 };
  const now = () => Date.now() + S.offset;

  /* ---------- page bits ---------- */
  const fmt = (v, dp) => v.toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const clock = iso => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function tiles(f) {
    $('tiles').innerHTML = TILES.map(([k, label, unit, dp]) => {
      if (k === 'state') {
        const duty = f && f.rig && typeof f.rig.duty_pct === 'number' ? `pump ${Math.round(f.rig.duty_pct)} %` : '';
        return f && f.state ? `<div class="tile"><span>${label}</span><b>${esc(f.state)}</b><em>${duty}</em></div>`
          : `<div class="tile null"><span>${label}</span><b>—</b><em>${f ? 'no reading' : 'waiting'}</em></div>`;
      }
      const v = f ? f[k] : null;
      return typeof v === 'number' ? `<div class="tile"><span>${label}</span><b>${fmt(v, dp)}<small>${unit}</small></b></div>`
        : `<div class="tile null"><span>${label}</span><b>—</b><em>${f ? 'no reading' : 'waiting'}</em></div>`;
    }).join('');
  }
  const counts = () => { $('n-sent').textContent = S.sent; $('n-stored').textContent = S.stored; $('n-dup').textContent = S.dup; $('n-q').textContent = S.q.length; };
  function keyMsg(t, cls) { const m = $('key-m'); m.textContent = t || ''; m.className = 'msg' + (cls ? ' ' + cls : ''); }
  function grade(d, note) {
    const g = $('grade');
    $('learn').hidden = !(d && d.learning);
    if (!d) { g.dataset.v = 'none'; $('grade-v').textContent = note ? 'Not sending' : 'Waiting'; $('grade-s').textContent = note || ''; return; }
    g.dataset.v = d.verdict;
    $('grade-v').textContent = GRADE[d.verdict] || d.verdict;
    if (d.learning) {
      $('learn-i').style.width = Math.min(100, 100 * d.learning.hours_done / d.learning.hours_needed) + '%';
      $('grade-s').textContent = `${d.learning.hours_done} of ${d.learning.hours_needed} pump-hours learned`;
    } else $('grade-s').textContent = d.health != null ? `Health ${Math.round(d.health)} of 100` : d.verdict === 'learning' ? 'New to the cloud: graded after its first readings' : '';
  }
  function cloudPill(on) {
    const p = $('cloud'); p.dataset.s = on == null ? 'wait' : on ? 'on' : 'off';
    let t = on == null ? 'Cloud' : on ? 'Cloud on' : 'Cloud off';
    if (on && S.until) {
      const m = Math.max(0, Math.round((Date.parse(S.until) - now()) / 60000));
      if (m <= 24 * 60) t += m >= 60 ? `, ${Math.floor(m / 60)} h ${m % 60} min left` : `, ${m} min left`;
    }
    $('cloud-t').textContent = t;
    $('cc').hidden = on !== false || !S.pw;
  }
  const LOGMAX = 400;
  function log(line, cls) {
    const pre = $('log'), atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8;
    const sp = document.createElement('span'); if (cls) sp.className = cls; sp.textContent = line + '\n';
    pre.appendChild(sp);
    while (pre.childNodes.length > LOGMAX) pre.removeChild(pre.firstChild);
    if (atEnd) pre.scrollTop = pre.scrollHeight;
  }
  function hello() {
    const h = S.hello || {};
    $('i-m').textContent = h.machine_id || '—';
    $('i-u').textContent = h.unit || '—';
    $('i-b').textContent = h.build === 'A' ? 'A: Uno + CAN' : h.build === 'B' ? 'B: sensors on the ESP32' : '—';
    $('pump').hidden = h.build !== 'B';
  }

  /* ---------- server: clock and cloud state ---------- */
  async function server() {
    try {
      const t0 = Date.now(), r = await fetch('api/device', { cache: 'no-store' }), t1 = Date.now(), d = await r.json();
      if (typeof d.server_ms === 'number') S.offset = d.server_ms - (t0 + t1) / 2;   // the reply was made about halfway
      S.until = d.until || null; S.source = d.source || null;
      cloudPill(d.connected);
    } catch { cloudPill(null); }
  }

  /* ---------- serial ---------- */
  async function send(cmd, quiet) {
    if (!S.writer) return;
    try { await S.writer.write(enc.encode(cmd + '\n')); if (!quiet) log('> ' + cmd, 'f'); }
    catch (e) { log('# could not write to the board: ' + e.message, 'w'); }
  }
  function sendTime(force) {
    if (!S.writer || (!force && Date.now() - S.lastTime < 5000)) return;
    S.lastTime = Date.now();
    send('time ' + Math.round(now()), true);
    $('i-c').textContent = 'set from the server';
  }
  function onLine(line) {
    if (line.startsWith('@HICORE ')) {
      let m; try { m = JSON.parse(line.slice(8)); } catch { log(line, 'w'); return; }
      onFrame(m); return;
    }
    if (line.startsWith('@HELLO ')) {
      try { S.hello = JSON.parse(line.slice(7)); } catch { /* keep the old one */ }
      hello(); sendTime(true); log(line, 'f'); return;
    }
    log(line, line.startsWith('#') ? '' : 'o');
  }
  function onFrame(m) {
    const f = Array.isArray(m.frames) && m.frames[m.frames.length - 1]; if (!f) return;
    S.frames++;
    tiles(f);
    $('when').textContent = f.ts ? `frame ${f.seq} at ${clock(f.ts)}` : `frame ${f.seq}, clock not set yet`;
    log(`frame ${f.seq} ${f.ts || '(no time: setting the clock)'}`, 'f');
    if (!S.hello) { S.hello = { machine_id: m.machine_id, unit: m.unit, build: m.build }; hello(); }
    if (!f.ts) { sendTime(true); return; }                   // can't be stored without a time; the next one will have it
    if (!S.pw) { grade(null, 'Type the operator password to send frames to the cloud'); return; }
    S.q.push(m); if (S.q.length > 30) S.q.shift();           // 5 minutes of frames at most while the cloud is unreachable
    counts(); flush();
  }
  let flushing = false;
  async function flush() {
    if (flushing || !S.pw || !S.q.length) return;
    flushing = true;
    try {
      while (S.q.length && S.pw) {
        const m = S.q[0]; let r, d;
        try {
          r = await fetch('api/device', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: S.pw, message: m }) });
          d = await r.json().catch(() => ({}));
        } catch { grade(null, 'This PC can’t reach the site right now; frames wait here'); break; }
        if (r.status === 401 || r.status === 429) { S.pw = ''; keyMsg(d.error || 'Wrong password', 'bad'); grade(null, 'Type the operator password to send frames to the cloud'); break; }
        if (r.status === 423) { S.q.length = 0; cloudPill(false); grade(null, 'The cloud is disconnected: connect it to store frames'); break; }
        if (r.status >= 500) { grade(null, d.error || 'The cloud didn’t answer; frames wait here'); break; }
        S.q.shift();
        if (!r.ok) { log('# not sent: ' + (d.error || r.status), 'w'); continue; }
        S.sent += m.frames.length; S.stored += d.stored || 0; S.dup += d.duplicates || 0;
        if (d.resync) sendTime(true);
        cloudPill(true);
        send('ack ' + m.frames[m.frames.length - 1].seq, true);
        if (d.verdict) { send('state ' + d.verdict, true); grade(d); }
      }
    } finally { flushing = false; counts(); }
  }
  async function readLoop(port) {
    const dec = new TextDecoder();
    let buf = '';
    while (port.readable && S.port === port) {
      const reader = port.readable.getReader(); S.reader = reader;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); if (line) onLine(line); }
          if (buf.length > 8192) buf = '';                       // a line that never ends is noise
        }
      } catch (e) { if (S.port === port) log('# serial: ' + e.message, 'w'); }
      finally { reader.releaseLock(); }
    }
    if (S.port === port) close('The board was unplugged.');
  }
  async function open() {
    let port;
    try { port = await navigator.serial.requestPort(); } catch { return; }      // chooser closed
    try { await port.open({ baudRate: 115200, bufferSize: 16384 }); }
    catch (e) { log('# could not open the port: ' + e.message + '. Close the Arduino Serial Monitor if it is open, then try again.', 'w'); return; }
    S.port = port;
    /* Both lines released = the ESP32's auto-reset circuit leaves EN and GPIO0 alone: the board just runs. */
    try { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); } catch { /* not every adapter has them */ }
    S.writer = port.writable.getWriter();
    $('conn').dataset.on = ''; $('conn-t').textContent = 'Disconnect'; $('rst').disabled = false;
    log('# connected', 'f');
    readLoop(port);
    setTimeout(() => { send('hello', true); sendTime(true); }, 400);
  }
  async function close(why) {
    const port = S.port; S.port = null;
    try { if (S.reader) { await S.reader.cancel(); S.reader.releaseLock(); } } catch { /* already gone */ }
    try { if (S.writer) S.writer.releaseLock(); } catch { /* already gone */ }
    try { if (port) await port.close(); } catch { /* already gone */ }
    S.writer = S.reader = null;
    delete $('conn').dataset.on; $('conn-t').textContent = 'Connect board'; $('rst').disabled = true;
    $('i-c').textContent = '—';
    log('# ' + (why || 'disconnected'), why ? 'w' : 'f');
  }
  $('conn').addEventListener('click', () => (S.port ? close() : open()));
  $('rst').addEventListener('click', async () => {             // EN pulsed low through the auto-reset circuit, GPIO0 left high
    if (!S.port) return;
    try { await S.port.setSignals({ dataTerminalReady: false, requestToSend: true }); await new Promise(r => setTimeout(r, 120)); await S.port.setSignals({ requestToSend: false }); log('# restarting the board', 'f'); }
    catch (e) { log('# restart failed: ' + e.message, 'w'); }
  });
  if ('serial' in navigator) navigator.serial.addEventListener('disconnect', e => { if (e.target === S.port) close('The board was unplugged.'); });
  else { $('nos').hidden = false; $('conn').disabled = true; }

  /* ---------- controls ---------- */
  $('key').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('pw').value; if (!pw) return;
    keyMsg('Checking…');
    try {
      const r = await fetch('api/device', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw, check: true }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { keyMsg(d.error || 'Not accepted', 'bad'); return; }
      S.pw = pw; $('pw').value = ''; keyMsg('Password accepted. Frames go to the cloud.', 'good');
      server(); flush();
    } catch { keyMsg('This PC can’t reach the site right now.', 'bad'); }
  });
  $('cc').addEventListener('click', async () => {
    if (!S.pw) return;
    $('cc').disabled = true;
    try {
      const r = await fetch('api/switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: S.pw, action: 'connect', source: S.source || 'cloud', hours: 1 }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) keyMsg(d.error || 'Could not connect the cloud', 'bad'); else { keyMsg('Cloud connected for 1 hour.', 'good'); await server(); }
    } finally { $('cc').disabled = false; }
  });
  $('duty').addEventListener('input', e => { $('duty-v').textContent = e.target.value + ' %'; });
  $('duty-go').addEventListener('click', () => send('duty ' + $('duty').value));
  $('guard').addEventListener('change', e => send('guard ' + (e.target.checked ? 'on' : 'off')));
  document.addEventListener('click', e => { const b = e.target.closest('[data-cmd]'); if (b) send(b.dataset.cmd); });
  $('cmd').addEventListener('submit', e => { e.preventDefault(); const v = $('cmd-i').value.trim(); if (v) { send(v); $('cmd-i').value = ''; } });

  /* ---------- sketches: saved into a folder the person picks (Chrome/Edge), else downloaded one by one ---------- */
  const FWNOTE = { uno_machine_node: 'Uno + CAN shield (Build A)', esp32_hicore: 'ESP32, one loop', esp32_hicore_rtos: 'ESP32, FreeRTOS tasks' };
  fetch('api/firmware').then(r => r.json()).then(d => {
    $('fw-l').innerHTML = Object.entries(d.sketches || {}).map(([k, files]) => `<li><b>${esc(k)}</b><span>${esc(FWNOTE[k] || '')}: ${files.length} files</span></li>`).join('');
  }).catch(() => { $('fw-l').innerHTML = ''; });
  $('fw-go').addEventListener('click', async () => {
    const m = $('fw-m');
    if (!S.pw) { m.textContent = 'Type the operator password first.'; m.className = 'msg bad'; return; }
    let dir = null;
    if (window.showDirectoryPicker) { try { dir = await showDirectoryPicker({ id: 'hicore-sketches', mode: 'readwrite', startIn: 'documents' }); } catch { return; } }
    m.textContent = 'Fetching…'; m.className = 'msg';
    const r = await fetch('api/firmware', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: S.pw }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { m.textContent = d.error || 'Not allowed'; m.className = 'msg bad'; return; }
    let n = 0;
    if (dir) {
      for (const [folder, files] of Object.entries(d.sketches)) {
        const sub = await dir.getDirectoryHandle(folder, { create: true });
        for (const [name, text] of Object.entries(files)) { const w = await (await sub.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close(); n++; }
      }
      const w = await (await dir.getFileHandle('README.md', { create: true })).createWritable(); await w.write(d.readme); await w.close();
      m.textContent = `Saved ${n} files in ${Object.keys(d.sketches).length} sketch folders, plus README.md. Open each .ino in the Arduino IDE.`; m.className = 'msg good';
    } else {
      for (const [folder, files] of Object.entries(d.sketches)) for (const [name, text] of Object.entries(files)) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; a.click(); n++;
        await new Promise(res => setTimeout(res, 250));
      }
      m.textContent = `Downloaded ${n} files. Put each sketch's files in a folder named after its .ino file.`; m.className = 'msg good';
    }
  });

  tiles(null); grade(null); counts(); hello();
  server(); setInterval(server, 60000);
  setInterval(() => { if (S.writer) sendTime(true); }, 600000);    // every 10 min: a small drift fix, applied quietly
  setInterval(flush, 10000);
})();
