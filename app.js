const $ = (s) => document.querySelector(s),
  keys = ["pump", "filter", "oil"],
  ids = ["sim-01", "sim-02", "sim-03", "mvp-01"];
const states = {
  inspection: "Inspect now",
  warning: "Plan service",
  uncertain: "Monitor",
  normal: "Healthy",
  observed:"Monitoring",
  offline: "No data",
};
const paths = {
  calendar: "M3 5h18v16H3zM3 10h18M7 3v4M17 3v4M8 14h2M14 14h2M8 17h2",
  directory: "M2 20v-2a6 6 0 0 1 12 0v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4q7 3 0 7M17 13q5 1 5 7",
  reports: "M4 3v18h17M9 16v-4M14 16V6M19 16V9",
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  machines: "M3 17h18v4H3zM5 17V7h7l3 6v4M3 7h10M15 13h6v4M8 7v6h7",
  alerts: "M5 17h14l-1.5-3V9a5.5 5.5 0 0 0-11 0v5zM10 20q2 3 4 0M12 2v1",
  predictions: "M2 17l7-7 4 4 8-9M15 5h6v6",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2",
  settings:"M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6",
  maintenance: "M4 5h16v16H4zM9 3h6v4H9zM8 12h8M8 16h5",
  sensors: "M2 12h5l3-9 4 18 3-9h5",
  normal: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
  warning: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v6m0 3v.3",
  inspection:
    "M10.3 4a2 2 0 0 1 3.4 0l8 14a2 2 0 0 1-1.7 3H4a2 2 0 0 1-1.7-3zM12 9v5m0 3v.1",
  pause: "M8 5v14M16 5v14",
  play: "M6 4l13 8-13 8z",
  refresh: "M20 10A8 8 0 1 0 19 17M20 4v6h-6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  pin: "M19 10q0 5-7 12-7-7-7-12a7 7 0 1 1 14 0M14 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
const icon = (a, w = 19) =>
  '<svg width="' +
  w +
  '" height="' +
  w +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[a] +
  '"/></svg>';
const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"),
  num = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : "—");
const title = (i) => member ? "EX-" + String(101+i) : "Machine " + String(i + 1).padStart(2, "0"),
  area = (i) => member ? Directory.locations[i] : (i % 2 ? "Kochi" : "Palakkad");
const part = {
    pump: "Hydraulic pump",
    filter: "Oil filter",
    oil: "Hydraulic oil",
  },
  fault = {
    pump: "Pump wear",
    filter: "Filter restriction",
    oil: "Oil quality or heat",
  };
const rank = (s) => Object.keys(states).indexOf(s),
  worst = (m) =>
    keys
      .map((k) => m[k]?.status)
      .filter(Boolean)
      .sort((a, b) => rank(a) - rank(b))[0] || "offline";
const tag = (s) => '<span class="tag ' + s + '">' + states[s] + "</span>";
const q = new URLSearchParams(location.search);
let local = location.protocol === "file:" || q.get("offline")==="1";
let role = location.pathname.endsWith("driver.html")
  ? "driver"
  : /developer/.test(location.pathname) ? "developer" : /mechanic/.test(location.pathname)
    ? "mechanic"
    : "owner";
if(["driver","mechanic","developer","owner"].includes(q.get("role")))role=q.get("role");
if(member)role=techView?"mechanic":"owner";
let source = member || local || q.get("preview") === "1" ? "demo" : q.get("source")==="esp"?"esp":"cloud",
  page = location.hash.slice(1).split("/")[0] || "home";
let chosen = Math.max(0, ids.indexOf(q.get("machine"))),
  site = "All sites",
  filter = "all",
  hist = -1,
  from = "",
  to = "",
  offset = 0;
let step = 12,
  paused = false,
  run = globalThis.crypto?.randomUUID?.() || String(Date.now()),
  data = [],
  generation = 0,
  last = "",
  busy = new Set(),
  issues = [],
  refreshQueued = false;
const menu = () => ({
  home: { owner: "Overview", driver: "My machine", mechanic: "Service queue", developer:"Developer" }[
    role
  ],
  ...(role === "owner" ? { machines: "Machines" } : {}),
  predictions: "Predictions",
  alerts: "Alerts",
  ...(role === "mechanic" ? { sensors: "Sensors" } : {}),
  ...(role !== "driver" ? { maintenance: member?"Bookings":"Maintenance" } : {}),
  ...(role!=="driver"?{calendar:"Calendar",reports:"Reports"}:{}),
  ...(adminView?{directory:"People"}:{}),
  ...(adminView?{sensors:"Sensors"}:{}),
  history: "History",
  ...(role==="developer"?{settings:"Settings"}:{}),
});
const all = () =>
  member ? [...member.sites] : Array.from({ length: source === "demo" ? 6 : 4 }, (_, i) => i);
const scope = () =>
  role === "driver"
    ? [chosen]
    : all().filter((i) => site === "All sites" || area(i) === site);
const current = (i) => data[i] || { status: "offline" };
const alerts = (list = scope(), include = false) =>
  list
    .flatMap((i) =>
      keys
        .filter(
          (k) => data[i]?.[k] && (include || data[i][k].status !== "normal"),
        )
        .map((k) => ({ i, k, ...data[i][k] })),
    )
    .sort(
      (a, b) =>
        rank(a.status) - rank(b.status) ||
        (a.hours ?? Infinity) - (b.hours ?? Infinity) ||
        a.score - b.score,
    );
const due = (c) =>
  c.limit || c.status === "inspection"
    ? "Inspect now"
    : c.status === "normal"
      ? "Routine checks"
      : c.status === "uncertain"
        ? "Monitor trend"
        : Number.isFinite(c.hours) && c.hours > 0
          ? "≈ " + num(c.hours) + " h"
          : "Plan service";
const stamp = () => new Date().toISOString();
function snapshot(i, m, date, id) {
  for (const k of keys)
    if (data[i]?.[k] && data[i][k].status !== m[k].status)
      reviewed.delete(alertId(i, k));
  data[i] = { ...m, date, id };
  save({ ...m, i, date, id, source });
  last = new Date().toLocaleTimeString();
}
function simulate() {
  const date = stamp();
  all().forEach((i) =>
    snapshot(
      i,
      { ...replay[i][step], run, step },
      date,
      [source, i, run, step].join("|"),
    ),
  );
  paused = step >= 32;
  updateView();
}
function normalize(x) {
  if (
    x.status === "SUCCESS" &&
    (!validHealth(x.health_index) ||
      keys.some((k) => !validHealth(x.components?.[k]?.health_index)))
  )
    throw Error(
      "Invalid health reading · " +
        [
          ...keys.filter((k) => !validHealth(x.components?.[k]?.health_index)),
          ...(!validHealth(x.health_index) ? ["overall"] : []),
        ].join(", "),
    );
  if (
    x.status !== "SUCCESS" ||
    !Number.isFinite(x.health_index) ||
    !Object.hasOwn(states, x.overall)
  )
    throw Error("Forecast unavailable");
  const m = {
    score: x.health_index,
    h: x.operating_hours,
    status: x.overall,
    run: x.run_id,
    sensor: x.latest || {},
    meta:metadata(x),timeline:x.forecast_history, reading:x.last_cloud_timestamp,
    version: x.model_version,
  };
  for (const k of keys) {
    const c = x.components?.[k];
    if (
      !c ||
      !Object.hasOwn(states, c.status) ||
      !Number.isFinite(c.health_index)
    )
      throw Error("Incomplete forecast");
    m[k] = {
      status: c.reference_limit_reached ? "inspection" : c.status,
      score: c.health_index,
      hours: c.estimated_hours_remaining,
      range: c.estimated_range_h,
      risk: c.risk_by_horizon,
      limit: c.reference_limit_reached,
      evidence:c.evidence, factors:c.model_drivers,
      drivers: (c.model_drivers || []).map((d) => d.label).slice(0, 3),
    };
  }
  if (rank(worst(m)) < rank(m.status)) m.status = worst(m);
  if(m.status==="normal"&&(m.meta.anomaly||m.meta.matches.length))m.status="uncertain";
  return m;
}
async function refresh() {
  if (source === "demo" || document.hidden) return;
  const g = generation;
  for (const [i, machine] of ids.entries()) {
    if (busy.has(i)) continue;
    busy.add(i);
    (async () => {
      try {
        const res = cloudReady||source==="esp" ? await fleet("forecast",i) : await fetch("/api/data?kind=forecast&machine=" + machine, {
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok)
          throw Error(
            res.status===403?"Device access is closed":res.status === 503
              ? "Check AWS configuration"
              : "Connection unavailable",
          );
        const x = await res.json();
        if (g !== generation) return;
        if (x.machine_id !== machine || x.simulation_only !== (source==="cloud"))
          throw Error("Unexpected response");
        if(x.offline||x.status==="UNAVAILABLE"){ data[i]=null; throw Error("Offline · See history"); }
        if(x.status==="OBSERVED"){
          data[i]={device:true,meta:metadata(x),status:x.overall,sensor:x.latest,date:x.generated_at,reading:x.timestamp,run:x.run_id};
          issues[i]="";return
        }
        if (x.status === "COLLECTING") {
          data[i] = null;
          throw Error("Collecting " + num(x.sample_count, 0) + " / "+(x.batch||21));
        }
        const m = normalize(x),
          date = new Date(x.generated_at).toISOString();
        if (data[i] && date < data[i].date)
          throw Error("Older forecast received");
        snapshot(i, m, date, ["cloud", i, m.run, date].join("|"));
        issues[i] =
          !cloudReady && Date.now() - Date.parse(date) > 60000 ? "Stale forecast" : "";
        if (res.headers.get("X-History") === "failed")
          shared = "Cloud archive unavailable. Using browser history.";
      } catch (e) {
        if (g === generation) issues[i] = e.message;
      } finally {
        if (g === generation) {
          busy.delete(i);
          updateView();
        }
      }
    })();
  }
}
async function syncHistory() {
  if(source==="demo")return;
  if(cloudReady||source==="esp")return loadArchive();
  try {
    const r = await fetch("/api/history", { cache: "no-store" });
    if (!r.ok) throw Error();
    const rows = await r.json();
    for (const x of rows) {
      try {
        const i = ids.indexOf(x.machine_id),
          date = new Date(x.generated_at).toISOString();
        if (i >= 0 && x.simulation_only === true)
          save({
            ...normalize(x),
            i,
            date,
            source: "cloud",
            id: ["cloud", i, x.run_id, date].join("|"),
          });
      } catch {}
    }
    shared = "";
    render();
  } catch {
    shared = "Browser history only";
    render();
  }
}
const select = (id, options, value) =>
  '<select aria-label="' +
  id +
  '" id="' +
  id +
  '">' +
  Object.entries(options)
    .map(
      ([v, t]) =>
        '<option value="' +
        v +
        '" ' +
        (String(value) === v ? "selected" : "") +
        ">" +
        t +
        "</option>",
    )
    .join("") +
  "</select>";
const machines = () => Object.fromEntries(all().map((i) => [i, title(i)]));
const jump = (p, label, i = "") =>
  '<button class="link" data-page="' +
  p +
  '" data-i="' +
  i +
  '">' +
  label +
  icon("arrow", 16) +
  "</button>";
const head = (title, extra = "") =>
  '<div class="row pad"><h2>' + title + "</h2>" + extra + "</div>";
const empty = (s) => '<p class="empty">' + s + "</p>";
const validHealth = (v) => Number.isFinite(v) && v >= 0 && v <= 100;
const pct = (v) => (validHealth(v) ? num(v) + "%" : "—");
const clock = (d) => new Date(d).toLocaleTimeString("en-GB", { hour12: false });
const timestamp = (d) =>
  new Date(d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }) +
  " · " +
  clock(d);
const why = new Set();
const hues = {
  normal: "var(--green)", warning: "var(--amber)", inspection: "var(--red)",
  uncertain: "var(--blue)", offline: "var(--muted)", observed:"var(--blue)",
};
function trend(i) {
  const m = current(i),
    demo = source === "demo";
  const rows = demo
    ? replay[i].slice(0, step + 1).map((r, n) => ({
        ...r,
        date: records.get([source, i, run, n].join("|"))?.date,
      }))
    : [...records.values()]
        .filter(
          (r) =>
            r.i === i && r.source === source && !r.action && r.run === m.run,
        )
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-32);
  const heading = head(
    "Component health",
    page === "home" && role === "owner"
      ? select(
          "machine",
          Object.fromEntries(scope().map((n) => [n, title(n)])),
          i,
        )
      : jump("history", "History"),
  );
  if (!rows.length || !m.date)
    return "<section>" + heading + empty("Waiting for readings") + "</section>";
  const lastIndex = rows.length - 1;
  const coord = (r) => (demo ? r.h : Date.parse(r.date));
  const duration = coord(rows[lastIndex]) - coord(rows[0]);
  const pos = (n) =>
    lastIndex === 0
      ? 100
      : duration > 0
        ? (100 * (coord(rows[n]) - coord(rows[0]))) / duration
        : (n / lastIndex) * 100;

  const lanes = keys
    .map((k, j) => {
      const bad =
        issues[i]?.startsWith("Invalid health reading") &&
        issues[i].includes(k);
      const c = m[k],
        color = bad ? hues.inspection : hues[c.status];
      const points = rows.map((r, n) => [pos(n), 100 - r[k].score]);
      const segments = points
        .map(([x, y], n) => {
          if (!n) return "";
          const [a, b] = points[n - 1],
            shade = hues[rows[n][k].status];
          return (
            '<path d="M' +
            a +
            " " +
            b +
            " L" +
            x +
            " " +
            y +
            '" stroke="' +
            shade +
            '" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-width="2"/>'
          );
        })
        .join("");
      return `<div class="lane" style="--hue:${color}"><div class="laneName"><b>${["Pump", "Filter", "Oil"][j]}</b><small>${bad ? "Invalid data" : states[c.status]}</small></div><div class="trace"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="${part[k]} health from zero to 100 percent"><polygon points="0,100 ${points.join(" ")} 100,100" fill="currentColor" opacity=".065"/>${segments}</svg><span style="top:${100 - c.score}%"></span></div><strong>${pct(c.score)}</strong></div>`;
    })
    .join("");
  const ticks = Array.from({ length: Math.min(5, rows.length) }, (_, n) =>
    Math.round((n * lastIndex) / Math.max(1, Math.min(4, lastIndex))),
  );
  const labels = ticks
    .map(
      (n) =>
        '<small style="left:' +
        pos(n) +
        '%">' +
        (demo ? num(rows[n].h) + " h" : clock(rows[n].date)) +
        "</small>",
    )
    .join("");
  const details = rows
    .map(
      (r, n) =>
        '<button class="sample" aria-label="Reading ' +
        (n + 1) +
        '" style="left:' +
        pos(n) +
        "%;width:" +
        Math.max(1, 100 / rows.length) +
        '%"><span>' +
        (r.date ? timestamp(r.date) : "Replay · " + num(r.h) + " h") +
        "<br>" +
        keys
          .map((k, j) => ["Pump", "Filter", "Oil"][j] + " " + pct(r[k].score))
          .join(" · ") +
        "</span></button>",
    )
    .join("");
  return `<section class="trend">${heading}<div class="traces">${lanes}<div class="samples">${details}</div><div class="ticks">${labels}</div></div><div class="chartFoot"><small>${demo ? "Replay captured" : "Forecast generated"} · ${timestamp(m.date)} local</small>${page === "home" ? jump("predictions", "Predictions", i) : ""}</div></section>`;
}
function summary() {
  const a = scope();
  return (
    '<section class="stats">' +
    [
      "all",
      "normal",
      "warning",
      "inspection",
      ...["uncertain", "observed", "offline"].filter((s) =>
        a.some((i) => current(i).status === s),
      ),
    ]
      .map(
        (s) =>
          '<button data-filter="' +
          s +
          '"><b class="tile ' +
          s +
          '">' +
          icon(s === "all" || s === "offline" ? "machines" : s, 22) +
          "</b><span>" +
          ({
            all: "Total machines",
            warning: "Service due",
            inspection: "Needs inspection",
          }[s] || states[s]) +
          "<strong>" +
          (s === "all" ? a : a.filter((i) => current(i).status === s)).length +
          "</strong></span></button>",
      )
      .join("") +
    "</section>"
  );
}
const reviewed = new Set();
const alertId = (i, k) =>
  [source, i, data[i].run, k, data[i][k].status].join("|");
const auditLog=new Map();
const acknowledged = (x) => reviewed.has(alertId(x.i, x.k)) || ([...auditLog.values()].some(r=>r.ref===alertId(x.i,x.k)));
async function reviewAlert(ack,event){
 const [j,k]=ack.split('-'),m=data[j];
 if(!event&&m?.[k]){
  event={id:'review-'+crypto.randomUUID(),ref:alertId(+j,k),source,i:+j,k,h:m.h,score:m.score,action:'reviewed',date:stamp()};
  for(const key of keys)if(m[key]){
   const {status,score,hours,limit,risk}=m[key];event[key]={status,score,hours,limit,risk};
  }
 }
 if(!event||source!==event.source)return;
 if(needsStaff()&&role!=='driver')return staff.connect();
 if(!sharedWork()||role==='driver'){save(event);render();return}
 try{
  const response=await fleet('job',event.i,{source,machine:event.i,id:event.id,task:'Alert review',prediction:JSON.stringify(event),photos:[]});
  if(!response.ok)throw Error();
  if(event.source===source)auditLog.set(event.id,event);
  render();
 }catch{alert('Review could not be saved. Check your connection and retry.')}
}
function queue(short = false) {
  const a = alerts();
  const signals=scope().filter(hasSignal).length;
  return (
    "<section>" +
    head(
      short ? "Service priority" : "Component alerts",
      short
        ? jump("alerts", "View all")
        : "<small>" + (a.length+signals) + " active</small>",
    ) +
    intelligence(scope()) + (a.length
      ? a
          .slice(0, short ? 3 : Infinity)
          .map(
            (x) =>
              '<div class="item"><b class="tile ' +
              x.status +
              '">' +
              icon(x.status === "inspection" ? "inspection" : "warning") +
              '</b><button class="name" data-page="predictions" data-i="' +
              x.i +
              '">' +
              title(x.i) +
              "<small>" +
              fault[x.k] +
              '</small></button><strong class="due ' +
              x.status +
              '">' +
              due(x) +
              "</strong>" +
              (!short
                ? '<button data-ack="' +
                  x.i +
                  "-" +
                  x.k +
                  '" ' +
                  (acknowledged(x) ? "disabled>Reviewed" : ">Review") +
                  "</button>"
                : "") +
              "</div>",
          )
          .join("")
      : signals?"":empty(
          scope().every((i) => data[i])
            ? "No active alerts"
            : "Waiting for forecasts",
        )) +
    "</section>"
  );
}
const digger =
  '<svg width="52" height="36" viewBox="0 0 76 50"><path fill="#252e36" d="M8 35h31a7 7 0 0 1 0 14H8a7 7 0 0 1 0-14"/><path stroke="#7f858b" stroke-width="6" stroke-linecap="round" d="M9 42h29"/><path fill="#ffb622" stroke="#9e6010" d="M28 31L44 3l5-1 17 25-3 2L47 10 37 33z"/><path stroke="#333c44" stroke-width="2" d="M31 22L43 3m7 0 13 16"/><path fill="#303b45" d="M17 12h13l6 15v9H14zM62 25l5-1 5 14-5 6H55l8-7z"/><path fill="#a5cada" d="M21 15h7l4 10H21z"/><path fill="#ffb619" d="M3 20h16v8h19v6H2z"/><path d="M4 23h11v4H4z" fill="#34383d"/></svg>';
function gauge(m, key) {
  const ok = validHealth(m.score),
    value = ok ? m.score : 0;
  const color = hues[m.status] || hues.offline;
  return `<span class="dial" style="--dial:${color}" role="img" aria-label="Current health ${ok ? pct(value) : "unavailable"}">
 <svg viewBox="0 0 80 80" aria-hidden="true" fill="none" stroke-width="6">
 <circle cx="40" cy="40" r="36" stroke="${ok && value === 0 ? "#f7d6d4" : "#e8edf0"}"/>
 ${ok ? `<circle data-dial="${source}-${key}" cx="40" cy="40" r="36" stroke="currentColor" transform="rotate(-90 40 40)" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="${100 - value}"/>` : ""}
 </svg><span>${pct(m.score)}</span></span>`;
}
function animateDials(previous) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const arc of document.querySelectorAll("[data-dial]")) {
    const start = previous.get(arc.dataset.dial) ?? 100,
      end = Number(arc.getAttribute("stroke-dashoffset"));
    if (Math.abs(start - end) > 0.001 && arc.animate)
      arc.animate(
        [{ strokeDashoffset: start + "px" }, { strokeDashoffset: end + "px" }],
        { duration: 680, easing: "cubic-bezier(.2,.7,.25,1)" },
      );
  }
}
function attention() {
  const ids = scope().sort(priority);
  const i = ids.find(n => alerts([n]).length || hasSignal(n));
  if (i === undefined) {
    if (!ids.length || ids.some(n => data[n])) return "";
    return '<section class="focus18"><b>'+(ids.every(i=>issues[i]?.startsWith("Offline"))?'Fleet offline':'Waiting for fleet readings')+'</b>' +
      '<div class="offlineLinks">'+jump("history","Open history")+'<a href="data.html#'+(source==='esp'?'esp':'fleet')+'">Check telemetry</a></div></section>';
  }
  const first = alerts([i])[0];
  const message = first ? part[first.k] + " · " + due(first) : "Review unusual sensor pattern";
  return '<section class="focus18"><div><small>Top priority</small><b>' +
    title(i) + ' · ' + area(i) + '</b></div><span>' + message + '</span>' +
    jump(first ? "predictions" : "alerts",first ? "View prediction" : "Review alert",i) + '</section>';
}
function table() {
  const a = scope().sort(priority).filter(
    (i) => filter === "all" || current(i).status === filter,
  );
  return (
    "<section>" +
    head(
      "Machine status",
      select("status", { all: "All statuses", ...states }, filter),
    ) +
    '<div class="grid labels"><span>Machine</span><span>Site</span><span>Health score</span><span>Priority</span><span>Service estimate</span><span>Status</span></div>' +
    (a
      .map((i) => {
        const m = current(i),
          x = alerts([i])[0];
        return (
          '<button class="grid machine" data-page="' + (m.status==="offline"?"history":"predictions") + '" data-i="' +
          i +
          '"><b>' +
          digger +
          '<span>'+title(i)+'<small>'+(member?Directory.company(i):ids[i]&&source!=="demo"?ids[i]:"")+'</small></span>' +
          "</b><span>" +
          area(i) +
          '</span><span class="health">' +
          gauge(m, "row-" + i) +
          "</span><span>" +
          (x ? part[x.k] : hasSignal(i)?"Pattern alert":"—") +
          "</span><span>" +
          (x ? due(x) : hasSignal(i)?"Review pattern":m.device?"Sensors only":data[i] ? "Routine checks" : "View history") +
          "</span><span>" +
          tag(m.status) +
          "</span><span>›</span></button>"
        );
      })
      .join("") || empty("No machines match this filter")) +
    "</section>"
  );
}
function explanation(c,m){
 const s=m.sensor||{};
 const diff=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a-b:null;
 const fields=[...references,["Pressure rise","rise",200,"bar",2]];
 const values={...s,delta:diff(s.filter_inlet_pressure_bar_g,s.filter_outlet_pressure_bar_g),
  rise:diff(s.pump_outlet_pressure_bar_g,s.pump_inlet_pressure_bar_g)};
 const order={pump:[2,3,11,1,6],filter:[10,8,9,1,0],oil:[5,0,4]};
 const reason={
  pump:"Higher case drain can indicate internal leakage. Check delivery flow and pressure at the same load.",
  filter:"A larger pressure drop across the filter at similar flow and temperature can indicate a restriction.",
  oil:"More particles can indicate contamination or wear. Oil temperature and level help interpret the sample."
 };
 const drivers=(c.drivers||[]).map(x=>/wear trend/i.test(x)?'rate of wear':/mean wear/i.test(x)?'average wear':/wear estimate/i.test(x)?'estimated wear':/operating hours/i.test(x)?'operating hours':/window length/i.test(x)?'batch duration':null).filter(Boolean);
 const basis=drivers.length&&c.status!=='normal'?'<p>Risk rose with '+drivers.slice(0,2).join(' and ')+'.</p>':'';
 const rows=order[c.k].map(i=>{
  const [name,key,base,u,d]=fields[i],v=values[key],ok=Number.isFinite(v);
  const change=ok&&base>0?Math.round(100*(v/base-1)):null;
  const label=change===null?'':change===0?'Near normal':Math.abs(change)+'% '+(change>0?'above':'below');
  const fmt=x=>num(x,d)+' '+u;
  return '<tr><th scope="row">'+(key==='delta'?'Pressure drop':name)+
   (label?'<small>'+label+'</small><div class="refBar"><i style="width:'+Math.max(0,Math.min(100,(100+change)/3))+'%"></i></div>':'')+
   '</th><td>'+(ok?fmt(v):'—')+'</td><td>'+fmt(base)+'</td></tr>';
 }).join('');
 return '<div class="reason comparison '+c.status+'"><b>'+(c.status==='normal'?'No active alert':fault[c.k])+
  '</b><p>'+reason[c.k]+'</p>'+basis+'<table><thead><tr><th>Parameter</th><th>Now</th><th>Normal</th></tr></thead><tbody>'+rows+
  '</tbody></table><small>Last reading in the prediction batch. The tick marks the healthy reference at fixed load.</small></div>';
}

// Keep compact scores, never the raw sensor arrays, while browsing archive pages.
let batchZoom=false;
const healthCache=new Map();
async function fetchHealth(i,cache){
 const g=generation;
 cache.busy=true;cache.error=false;
 try{
  for(let j=0;j<4;j++){
   if(g!==generation||chosen!==i||page!=='predictions')break;
   const res=await fleet('history',i,null,cache.cursor);
   if(!res.ok)throw Error();
   const p=await res.json();
   if(g!==generation)return;
   for(const x of p.items){
    if(x.machine_id!==ids[i]||x.status!=='SUCCESS'||!validHealth(x.health_index))continue;
    cache.rows.set(x.generated_at,{date:x.generated_at,score:x.health_index,run:x.run_id,h:x.operating_hours});
   }
   cache.cursor=p.cursor;
   if(!cache.cursor||Date.parse(p.items.at(-1)?.generated_at)<Date.now()-30*86400000){cache.cursor='';break}
  }
 }catch{cache.error=true}
 finally{
  cache.busy=false;
  if(g===generation&&chosen===i&&page==='predictions')render();
 }
}
function healthChart(m){
 const demo=source==='demo',day=86400000,now=new Date();
 const ordinal=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/day;
 let cache=healthCache.get(chosen);
 if(!demo&&cloudReady&&!cache&&page==='predictions'){
  cache={rows:new Map(),cursor:''};healthCache.set(chosen,cache);fetchHealth(chosen,cache);
 }
 const rows=new Map(cache?.rows);
 if(!demo)for(const r of records.values()){
  if(r.i===chosen&&r.source===source&&!r.action&&validHealth(r.score))rows.set(r.date,r);
 }
 if(m&&!demo)rows.set(m.date,m);
 const sorted=[...rows.values()].filter(r=>Number.isFinite(Date.parse(r.date))).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
 const daily=new Map();
 for(const r of sorted){
  const d=ordinal(new Date(r.date))-ordinal(now);
  if(d>=-29&&d<=0)daily.set(d,r);
 }
 // Forecast in operating hours, without mixing simulation restarts.
 const history=new Map();
 if(m){
  if(demo)for(const r of replay[chosen].slice(0,step+1))history.set(r.h,r.score);
  else{
   for(const r of sorted)if(r.run===m.run&&Number.isFinite(r.h)&&r.h<=m.h)history.set(r.h,r.score);
   for(const r of m.timeline||[]){
    const scores=keys.map(k=>r[k+'_health']);
    if(scores.every(validHealth)&&Number.isFinite(r.operating_hours)&&r.operating_hours<=m.h)
     history.set(r.operating_hours,Math.min(...scores));
   }
  }
  history.set(m.h,m.score);
 }
 const series=[...history].sort((a,b)=>a[0]-b[0]),recent=series.slice(-6);
 const zoom=batchZoom&&series.length>1;
 const points=demo||zoom?series.map(([h,score])=>[(h-m.h)/cfg.daily,{score}]).filter(([d])=>d>=-29):[...daily];
 const more=cache?.busy?'Loading batches…':cache?.error||cache?.cursor?'<button class="link" data-health-more="1">'+(cache.error?'Retry history':'Load older batches')+'</button>':'';
 const toggle=series.length>1?'<button class="link" data-zoom-health="1">'+(zoom?'Show 30 days':'View batches')+'</button>':'';
 const heading=head(zoom?'Machine health · Recent batches':'Machine health · 30 days','<div class="row">'+more+toggle+'</div>');
 if(!points.length)return '<section>'+heading+empty('No saved health scores in the last 30 days')+'</section>';
 const small=window.innerWidth<700,w=small?360:950,left=32,right=w-14,top=22,bottom=203;
 const span=zoom?Math.max(.1,-points[0][0]):29;
 const X=d=>left+(d<0?d/span*.75:d/28)*(right-left)+.75*(right-left),Y=v=>bottom-v*(bottom-top)/100;
 const text=(x,y,str,anchor='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'">'+str+'</text>';
 const line=(x,y,u,v,style)=>'<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" '+style+'/>';
 const date=d=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+d).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
 let svg='';
 for(const [hi,lo,color] of [[100,70,'#eaf7f1'],[70,40,'#fff5df'],[40,0,'#fff0ef']])
  svg+='<rect x="'+left+'" width="'+(right-left)+'" y="'+Y(hi)+'" height="'+(Y(lo)-Y(hi))+'" fill="'+color+'"/>';
 for(const v of [100,70,40,20,0])svg+=text(left-5,Y(v)+4,v,'end')+line(left,Y(v),right,Y(v),v===20?'stroke="#cb7777" stroke-dasharray="4 4"':'stroke="#192732" opacity=".09"');
 for(const d of zoom?[-span,-span/2,7]:small?[-29,-15,7]:[-29,-22,-15,-8,7])svg+=text(X(d),222,d===7?'+7 days':zoom?num(d*cfg.daily)+' h':demo?d+'d':date(d),d===7?'end':d===-span?'start':'middle');
 svg+=line(X(0),top,X(0),bottom,'stroke="#556473" stroke-dasharray="3 3"')+text(X(0),14,zoom&&!demo&&issues[chosen]?'Last batch':'Today');
 let prev;
 for(const [d,r] of points){
  if(prev&&(demo||zoom||d-prev[0]===1))svg+=line(X(prev[0]),Y(prev[1].score),X(d),Y(r.score),'stroke="#183a36" stroke-width="2.5"');
  svg+='<circle cx="'+X(d)+'" cy="'+Y(r.score)+'" r="'+(d===0?4:2.5)+'" fill="#183a36"><title>'+(demo||zoom?num(-d*cfg.daily)+' h ago':date(d))+' · '+pct(r.score)+'</title></circle>';
  prev=[d,r];
 }
 let note=m?'Waiting for three batches in this run':'Last saved scores · Forecast paused';
 const fresh=m&&(demo||ordinal(new Date(m.date))===ordinal(now))&&!issues[chosen]&&prev[0]===0&&prev[1].score===m.score;
 if(m&&!fresh)note='Showing saved batches · Forecast paused';
 if(fresh&&recent.length>=3){
  const avg=recent.reduce((a,r)=>a+r[0],0)/recent.length;
  const rate=recent.reduce((a,[h,v])=>a+(h-avg)*v,0)/recent.reduce((a,[h])=>a+(h-avg)**2,0)*cfg.daily;
  const end=rate<0?Math.min(7,-m.score/rate):rate>0?Math.min(7,(100-m.score)/rate):7;
  const score=Math.max(0,Math.min(100,m.score+rate*end));
  svg+=line(X(0),Y(m.score),X(end),Y(score),'stroke="#203d42" stroke-width="2.5" stroke-dasharray="5 4"');
  if(end<7)svg+=line(X(end),Y(score),X(7),Y(score),'stroke="#203d42" stroke-width="2" stroke-dasharray="5 4"');
  note='7-day estimate '+pct(score)+' · '+recent.length+' recent batches at '+cfg.daily+' h/day';
 }
 if(fresh){
  const c=alerts([chosen],true)[0];
  if(c?.status==='inspection'||c?.limit)note+=' · Inspect now';
  else if(c?.status==='warning'&&c.range?.length===2&&c.range.every(Number.isFinite)&&c.range[1]>=c.range[0]&&c.range[0]>=0){
   const [a,b]=c.range.map(v=>v/cfg.daily);
   if(a<=7)svg+=line(X(a),bottom-3,X(Math.min(7,b)),bottom-3,'stroke="#b62435" stroke-width="6" stroke-linecap="round"');
   note+=' · '+part[c.k]+' service window '+num(a)+'–'+num(b)+' days';
  }
 }
 return '<section class="health26">'+heading+'<div class="chartBody"><div class="healthKey"><b>'+(zoom?'Batch · operating hours':demo?'Simulation · workdays':'Last batch per day')+'</b><b>Projected</b><b>Service window</b></div><svg role="img" aria-label="Machine health in percent. '+esc(note)+'" viewBox="0 0 '+w+' 232">'+svg+'</svg><div class="healthBands"><span>70–100% High</span><span>40–70% Moderate</span><span>Below 40% Low</span></div><p>'+esc(note)+'</p></div></section>';
}
function inspectionFor(m,k){
 const list=jobs.filter(j=>visibleJob(j)&&j.source===source&&j.machine===chosen&&j.component===(part[k]||'General'));
 return list.find(j=>!j.completed)||list.find(j=>j.completed&&(
   (m?.meta?.record&&j.batchRef===m.meta.record)||
   (m?.date&&Date.parse(j.completed)>=Date.parse(m.date))));
}
function machineActions(m){
 if(!['owner','mechanic'].includes(role))return '';
 const owner=role==='owner'&&!adminView,issue=issues[chosen]||'';
 const card=(state,action,button='')=>'<section class="machineActions"><div><h2>What to do</h2><small>'+
  esc(title(chosen)+' · '+state)+'</small><p>'+esc(action)+'</p></div>'+button+'</section>';
 const history=jump('history','View history',chosen);
 if(!m||issue){
  if(!issue||issue.startsWith('Collecting'))return card(issue||'Waiting for readings',m?.device||source==='esp'?'Wait for the next sensor batch.':'Wait for the first complete batch. The forecast will appear automatically.');
  if(issue.startsWith('Offline')||issue.startsWith('Stale'))return card('No recent readings',owner?
   'Ask the operator whether the machine is running. If it is, tell the maintainer that readings have stopped.':
   'Check the last reading in History, then verify the machine’s data connection.',history);
  return card('Forecast unavailable','Refresh the dashboard before making a service decision.',history);
 }
 const focus=m.device?null:alerts([chosen])[0],urgent=focus?.limit||focus?.status==='inspection';
 const plan=focus?.status==='warning',signal=hasSignal(chosen);
 const open=jobs.filter(j=>visibleJob(j)&&j.source===source&&j.machine===chosen&&!j.completed)
  .sort((a,b)=>Number(overdue(b))-Number(overdue(a))||jobRank(a)-jobRank(b));
 const job=(focus||signal?inspectionFor(m,focus?.k):null)||(!urgent&&!plan?open[0]:null);
 const name=job?.component||part[focus?.k]||'General';
 const k=keys.find(key=>part[key]===name);
 const check={
  pump:'Compare case drain and delivery flow at the same load.',
  filter:'Compare filter pressure drop at the same flow and oil temperature.',
  oil:'Check the particle count and oil temperature against the last healthy batch.'
 }[k]||'Compare the unusual readings with the last similar batch.';
 const label=k?name+' · ':'';
 if(workIssue==='Opening records…'&&(job||plan||urgent))return card(label+'Checking jobs','Checking for an existing inspection…');
 if(workIssue&&(job||plan||urgent)){
  return card(label+(urgent?'Inspect now':'Job status unavailable'),urgent?
   (owner?'Contact the maintainer now to confirm an immediate inspection.':'Confirm who can inspect the machine now.'):
   'Check Maintenance for an existing job before booking another inspection.',jump('maintenance','Check jobs',chosen));
 }
 if(job){
  const view=text=>'<button data-work="'+esc(job.id)+'">'+text+'</button>';
  if(job.completed)return card(label+'Inspection completed',owner?'Review the inspection findings before requesting more work.':
   'Compare the next batch with the inspection findings.',view('View report'));
  if(overdue(job))return card(label+'Inspection overdue',owner?
   'Contact '+(job.tech||'the maintainer')+' now to confirm whether the inspection took place.':
   'Record the result if the inspection is done. Otherwise, set a new time'+(urgent?' for immediate inspection.':'.'),view(owner?'View job':'Update job'));
  if(pendingJob(job))return card(label+(owner?'Request sent':'Awaiting assignment'),owner?
   (urgent?'Call the maintainer now to prioritise this request.':'Wait for the maintainer to confirm a time.'):
   (urgent?'Assign a technician to inspect this machine now.':'Assign a technician and confirm the inspection time.'),view(owner?'View request':'Assign & schedule'));
  const time=workDate(job.dueAt);
  if(urgent)return card(label+'Inspect now',owner?'Ask the maintainer to bring forward the inspection booked for '+time+'.':
   'Contact '+(job.tech||'the technician')+' to move the '+time+' inspection to now.',view(owner?'View job':'Update job'));
  return card(label+'Booked for '+time,owner?'Reserve the machine for the scheduled inspection.':
   (!job.tech?'Assign a technician to this inspection.':check),view(owner?'View job':'Update job'));
 }
 if(urgent||plan){
  const timing=urgent?'now':Number.isFinite(focus.hours)&&focus.hours>0?'soon. Service is estimated in about '+Math.max(1,Math.round(focus.hours))+' operating hours':'at the next available service slot';
  const action=owner?'Ask the maintainer to inspect the '+name.toLowerCase()+' '+timing+'.':
   (urgent?'Arrange an immediate inspection. ':'Book a check '+timing+'. ')+check;
  return card(label+(urgent?'Inspect now':'Plan service'),action,
   '<button class="primaryWork" data-work="new" data-component="'+focus.k+'">'+(owner?(member?'Book a mechanic':'Request inspection'):'Schedule inspection')+'</button>');
 }
 if(focus||signal||m.status==='uncertain')return card(label+'Monitor',owner?
  'Review the next batch. If the alert repeats, ask the maintainer to check it.':check,
  owner?history:jump('sensors','View sensors',chosen));
 if(m.device)return card('Sensor monitoring',owner?'No sensor change flagged. Keep the regular service schedule.':
  'Check the latest sensor readings at the next routine inspection.');
 return card('Healthy',owner?'No extra inspection needed. Keep the regular service schedule.':
  'No fault flagged. Continue routine checks.');
}
function componentAction(c,m){
 if(issues[chosen]||c.status==='normal'||c.status==='uncertain')return '';
 const job=inspectionFor(m,c.k);
 if(job)return '<button data-work="'+esc(job.id)+'">'+(job.completed?'View report':role==='owner'?'View request':pendingJob(job)?'Assign & schedule':'Update job')+'</button>';
 if(workIssue)return '';
 return '<button data-work="new" data-component="'+c.k+'">'+(role==='owner'&&!adminView?(member?'Book a mechanic':'Request inspection'):'Schedule inspection')+'</button>';
}
function prediction() {
  const m = data[chosen];
  if(m?.device)return intelligence([chosen])+machineActions(m)+empty("ESP32 · Sensor trends only. Hydraulic service timing requires validated field models.")+(role==='developer'?'<button class="primaryWork" data-work="new">Schedule inspection</button>':'');
  if (!m) return machineActions(m)+(source==='cloud'&&page==='predictions'?healthChart(null):'')+'<section>'+empty("Waiting for a complete forecast for " + title(chosen))+'<div class="workbar">'+jump('history','View history',chosen)+'</div></section>';
  const driver = role === "driver";
  return (
    intelligence([chosen])+"<section>" +
    head(title(chosen) + " · " + area(chosen), tag(m.status)) +
    '<div class="meta machineScore">' +
    gauge(m, "main-" + chosen) +
    "<div><strong>Current machine health</strong>Meter " +
    num(m.h) +
    " h &nbsp; · &nbsp; " +
    timestamp(m.date) +
    " local" +
    " " +
    esc(m.version) +
    '</div></div></section>'+machineActions(m)+'<div class="cards">' +
    alerts([chosen], true)
      .map((c) => {
        const range = c.range,
          valid =
            Array.isArray(range) &&
            range.length === 2 &&
            range.every(Number.isFinite) &&
            range[0] >= 0 &&
            range[0] <= range[1] &&
            !c.limit &&
            c.status === "warning";
        const action =
          c.status === "normal"
            ? "Continue scheduled checks."
            : driver
              ? c.status === "inspection"
                ? "Report to maintenance now."
                : "Notify maintenance about possible " +
                  fault[c.k].toLowerCase() +
                  "."
              : {
                  pump: "Compare drain and delivery flow at equal load.",
                  oil: "Check cooling and sample the oil.",
                  filter: "Verify filter pressure drop and indicator.",
                }[c.k];
        return (
          '<section class="forecast"><div class="row"><h2>' +
          part[c.k] +
          "</h2>" +
          tag(c.status) +
          '</div><div class="componentScore">' +
          gauge(c, "part-" + chosen + "-" + c.k) +
          "<small>Current health</small></div>" +
          '<div class="switcher">' +
          ["Prediction", "Why?"]
            .map(
              (label, n) =>
                '<button id="tab-' +
                c.k +
                n +
                '" data-explain="' +
                c.k +
                '" data-why="' +
                n +
                '" aria-pressed="' +
                (why.has(c.k) === !!n) +
                '">' +
                icon(n ? "sensors" : "predictions", 16) +
                label +
                "</button>",
            )
            .join("") +
          "</div>" +
          (why.has(c.k)
            ? explanation(c, m)
            : "<h3>" +
              due(c) +
              "</h3><small>" +
              (c.limit
                ? "Reference limit reached"
                : valid
                  ? "Estimated range " +
                    num(range[0]) +
                    "–" +
                    num(range[1]) +
                    " h"
                  : c.status === "warning"
                    ? "Estimated operating hours left"
                    : c.status === "normal"
                      ? "No service window flagged"
                      : "Estimate unavailable") +
              "</small><p>" +
              action +
              "</p>" +
              (!driver
                ? "<hr><b>Risk by operating hours</b>" +
                  [10, 25, 50, 100]
                    .map((t) => {
                      const v = c.risk?.[t],
                        ok = Number.isFinite(v) && v >= 0 && v <= 1;
                      return (
                        '<div class="risk">' +
                        t +
                        ' h <progress style="--risk:hsl(' +
                        (ok ? 155 * (1 - v) : 0) +
                        ' 75% 38%)" max="1" value="' +
                        (ok ? v : 0) +
                        '"></progress>' +
                        (ok ? num(v * 100) + "%" : "—") +
                        "</div>"
                      );
                    })
                    .join("")
                : "")) +
          outlook(c,m,driver) + "</section>"
        );
      })
      .join("") +
    "</div>" +
    (!driver ? healthChart(m)+trend(chosen) : "")
  );
}
let logFilter="all",historyTab="timeline";
const logKinds={all:"All events",attention:"Needs attention",normal:"Healthy",reviewed:"Reviewed alerts"};
function keepEvent(r){
 if(logFilter==="all")return true;
 if(r.action)return logFilter==="reviewed";
 return logFilter==="attention"?["inspection","warning","uncertain"].includes(r.status):logFilter===r.status;
}
function datedRows(items,dateOf,renderRow){
 let previous="";
 return items.map((x,n)=>{
   const d=new Date(dateOf(x));
   const day=d.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short",year:"numeric"});
   const label=day===previous?"":'<div class="day21">'+day+'</div>';
   previous=day;
   return label+renderRow(x,d.toLocaleTimeString("en-GB"),n);
 }).join("");
}
function historyRow(r,time){
 const review=!!r.action;
 const component=keys.filter(k=>r[k]&&r[k].status!=="normal").sort((a,b)=>rank(r[a].status)-rank(r[b].status))[0];
 const event=review?esc(part[r.k]||r.k):component?part[component]:r.meta?.anomaly?"Pattern alert":"Health check";
 const view=keys.some(k=>r[k])?'<button class="link" data-extra="snapshot" data-record="'+esc(String(r.id))+'" aria-label="View forecast for '+title(r.i)+' at '+time+'">Forecast '+icon("arrow",14)+'</button>':'';
 return '<div class="line21"><div><b>'+title(r.i)+'</b><small>'+time+'</small></div><span>'+event+'</span><span class="meter21">'+(Number.isFinite(r.h)?num(r.h)+' h':'—')+'</span><b class="score21">'+(review?'':pct(r.score))+'</b><div>'+(review?'<span class="reviewed21">Reviewed</span>':tag(r.status))+'</div><div>'+view+'</div></div>';
}
function filtered() {
  const start = from ? +new Date(from + "T00:00:00") : -Infinity,
    end = to ? +new Date(to + "T23:59:59.999") : Infinity;
  return [...records.values(),...auditLog.values()]
    .filter(
      (r) =>
        r.source === source && all().includes(r.i) && keepEvent(r) &&
        (role === "driver" ? chosen === r.i : hist === -1 || hist === r.i) &&
        Date.parse(r.date) >= start &&
        Date.parse(r.date) <= end,
    )
    .sort((a, b) => Date.parse(b.date)-Date.parse(a.date));
}
function historyPage() {
  if(source==="esp"&&role==="driver")return empty("Device history is available to maintainers.");
  const tabsList=source==="esp"?["batches"]:["timeline"];
  if(role!=="driver"){
   if(source==="cloud"&&cloudReady)tabsList.push("batches");
   tabsList.push("service");
  }
  const active=tabsList.includes(historyTab)?historyTab:tabsList[0];
  const tabs=tabsList.length===1?"":'<div class="tabs21">'+tabsList.map(t=>'<button data-tab="'+t+'" aria-pressed="'+(active===t)+'">'+({timeline:'Timeline',batches:'Saved batches',service:'Maintenance'})[t]+'</button>').join("")+'</div>';
  if(active==="batches")return tabs+archivePanel();
  if(active==="service")return tabs+maintenance(true);
  const rows = filtered();
  offset = Math.min(offset, 30 * Math.floor(Math.max(0, rows.length - 1) / 30));
  return (
    tabs + '<section class="timeline21">'+head("Machine timeline",'<button id="resetLog" class="link">Clear filters</button>')+'<div class="row pad filters">' +
    (role === "driver"
      ? ""
      : select(
          "historyMachine",
          { "-1": "All machines", ...machines() },
          hist,
        )) +
    select("eventKind",logKinds,logFilter)+
    '<label>From <input id="from" type="date" value="' +
    from +
    '"></label><label>To <input id="to" type="date" value="' +
    to +
    '"></label><button class="primary" id="pdf" ' +
    (!rows.length ? "disabled" : "") +
    ">" +
    icon("download") +
    'Export PDF</button></div><div class="meta">' +
    rows.length +
    " records · " +
    (source === "demo"
      ? "Simulation · Local forecasts"
      : shared || "AWS simulation · Local and shared records") +
    (sharedWork()?" · Shared reviews":"")+" · Local time</div>" +
    (rows.length?'<div class="line21 headings21"><span>Machine / time</span><span>Event</span><span>Meter</span><span>Health</span><span>Status</span><span>Details</span></div>':'')+
    datedRows(rows.slice(offset,offset+30),r=>r.date,historyRow)+
    (!rows.length
      ? empty(
          from && to && from > to
            ? "End date must follow start date"
            : "No matching history",
        )
      : "") +
    '<div class="row pad"><button id="prev" ' +
    (!offset ? "disabled" : "") +
    ">Previous</button>Page " +
    (1 + offset / 30) + " of " + Math.max(1,Math.ceil(rows.length/30)) +
    '<button id="next" ' +
    (offset + 30 >= rows.length ? "disabled" : "") +
    ">Next</button></div></section>"
  );
}
function updateView() {
  if (document.activeElement.matches("main select,main input")) {
    refreshQueued = true;
    return;
  }
  render();
}
document.addEventListener("focusout", () => {
  if (refreshQueued) setTimeout(updateView, 20);
});
function render() {
  refreshQueued = false;
  const pages = menu();
  if (!Object.hasOwn(pages, page)) page = "home";
  const focused = document.activeElement.id;
  const count = alerts().length+scope().filter(hasSignal).length;
  $("#role").value = role;
  $("#source").value = source;
  $("#avatar").textContent = { owner: "FO", driver: "DR", mechanic: "MT",developer:"DV" }[
    role
  ];
  $("#crumb").innerHTML =
    "HICORE &nbsp; / &nbsp; <b>" + pages[page] + "</b>";
  $("#bell").innerHTML = icon("alerts", 21) + (count ? "<i></i>" : "");
  $("nav").innerHTML = Object.entries(pages)
    .map(
      ([k, v]) =>
        '<button '+(page===k?'aria-current="page" ':'')+'class="' +
        (page === k ? "active" : "") +
        '" data-page="' +
        k +
        '">' +
        icon(k) +
        v +
        (k === "alerts" && count ? "<em>" + count + "</em>" : "") +
        "</button>",
    )
    .join("");
  if(role==="developer"||role==="mechanic"||adminView) $("nav").innerHTML+='<button data-review="1">'+icon("predictions")+'Model review</button>';
  $("#connection").textContent =
    (source === "demo" ? (paused ? "Paused" : "Playing") : source==="esp"?"ESP32":"AWS fleet") +
    (last ? " · " + last : "");
  $("h1").textContent =
    page === "home" && role === "owner" ? "Fleet overview" : pages[page];
  const single = (role==="mechanic"&&page==="home") || role === "driver" || ["predictions", "sensors"].includes(page);
  $("#tools").innerHTML =
    (single
      ? select("machine", machines(), chosen)
      : page === "history"
        ? ""
        : select(
            "site",
            siteOptions(),
            site,
          )) +
    '<button id="refresh">' +
    icon(
      source !== "demo" || step === 32 ? "refresh" : paused ? "play" : "pause",
      16,
    ) +
    (source !== "demo"
      ? "Refresh"
      : step === 32
        ? "Replay"
        : paused
          ? "Resume"
          : "Pause") +
    '</button><small class="live">' +
    (source === "demo" ? "Simulation" : source==="esp"?"ESP32":"AWS fleet") +
    "</small>";
  const offline = source!=="demo" && scope().every(i=>issues[i]?.startsWith("Offline"));
  $("#error").textContent = [
    storageError,
    ...(source !== "demo" && !["maintenance","history","settings","reports","calendar"].includes(page) && role!=="developer"
      ? offline&&!single ? ["All machines in this view are offline. Saved batches are available in History."] : (single ? [chosen] : scope())
          .filter((i) => issues[i])
          .map(
            (i) =>
              title(i) + " · " + issues[i] + (data[i] ? " (last known)" : ""),
          )
      : []),
  ]
    .filter(Boolean)
    .join(" / ");
  const previous = new Map(
    Array.from(document.querySelectorAll("[data-dial]"), (a) => [
      a.dataset.dial,
      parseFloat(getComputedStyle(a).strokeDashoffset),
    ]),
  );
  $("#content").innerHTML = {
    home: () =>
      role === "owner"
        ? summary() + attention() + table() +
          '<div class="split">' +
          trend(chosen) +
          queue(true) +
          "</div>"
        : role === "driver"
          ? prediction()
          : role==="developer"?settingsPage():inbox()+(member?agenda():"")+sensors() + queue() + table(),
    calendar:calendarPage, reports:reportsPage, directory:listDirectory,
    machines: table,
    alerts: queue,
    predictions: prediction,
    sensors, maintenance, settings:settingsPage,
    history: historyPage,
  }[page]();
  setupHeader();
  if(role==="developer" && ["home","settings"].includes(page)) $("#tools").innerHTML="";
  animateDials(previous);
  if ($("#readings") && !feed.has(chosen)) tickSensors();
  if (
    focused &&
    !["machine", "site", "historyMachine", "status", "from", "to"].includes(
      focused,
    )
  )
    document.getElementById(focused)?.focus({ preventScroll: true });
}
function changePage(p) {
  page = p;
  offset = 0;
  filter = "all";
  document.body.classList.remove("open");
  if (p === "directory" || p === "sensors" || p === "predictions") site="All sites";
  if (p === "history") {archiveMachine=Math.min(chosen,3);syncHistory();}
  if(["predictions","maintenance","alerts","history","calendar","reports","directory"].includes(p)||(p==="home"&&role==="mechanic"))syncWork();
  window.scrollTo(0, 0);
}
function start() {
  healthCache.clear();
  batchZoom=false;
  generation++;
  feed.clear(); archive=[];arcCursor="";archiveMessage="";
  busy = new Set();
  data = [];
  issues = [];
  last = "";
  chosen = all().includes(chosen)?chosen:all()[0];
  hist = -1;historyTab="timeline";logFilter="all";
  offset = 0;
  site = "All sites";
  filter = "all";
  if (source === "demo"){
    jobs=withExamples(localJobs.filter(j=>j.source==="demo"));
    simulate();syncWork();
  }
  else {
    shared = "Browser history only";
    render();
    refresh();
    syncHistory();syncWork();
  }
}
document.onchange = (e) => {
  if(e.target.closest("dialog"))return;
  const v = e.target.value;
  switch (e.target.id) {
    case "archiveMachine": archiveMachine=+v;loadArchive();return;
    case "role":
      if((v==='driver'||role==='developer')&&v!==role){auditLog.clear();jobs=[];jobMessage='';feed.clear();archive=[];if(source==='esp')data=[];}
      role = v;jobMessage='';
      if(role==="driver")staff.clear();
      if(source==="demo")jobs=withExamples(localJobs.filter(j=>j.source==="demo"));
      if(role!=='driver'&&!local)syncWork();
      site = "All sites";
      changePage("home");
      break;
    case "source":
      source = v;staff.clear();jobMessage='';workIssue='';
      return start();
    case "site":
      site = v;
      chosen = scope()[0];
      filter = "all";
      break;
    case "machine":
      chosen = +v;
      break;
    case "status":
      filter = v;
      break;
    case "eventKind": logFilter=v;offset=0;break;
    case "historyMachine":
      hist = +v;
      if(hist>=0&&cloudReady&&source==="cloud"){archiveMachine=hist;loadArchive()}
      offset = 0;
      break;
    case "from":
      from = v;
      offset = 0;
      break;
    case "to":
      to = v;
      offset = 0;
      break;
  }
  render();
};
document.onclick = (e) => {
  if(e.target.closest("dialog"))return;
  const b = e.target.closest("button");
  if(b&&(b.dataset.op||b.dataset.day||b.dataset.days||b.dataset.month!==undefined))return portalAction(b);
  if(b?.dataset.staff){
    if(b.dataset.staff==="clear"){staff.clear();render();return}
    return staff.connect(b.dataset.staff==="admin");
  }
  if(b?.dataset.zoomHealth){batchZoom=!batchZoom;render();return}
  if(b?.dataset.healthMore){b.disabled=true;return fetchHealth(chosen,healthCache.get(chosen))}
  if(b?.dataset.tab){historyTab=b.dataset.tab;jobMessage='';if(historyTab==='service')syncWork();render();return}
  if(b?.id==="resetLog"){from=to="";hist=-1;offset=0;logFilter="all";render();return}
  if(b?.dataset.review){location.href="review.html?from="+role+(source==="demo"?"&preview=1":"")+(member?"&demo="+member.id:"")+(source==="esp"?"&source=esp":"");return}
  if(b?.dataset.extra)return extraAction(b);
  if(b?.hasAttribute("data-work"))return workAction(b);
  if (!b) {
    if (!e.target.closest("aside")) {document.body.classList.remove("open");$("#menu").setAttribute("aria-expanded","false");}
    return;
  }
  const { page: p, i, filter: f, ack } = b.dataset;
  if (b.dataset.explain) {
    const k = b.dataset.explain;
    if (b.dataset.why === "1") why.add(k);
    else why.delete(k);
    render();
    return;
  }
  if(p) {
    jobMessage='';
    if (i && all().includes(+i)) {
      chosen = +i;
      site = "All sites";
    }
    if(p==="history"){historyTab="timeline";logFilter="all";from=to=""}
    if (p === "history") hist = (i || b.closest(".trend")) ? chosen : -1;
    changePage(p);
  }
  if (f) {
    changePage("machines");
    filter = f;
  }
  if(ack){b.disabled=true;return reviewAlert(ack).finally(()=>{b.disabled=false})}
  if (b.id === "menu") {
    const open=document.body.classList.toggle("open");
    b.setAttribute("aria-expanded",String(open));return;
  }
  if (b.id === "prev") offset -= 30;
  if (b.id === "next") offset += 30;
  if (b.id === "pdf")
    return report(
      filtered(),
      [
        source === "demo" ? "Replay" : "AWS",
        role === "driver"
          ? title(chosen)
          : hist < 0
            ? "All machines"
            : title(hist),
        logKinds[logFilter],
        from || "Start",
        to || "Latest",
      ].join("  /  "),
    );
  if (b.id === "refresh") {
    if(source==='demo'&&['maintenance','history','calendar','reports'].includes(page)&&!local)syncWork();
    if (source !== "demo") {
      if(page==="history")syncHistory();if(['maintenance','history','calendar','reports'].includes(page))syncWork();refresh();
      return;
    }
    if (step === 32) {
      step = 0;
      run = globalThis.crypto?.randomUUID?.() || String(Date.now());
      return simulate();
    }
    paused = !paused;
  }
  render();
};
if (local) for (const opt of $("#source").options) opt.disabled=opt.value!=="demo";
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && document.body.classList.contains('open')){
    document.body.classList.remove('open');$('#menu').setAttribute('aria-expanded','false');$('#menu').focus();
  }
});
openHistory().then(() => {
  initWork(); setInterval(tickSensors,1000);
  if(!member)bootFleet();
  start();
  setInterval(() => {
    if (!document.hidden) {
      if(sharedWork()&&!requestBusy&&!workDialog.open&&Date.now()-lastSync>15000&&(['predictions','maintenance','history','reports','calendar','directory'].includes(page)||(page==='home'&&role==='mechanic')))syncWork();
      if (source !== "demo") {if(performance.now()>=nextPoll){nextPoll=performance.now()+cfg.refresh*1000-80;refresh()}}
      else if (!paused && performance.now()>=nextReplay) {
        nextReplay=performance.now()+cfg.refresh*1000-80;
        step++;
        simulate();
      }
    }
  }, 1000);
  document.addEventListener("visibilitychange", refresh);
});

// Healthy control, 500-row fleet, constant load. Never used as alarm thresholds.
const references=[
 ["Oil temperature","oil_temperature_c",61.05,"°C",2],
 ["Delivery flow","oil_flow_lpm",197.06,"L/min",2],
 ["Case drain","pump_case_drain_flow_lpm",3.958317,"L/min",2],
 ["Vibration","pump_vibration_rms_mm_s",1.924,"mm/s",3],
 ["Oil level","oil_level_pct",83.86,"%",2],
 ["Particles ≥4 µm","dust_contamination_particles_ge_4um_per_ml",1005,"/mL",0],
 ["Pump inlet","pump_inlet_pressure_bar_g",-.150574,"bar",3],
 ["Pump outlet","pump_outlet_pressure_bar_g",199.849426,"bar",2],
 ["Filter inlet","filter_inlet_pressure_bar_g",1.297438,"bar",3],
 ["Filter outlet","filter_outlet_pressure_bar_g",.37706,"bar",3],
 ["Filter ΔP","delta",.920378,"bar",3]
];
const feed=new Map();
function sensorGrid(i){
 const f=feed.get(i), x=f?.value, m=current(i), demo=source==="demo";
 const age=x ? x.age_sec+(performance.now()-f.at)/1000 : Infinity;
 const live=!demo&&x?.status==="LIVE"&&age<=cfg.stale&&!f?.error;
 const v={...(demo?m.sensor:x?.latest||m.sensor)};
 v.delta=Number.isFinite(v.filter_inlet_pressure_bar_g)&&Number.isFinite(v.filter_outlet_pressure_bar_g)?v.filter_inlet_pressure_bar_g-v.filter_outlet_pressure_bar_g:NaN;
 const label=demo?"Replay":live?"Live · "+clock(x.timestamp):
 x?.latest?"Last reading · "+clock(x.timestamp):m.sensor?"Forecast snapshot · "+clock(m.reading||m.date):"Waiting for telemetry";
 return '<div class="readmeta"><strong class="'+(live?'fresh':'')+'">'+label+'</strong>'+
 (source==="esp"?"<small>Device readings · Unavailable channels show —</small>":"<small>Normal = healthy simulation at fixed load</small>")+'</div><div class="readgrid">'+(source==="esp"?references.concat(extraChannels):references).map(([name,k,base,u,d])=>{
   const a=v[k], change=Number((a-base).toFixed(d));
   return '<div><small>'+name+'</small><strong>'+ (Number.isFinite(a)?num(a,d)+' <small>'+u+'</small>':'—')+'</strong>'+(source==='esp'?'':'<span>Normal '+num(base,d)+' '+u+'</span>')+
    (change&&source!=='esp'?' <b class="change">'+(change>0?'+':'')+num(change,d)+'</b>':'')+'</div>';
 }).join("")+'</div>';
}
function sensors(){
 return '<section>'+head('Sensors · '+title(chosen),jump(page==='home'?'sensors':'predictions',page==='home'?'Sensors':'Forecast'))+
 '<div id="readings">'+sensorGrid(chosen)+'</div></section>';
}
async function tickSensors(){
 const i=chosen,g=generation, box=$('#readings');
 if(!box||document.hidden||source==='demo')return;
 const f=feed.get(i)||{next:0};feed.set(i,f);
 box.innerHTML=sensorGrid(i);
 if(f.busy||performance.now()<f.next)return;
 f.busy=true;f.next=performance.now()+cfg.interval*1000-80;
 const start=performance.now();
 try{
  const res=cloudReady||source==='esp'?await fleet('live',i):await fetch('/api/data?kind=live&machine='+ids[i],{cache:'no-store',signal:AbortSignal.timeout(4500)});
  if(!res.ok){if(res.status===409)f.next=performance.now()+60000;throw Error();}
  const x=await res.json();
  if(x.machine_id!==ids[i]||x.kind!=='live'||x.simulation_only!==(source==='cloud'))throw Error();
  f.value=x; f.at=start; f.error=false;
 }catch{f.error=true}
 finally{
  f.busy=false;
  if(g===generation&&chosen===i&&$('#readings'))$('#readings').innerHTML=sensorGrid(i);
 }
}
function outlook(c,m,driver){
 const k=c.k;
 const points=(source==='demo'?replay[chosen].slice(0,step+1).map(r=>[r.h,r[k].score]):
 (m.timeline||[]).map(r=>[r.operating_hours,r[k+'_health']])).filter(([h,v])=>Number.isFinite(h)&&validHealth(v)).slice(-6);
 let line="Waiting for more readings";
 if(points.length>=3 && points.at(-1)[0]>points[0][0]){
   // Describe the net change at whole percentage precision.
   const start=Math.round(points[0][1]), end=Math.round(points.at(-1)[1]);
   line=end<start?"Health is declining":end>start?"Health is improving":"Little change in health";
 }
 if(c.limit || c.status==="inspection"){
   line+=" · Inspection needed now";
 }else if(c.status==="warning"){
   if(Number.isFinite(c.hours) && c.hours>0 && cfg.daily>0){
     const days=Math.round(c.hours/cfg.daily);
     line+=days<1?" · Service likely within one workday":
       " · Service likely in about "+days+(days===1?" workday":" workdays");
   }else{
     line+=" · Plan service soon";
   }
 }
 return '<div class="outlook"><small>Health trend</small><p>'+line+'</p>'+
 (!driver?componentAction(c,m):'')+'</div>';
}

// Shared jobs use the fleet API. Photographs remain local. Keep form outside the polling view.
let workDB, jobs=[], workIssue="Opening records…";
const workDialog=document.createElement('dialog');
workDialog.id='workDialog';
document.body.appendChild(workDialog);
const workDate=s=>inIndia(s,{dateStyle:'medium',timeStyle:'short'})+' IST';
const overdue=j=>!j.completed&&!!j.dueAt&&Date.parse(j.dueAt)<Date.now();
let localJobs=[],workEpoch=0,lastSync=0,requestBusy=false,jobMessage='';
const pendingJob=j=>!j.completed&&!j.dueAt;
const requestedAt=j=>/^r\d{13}-/.test(j.id)?Number(j.id.slice(1,14)):0;
const jobTime=j=>j.completed||j.dueAt||requestedAt(j);
const jobRank=j=>j.completed?3:pendingJob(j)?0:overdue(j)?1:2;
const sharedWork=()=>!local&&source!=='demo'&&!!staff.level;
const scopedJobs=()=>jobs.filter(j=>j.source===source&&scope().includes(j.machine)&&visibleJob(j)).sort((a,b)=>jobRank(a)-jobRank(b)||(jobRank(a)===1||jobRank(a)===2?1:-1)*(+new Date(jobTime(a)) - +new Date(jobTime(b))));
function jobLine(j){
 const pending=pendingJob(j);
 const caption=j.completed?'Completed':pending?'Requested':overdue(j)?'Overdue':'Scheduled';
 const detail=pending?'Awaiting assignment · '+workDate(requestedAt(j)):(j.tech||'Unassigned')+' · '+workDate(jobTime(j));
 const action=canSchedule()&&!j.completed?(pending?'Assign & schedule':'Update'):'View';
 return '<div class="workbar job"><div class="grow"><b>'+title(j.machine)+' · '+esc(j.task)+'</b><small>'+esc(detail)+'</small>'+
 (j.completed&&j.replaced&&j.replaced!=='None'?'<small>Replaced · '+esc(j.replaced)+'</small>':'')+'</div><span class="tag '+(j.completed?'normal':overdue(j)?'inspection':'uncertain')+'">'+caption+'</span><button data-work="'+esc(j.id)+'">'+action+'</button></div>';
}
function inbox(){
 const list=scopedJobs().filter(pendingJob);
 if(!list.length)return "";
 return '<section>'+head('Inspection requests · '+list.length,jump('maintenance','All jobs'))+list.map(jobLine).join('')+'</section>';
}
function missingJobs(){
 return localJobs.filter(j=>j.source===source&&all().includes(j.machine)&&visibleJob(j)&&!jobs.some(x=>x.id===j.id&&x.source===source));
}
function maintenance(history=false){
 if(needsStaff())return staffPanel();
 const allJobs=scopedJobs(), done=allJobs.filter(j=>j.completed);
 const open=allJobs.filter(j=>!j.completed);

 const titleText=history?'Maintenance history':member?'Bookings':role==='owner'?'Inspection requests':'Maintenance jobs';
 const past=history?done.filter(j=>hist<0||j.machine===hist):done;
 const missing=sharedWork()&&!workIssue?missingJobs().length:0;
 return '<section>'+head(titleText,history?'':serviceButton())+
 (history?'<div class="workbar">'+select('historyMachine',{'-1':'All machines',...machines()},hist)+'</div>':'')+
 '<div class="workbar"><span>'+(history?'':open.filter(pendingJob).length+' requested · '+open.filter(j=>!pendingJob(j)).length+' scheduled · '+open.filter(overdue).length+' overdue · ')+past.length+' completed</span><button data-work="report" '+((history?past:allJobs).length?'':'disabled')+'>Print / Save PDF</button></div>'+
 '<div class="workbar"><small role="status">'+esc(workIssue||jobMessage||(sharedWork()?'Shared AWS jobs · Photos stay on this device':'Saved on this device only'))+'</small>'+
 (missing?'<button data-work="import">Upload '+missing+' local job'+(missing===1?'':'s')+'</button>':'')+'</div>'+
 (!history&&open.length?'<div class="day21">Open requests and jobs</div>'+open.map(jobLine).join(''):'')+
 (past.length?datedRows(past,j=>j.completed,jobLine):history||!open.length?empty(history?'No completed maintenance yet.':'No inspections yet.'):'')+'</section>';
}
async function saveWork(j){
 if(needsStaff()||j.source!==source)throw Error("Connect as staff before saving.");
 if(sharedWork()){
  const r=await fleet('job',j.machine,{...j,photos:[]});
  if(!r.ok)throw Error('Cloud save failed. Please retry.');
 }
 workEpoch++;
 jobs=jobs.filter(x=>x.id!==j.id||x.source!==j.source).concat(j);
 if(!sharedWork()||j.photos.length){
  try{
   await new Promise((resolve,reject)=>{
    const tx=workDB.transaction('jobs','readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(Error('Storage unavailable.'));
    tx.objectStore('jobs').put(j);
   });
   localJobs=localJobs.filter(x=>x.id!==j.id).concat(j);
  }catch{
   if(!sharedWork())throw Error('Could not save on this device.');
   jobMessage='Job saved in cloud. Photos could not be saved locally.';
  }
 }
}
async function requestInspection(k){
 if(needsStaff())return staff.connect();
 if(requestBusy)return;
 requestBusy=true;
 const i=chosen,origin=source,m=current(i),component=part[k]||'General';
 const prediction=m.date&&!m.device?(m[k]?fault[k]+' · '+states[m[k].status]+' · '+due(m[k]):states[m.status])+' · '+timestamp(m.date):'No forecast';
 try{
  if(sharedWork()&&!await syncWork())throw Error('Cannot check the shared queue. Please retry.');
  if(origin!==source)return;
  const existing=jobs.find(j=>j.machine===i&&j.component===component&&j.source===origin&&!j.completed);
  if(!existing)await saveWork({id:'r'+Date.now()+'-'+crypto.randomUUID(),source:origin,machine:i,component,task:component+' inspection',tech:'',dueAt:null,completed:null,photos:[],batchRef:m.meta?.record||'',prediction});
  jobMessage=existing?'An open inspection already exists for this component.':sharedWork()?'Request sent to Maintainer · Awaiting assignment':'Request saved to the local Maintainer queue.';
 }catch(err){jobMessage='Request not sent. '+err.message}
 finally{requestBusy=false}
 site='All sites';changePage('maintenance');render();
}
async function syncWork(){
 if(!sharedWork()||role==='driver')return false;
 const g=generation,epoch=++workEpoch,origin=source;
 let cursor='',rows=[];
 lastSync=Date.now();
 try{
  do{
   const r=await fleet('jobs',0,null,cursor);
   if(!r.ok)throw Error();
   const x=await r.json();rows.push(...x.items);cursor=x.cursor;
  }while(cursor&&g===generation&&epoch===workEpoch);
  if(g!==generation||epoch!==workEpoch)return false;
  for(const row of rows){
   if(!row.id.startsWith('review-'))continue;
   try{
    const r=JSON.parse(row.prediction);
    if(all().includes(r.i)&&r.id===row.id&&r.source===origin&&r.i===row.machine&&keys.includes(r.k)&&r.action==='reviewed'&&Number.isFinite(Date.parse(r.date)))auditLog.set(r.id,r);
   }catch{}
  }
  jobs=jobs.filter(x=>x.source!==origin).concat(withExamples(rows.filter(j=>!j.id.startsWith('review-')).map(j=>({...j,photos:localJobs.find(x=>x.id===j.id&&x.source===origin)?.photos||[]}))));
  workIssue='';
 }catch{
  if(epoch===workEpoch)workIssue='Shared records unavailable. Check your connection.';
  if(['maintenance','history','predictions','calendar','reports','directory'].includes(page))render();
  return false;
 }
 if(['predictions','maintenance','alerts','history','calendar','reports','directory'].includes(page)||(page==='home'&&role==='mechanic'))updateView();
 return true;
}
function initWork(){
 try{
  const req=indexedDB.open(member?'hicore-tour-maintenance':'hicore-maintenance',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('jobs',{keyPath:'id'});
  req.onsuccess=()=>{
   workDB=req.result;
   const read=workDB.transaction('jobs').objectStore('jobs').getAll();
   read.onsuccess=()=>{localJobs=read.result;if(source==='demo')jobs=withExamples(localJobs.filter(j=>j.source==='demo'));if(workIssue==='Opening records…')workIssue='';if(source==='demo'||page==='maintenance'||page==='predictions')render()};
   read.onerror=workFailed;
  };
  req.onerror=workFailed;
 }catch{workFailed()}
}
function workFailed(){if(source!=='demo'){workIssue='';return}workIssue='Job storage unavailable. Allow browser storage and reload.';if(page==='maintenance')render()}
const workFields={task:'Job',tech:'Technician',component:'Component',prediction:'Prediction at booking',parts:'Spare parts replaced',cost:'Cost (₹)',down:'Downtime (hours)',correct:'Was the prediction correct?',actual:'Actual fault',cause:'Root cause',replaced:'Component replaced',action:'Action taken'};
function reportBody(list){
 return list.map(j=>'<article><h3>'+title(j.machine)+' · '+area(j.machine)+'</h3><p>'+(requestedAt(j)?'Requested '+workDate(requestedAt(j))+' · ':'')+(j.dueAt?'Scheduled '+workDate(j.dueAt):'Awaiting assignment')+' · '+(j.completed?'Completed '+workDate(j.completed):overdue(j)?'Overdue':'Open')+'</p>'+
 Object.entries(workFields).map(([k,label])=>'<div><b>'+label+'</b> &nbsp; '+esc(j[k]||'—')+'</div>').join('')+
 j.photos.map(photo=>'<img alt="Inspection" src="'+photo+'">').join('')+'</article>').join('');
}
function showReport(list){
 workDialog.innerHTML='<div class="workbar"><button data-close>Close</button><button class="primaryWork" id="printWork">Print / Save PDF</button></div><h2>HICORE · Maintenance report</h2><p>'+ (source==='demo'?'Replay':'AWS fleet')+' · '+list.length+' jobs · ₹'+num(total(list,'cost'),2)+' · '+num(total(list,'down'),2)+' h downtime</p>'+reportBody(list);
 workDialog.querySelector('[data-close]').onclick=()=>workDialog.close();
 $('#printWork').onclick=()=>window.print();
 workDialog.showModal();
}
async function photograph(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000)throw Error('Choose JPEG, PNG or WebP under 10 MB.');
 const image=await createImageBitmap(file);
 const scale=Math.min(1,1280/Math.max(image.width,image.height));
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
 return canvas.toDataURL('image/jpeg',.8);
}
async function workAction(button,previousBatch=null){
 const id=button.dataset.work;
 if(role==='driver')return;
 if(needsStaff())return staff.connect();
 if(id==='report')return showReport(scopedJobs().filter(j=>page!=='history'||(j.completed&&(hist<0||j.machine===hist))));
 if(id==='import'){
  button.disabled=true;
  try{
   if(!await syncWork())return;
   const list=missingJobs();
   for(const j of list){if(source!==j.source)throw Error();await saveWork(j)}
   jobMessage='Uploaded '+list.length+' maintenance records. Photos stay on this device.';
  }catch{workIssue='Upload interrupted. Refresh to check saved records.'}
  render();return;
 }
 const job=jobs.find(j=>all().includes(j.machine)&&visibleJob(j)&&j.id===id&&j.source===source);
 if(job&&(job.completed||!canSchedule()))return showReport([job]);
 if(id!=='new'&&!job)return;
 if(!canSchedule())return member?bookVisit(button.dataset.component):requestInspection(button.dataset.component);
 if(workIssue&&!sharedWork())return alert(workIssue);
 const origin=source,selected=previousBatch?ids.indexOf(previousBatch.machine_id):job?.machine??(scope().includes(chosen)?chosen:scope()[0]);
 const component=job?.component||part[button.dataset.component]||'General';
 const field=(k,type='text',extra='')=>'<label>'+workFields[k]+'<input name="'+k+'" type="'+type+'" value="'+esc(job?.[k]??(k==='task'&&component!=='General'?component+' inspection':''))+'" '+extra+'></label>';
 const options=(k,values,current='')=>'<label>'+workFields[k]+'<select name="'+k+'">'+values.map(v=>'<option '+(current===v?'selected':'')+' value="'+esc(v)+'">'+esc(v||'Select')+'</option>').join('')+'</select></label>';
 const components=Object.values(part);
 const when=job?.dueAt?new Date(job.dueAt):new Date(Date.now()+86400000);
 const date=!job&&selectedDay&&page==='calendar'?selectedDay+'T10:00':istTime(when);
 workDialog.innerHTML='<form id="jobForm"><div class="row"><h2>'+(job?(pendingJob(job)?'Assign inspection':'Update job'):'New maintenance job')+'</h2><button type="button" id="dismiss">Close</button></div><div class="workform"><label>Machine<select name="unit" '+(job?'disabled':'')+'>'+scope().map(i=>'<option value="'+i+'" '+(selected===i?'selected':'')+'>'+title(i)+'</option>').join('')+'</select></label>'+
 options('component',['General',...components],component)+field('task','text','required maxlength="120"')+(member?'<label>Certified mechanic<select name="tech" required></select></label>':field('tech','text','required maxlength="80"'))+
 '<label>Scheduled date & time (IST)<input type="datetime-local" name="dueAt" value="'+date+'" required></label>'+
 field('parts')+field('cost','number','min="0" step=".01"')+field('down','number','min="0" step=".01"')+
 '</div><p id="booking"></p><small>Public demo · Use sample details only. Photos stay on this device.</small><label>Inspection photographs · up to 6<input name="images" type="file" multiple accept="image/jpeg,image/png,image/webp"></label>'+
 (job?.photos||[]).map(p=>'<img src="'+p+'" alt="Inspection">').join('')+
 '<label class="closeJob"><input type="checkbox" name="finish"> Complete inspection</label><fieldset hidden disabled><legend>Technician feedback</legend><div class="workform">'+options('correct',['','Yes','No','Partially','No prediction'])+
 options('actual',['','Pump wear','Filter restriction','Oil contamination','Overheating','Multiple faults','No fault','Other'])+field('cause')+
 options('replaced',['','None',...components,'Multiple','Other'])+field('action')+'</div></fieldset>'+
 '<p role="alert"></p><button class="primaryWork" type="submit">Save job</button></form>';
 const form=$('#jobForm'), e=form.elements, set=form.querySelector('fieldset');
 if(job)e.component.disabled=true;
 if(previousBatch)e.unit.disabled=true;
 let prediction;
 function link(){
  if(member){
    const list=Directory.covers(+e.unit.value).filter(p=>!techView||p.id===member.id);
    e.tech.replaceChildren(...list.map(p=>new Option(p.name,p.name,false,p.name===job?.tech)));
  }
  const m=previousBatch?(previousBatch.components?{...normalize(previousBatch),date:previousBatch.generated_at}:{meta:metadata(previousBatch),device:true}):current(+e.unit.value),k=keys.find(k=>part[k]===e.component.value);
  form.dataset.batch=job?.batchRef||m.meta?.record||'';prediction=job?.prediction||(m.date&&!m.device?(k?fault[k]+' · '+states[m[k].status]+' · '+due(m[k]):states[m.status])+' · '+timestamp(m.date):'No forecast');
  $('#booking').textContent='Forecast at booking · '+prediction;
 }
 e.unit.onchange=e.component.onchange=link;link();
 $('#dismiss').onclick=()=>workDialog.close();
 e.finish.onchange=()=>{
  set.hidden=set.disabled=!e.finish.checked;
  for(const f of set.querySelectorAll('input,select'))f.required=e.finish.checked;
  form.querySelector('[type=submit]').textContent=e.finish.checked?'Complete & save':'Save job';
 };
 form.onsubmit=async ev=>{
  ev.preventDefault();
  const saveButton=form.querySelector('[type=submit]');
  if(saveButton.disabled)return;
  saveButton.disabled=true;
  try{
   const j={id:job?.id||crypto.randomUUID(),source:origin,batchRef:form.dataset.batch,machine:+e.unit.value,component:e.component.value,prediction,dueAt:new Date(e.dueAt.value+'+05:30').toISOString(),photos:[...(job?.photos||[])],completed:e.finish.checked?stamp():null};
   for(const [k,v] of new FormData(form))if(Object.hasOwn(workFields,k)){
    j[k]=v.trim();if(e[k].required&&!j[k])throw Error('Enter '+workFields[k]);
   }
   if(member&&!j.completed){
    if(!Directory.covers(j.machine).some(p=>p.name===j.tech))throw Error('Choose a mechanic for this site.');
    await reloadSampleJobs();
    if(overlapping(j.machine,j.tech,j.dueAt,j.id))throw Error('The machine or mechanic already has a visit at that time.');
   }
   if(j.photos.length+e.images.files.length>6)throw Error('Maximum 6 photos per job.');
   for(const file of e.images.files)j.photos.push(await photograph(file));
   jobMessage='';
   await saveWork(j);
   workDialog.close();site="All sites";changePage('maintenance');render();
  }catch(err){form.querySelector('[role=alert]').textContent=err.message}
  finally{saveButton.disabled=false}
 };
 workDialog.showModal();
}

const extraChannels=[["Water temperature","water_temperature_c",0,"°C",2],["Tank level","tank_level_pct",0,"%",1],["Light sensor","ldr_raw",0,"ADC",0],["Turbidity","turbidity_ntu",0,"NTU",1],["Motor current","motor_current_a",0,"A",2],["Humidity","humidity_pct",0,"%",1]];
const channel=k=>[...references,...extraChannels].find(a=>a[1]===k)?.[0]||k.replaceAll('_',' ');
let cfg={batch:30,interval:1,refresh:3,stale:10,risk:50,daily:8,drift:20}, nextPoll=0,nextReplay=0,
 cloudReady=false,archive=[],arcCursor="",archiveMachine=0,archiveMessage="",arcEpoch=0;
const metadata=x=>({anomaly:x.anomaly,changes:x.changes||[],matches:x.matches||[],record:x.record,batch:x.sample_count});
function fleet(op,i=0,body,cursor=""){
 if(source==='demo'&&(body||op!=='settings'))throw Error('Demo records stay on this device.');
 const params=new URLSearchParams({op,src:op==='settings'?'cloud':source,machine:ids[i],cursor});
 return fetch('/api/fleet?'+params,{method:body?"POST":"GET",headers:{"Content-Type":"application/json",...(body||op==='jobs'?staff.headers():{})},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),body:body?JSON.stringify(body):undefined});
}
async function bootFleet(){
 try{const prefs=JSON.parse(localStorage.getItem('display17')||'{}');for(const k of ['interval','refresh','daily'])if(Number.isInteger(prefs[k])&&prefs[k]>=fields17[k][1]&&prefs[k]<=fields17[k][2])cfg[k]=prefs[k]}catch{}
 if(local)return;
 try{
  const r=await fleet('settings');if(!r.ok)return;
  cfg=await r.json();cloudReady=true;
  if(source!=='demo')start();else render();
 }catch{}
}
function hasSignal(i){const d=data[i]?.meta;return !!(d?.anomaly||d?.matches.length)}
function priority(a,b){
 const x=current(a),y=current(b);
 return rank(x.status)-rank(y.status)||Number(hasSignal(b))-Number(hasSignal(a))||
 (x.score??101)-(y.score??101)||(alerts([a])[0]?.hours??Infinity)-(alerts([b])[0]?.hours??Infinity)||a-b;
}
function intelligence(list){
 return list.filter(hasSignal).sort(priority).map(i=>{
  const m=data[i].meta;
  const notes=m.matches.map(t=>title(ids.indexOf(t.peer))+' · '+part[t.component]+' · '+esc(t.basis)+' · '+timestamp(t.date));
  if(m.anomaly)notes.unshift(m.changes.length?m.changes.map(c=>esc(channel(c.field))+' '+num(c.percent)+'%').join(' · '):'Unusual combination of readings. Compare load and check sensor quality.');
  return '<div class="signal17"><b>'+title(i)+' · '+(m.matches.length?'Similar earlier fault pattern':'Unusual pattern')+'</b><div>'+notes.join('<br>')+'</div><small>'+(m.matches.length?'Compare operating conditions before diagnosing.':'Check the batch in History.')+'</small></div>';
 }).join('');
}
async function loadArchive(more=false){
 if(source==='demo')return;
 const g=generation, id=++arcEpoch, i=archiveMachine;
 if(!more){archive=[];arcCursor=''}
 archiveMessage="Loading saved batches…";
 try{
  if(!cloudReady)throw Error("Cloud archive not connected");
  const r=await fleet('history',i,null,arcCursor);
  if(!r.ok)throw Error(r.status===403?"Device access is closed":"Archive unavailable");
  const p=await r.json();if(id!==arcEpoch||g!==generation)return;
  archive.push(...p.items);arcCursor=p.cursor;archiveMessage=archive.length?"":"No completed batches yet";
  for(const x of p.items)if(x.status==='SUCCESS'){
    const date=new Date(x.generated_at).toISOString();
    save({...normalize(x),source,i,date,id:[source,i,x.run_id,date].join('|')});
  }
 }catch(e){if(g===generation&&id===arcEpoch)archiveMessage=e.message}
 if(page==='history')render();
}
function archivePanel(){
 if(source==='demo'||role==='driver'||(source==='cloud'&&!cloudReady))return '';
 return '<section>'+head('Saved batches',select('archiveMachine',machines(),archiveMachine))+
 '<div class="workbar"><small>'+esc(archiveMessage||"Available while the machine is offline")+'</small></div>'+
 datedRows(archive.map((x,n)=>({x,n})).sort((a,b)=>Date.parse(b.x.generated_at)-Date.parse(a.x.generated_at)),r=>r.x.generated_at,({x,n},time)=>
 '<div class="workbar job"><div class="grow"><b>'+time+' · '+title(archiveMachine)+'</b><small>Readings '+num(x.first_seq,0)+'–'+num(x.seq,0)+' · '+(x.status==='OBSERVED'?'Device':pct(x.health_index)+' health')+(x.anomaly?' · Anomaly':'')+'</small></div>'+tag(x.overall)+'<button data-extra="batch" data-n="'+n+'">View batch</button></div>')+
 (arcCursor?'<div class="workbar"><button data-extra="more">Older batches</button></div>':'')+'</section>';
}
function showBatch(x){
 const parts=Object.entries(x.components||{}).map(([k,c])=>'<article><b>'+part[k]+' · '+pct(c.health_index)+' · '+states[c.status]+'</b><p>'+esc(c.evidence)+'</p>'+
 (c.estimated_range_h?'Service in '+num(c.estimated_hours_remaining)+' h · '+c.estimated_range_h.map(h=>num(h)).join('–')+' h':'')+
 '<div>'+Object.entries(c.risk_by_horizon).map(([h,r])=>esc(h)+' h '+num(100*r)+'%').join(' · ')+'</div></article>').join('');
 const channels=Object.keys(x.stats);
 const rows=channels.map(k=>{
  const a=x.stats[k],values=x.samples.map(r=>r[k]);
  const points=values.map((v,i)=>Number.isFinite(v)?(i*100/(values.length-1))+','+(a.high===a.low?13:24-22*(v-a.low)/(a.high-a.low)):'').join(' ');
  return '<div class="job workbar"><div class="grow"><b>'+esc(channel(k))+'</b><small>Min '+num(a.low,3)+' · Mean '+num(a.mean,3)+' · Max '+num(a.high,3)+' · Δ '+num(a.change,3)+'</small></div><svg width="110" height="28" viewBox="0 0 100 26"><polyline points="'+points+'" fill="none" stroke="#167965" stroke-width="2"/></svg></div>'
 }).join('');
 workDialog.innerHTML='<div class="row"><h2>'+title(archiveMachine)+' · '+timestamp(x.generated_at)+'</h2><button data-close>Close</button></div><p>'+x.sample_count+' readings · '+(x.anomaly?'Unusual pattern':'Batch record')+'</p>'+parts+
 (x.matches||[]).map(t=>'<p>Similar pattern · '+esc(t.peer)+' · '+esc(t.component)+' · '+esc(t.basis)+'</p>').join('')+
 (role==='mechanic'?rows+'<div class="row"><button data-csv>Export batch CSV</button><button data-inspect class="primaryWork">'+(role==='owner'&&!adminView?(member?'Book a mechanic':'Request inspection'):'Schedule inspection')+'</button></div>':'');
 workDialog.querySelector('[data-close]').onclick=()=>workDialog.close();
 if(role==='mechanic')workDialog.querySelector('[data-inspect]').onclick=()=>{
  workDialog.close();site='All sites';workAction({dataset:{work:'new'}},x);
 };
 if(role==='mechanic')workDialog.querySelector('[data-csv]').onclick=()=>{
  const csv=['seq,'+channels.join(','),...x.samples.map((r,i)=>[x.first_seq+i,...channels.map(k=>r[k]??'')].join(','))].join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=x.machine_id+'-'+x.seq+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 };
 workDialog.showModal();
}
const fields17={batch:['Readings per batch',20,50],interval:['Sensor refresh (s)',1,30],refresh:['Forecast refresh (s)',2,60],stale:['Offline after (s)',5,120],daily:['Work hours per day',1,24],risk:['Plan service risk (%)',30,80],drift:['ESP32 change alert (%)',5,100]};
function showSaved(r) {
 if (!r || r.source!==source) return;
 workDialog.innerHTML='<div class="row"><h2>'+title(r.i)+' · Saved forecast</h2><button data-close>Close</button></div><p>'+
   new Date(r.date).toLocaleString()+' · '+num(r.h)+' operating hours</p>'+
   keys.filter(k=>r[k]).map(k=>{
     const c=r[k];
     const risk=[10,25,50,100].filter(h=>Number.isFinite(c.risk?.[h])).map(h=>h+' h · '+num(100*c.risk[h])+'%');
     return '<article><b>'+part[k]+' · '+pct(c.score)+'</b><p>'+due(c)+'</p>'+
       (risk.length?'<small>Estimated risk</small><p>'+risk.join(' &nbsp; / &nbsp; ')+'</p>':'')+'</article>';
   }).join('');
 workDialog.querySelector('[data-close]').onclick=()=>workDialog.close();
 workDialog.showModal();
}
function settingsPage(){
 const tiles=(names,enabled)=>'<div class="readgrid">'+names.map(k=>{
   const [label,min,max]=fields17[k];
   return '<div><small>'+label+'</small><strong>'+(enabled?cfg[k]:'—')+'</strong><span>Range '+min+'–'+max+'</span></div>';
 }).join('')+'</div>';
 return '<section>'+head('Dashboard','<button class="primaryWork" data-extra="config">Edit settings</button>')+
   tiles(['interval','refresh','daily'],true)+'</section><section>'+
   head('Cloud processing',source==='demo'?'<small>Simulation</small>':!cloudReady?'<small>Awaiting AWS connection</small>':
     staff.level==='admin'?'<small>Admin connected</small>':'<button data-staff="admin">Connect as admin</button>')+
   tiles(['batch','stale','risk','drift'],cloudReady&&source!=='demo')+
   '<div class="workbar"><small>'+(source==='demo'?'Replay uses bundled forecasts. Switch to AWS fleet for cloud settings.':cloudReady?'Only an administrator can change cloud processing. Sensor refresh is independent.':'Connect the fleet API to change batch size and alert thresholds. Display settings are saved on this device.')+'</small></div></section>';
}
function extraAction(b){
 const op=b.dataset.extra;
 if(op==='snapshot')return showSaved(records.get(b.dataset.record)||auditLog.get(b.dataset.record));
 if(op==='more')return loadArchive(true);
 if(op==='batch')return showBatch(archive[+b.dataset.n]);
 if(op!=='config')return;
 const cloudEdit=cloudReady&&source!=='demo'&&staff.level==='admin';
 workDialog.innerHTML='<form><div class="row"><h2>Edit fleet settings</h2><button type="button" data-close>Close</button></div>'+
 '<div class="workform">'+Object.entries(fields17).filter(([k])=>cloudEdit||['interval','refresh','daily'].includes(k)).map(([k,[label,min,max]])=>'<label>'+label+' ('+min+'–'+max+')<input name="'+k+'" required type="number" min="'+min+'" max="'+max+'" value="'+cfg[k]+'"></label>').join('')+'</div>'+
 '<p>'+(cloudEdit?'Changes apply to the shared fleet.':'Display settings apply to this browser.')+'</p><p role="alert"></p><button class="primaryWork">Save settings</button></form>';
 workDialog.querySelector('[data-close]').onclick=()=>workDialog.close();
 workDialog.querySelector('form').onsubmit=async ev=>{
  ev.preventDefault();const fd=new FormData(ev.target);
  try{
   if(!cloudEdit){
    cfg={...cfg,...Object.fromEntries(['interval','refresh','daily'].map(k=>[k,Number(fd.get(k))]))};
    localStorage.setItem('display17',JSON.stringify({interval:cfg.interval,refresh:cfg.refresh,daily:cfg.daily}));
    workDialog.close();render();return;
   }
   const r=await fleet('settings',0,Object.fromEntries(Object.keys(fields17).map(k=>[k,Number(fd.get(k))])));
   if(!r.ok)throw Error(r.status===403?'Cloud changes are disabled.':'Could not save settings. Please retry.');
   cfg=await r.json();workDialog.close();start();render();
  }catch(e){workDialog.querySelector('[role=alert]').textContent=e.message}
 };
 workDialog.showModal();
}
