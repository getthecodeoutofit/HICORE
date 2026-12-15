const $ = (s) => document.querySelector(s),
  keys = ["pump", "filter", "oil"],
  ids = ["sim-01", "sim-02", "sim-03", "mvp-01"];
const states = {
  inspection: "Inspect now",
  warning: "Plan service",
  uncertain: "Monitor",
  normal: "Healthy",
  offline: "No data",
};
const paths = {
  home: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  machines: "M3 17h18v4H3zM5 17V7h7l3 6v4M3 7h10M15 13h6v4M8 7v6h7",
  alerts: "M5 17h14l-1.5-3V9a5.5 5.5 0 0 0-11 0v5zM10 20q2 3 4 0M12 2v1",
  predictions: "M2 17l7-7 4 4 8-9M15 5h6v6",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l3 2",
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
const title = (i) => "Machine " + String(i + 1).padStart(2, "0"),
  area = (i) => (i % 2 ? "Kochi" : "Palakkad");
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
const q = new URLSearchParams(location.search),
  local = location.protocol === "file:";
let role = location.pathname.endsWith("driver.html")
  ? "driver"
  : /mechanic|developer/.test(location.pathname)
    ? "mechanic"
    : "owner";
let source = local || q.get("preview") === "1" ? "demo" : "cloud",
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
  home: { owner: "Overview", driver: "My machine", mechanic: "Service queue" }[
    role
  ],
  ...(role === "owner" ? { machines: "Machines" } : {}),
  predictions: "Predictions",
  alerts: "Alerts",
  ...(role !== "driver" ? { sensors: "Sensors" } : {}),
  history: "History",
});
const all = () =>
  Array.from({ length: source === "demo" ? 6 : 4 }, (_, i) => i);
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
    if (data[i] && data[i][k].status !== m[k].status)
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
      drivers: (c.model_drivers || []).map((d) => d.label).slice(0, 3),
    };
  }
  if (rank(worst(m)) < rank(m.status)) m.status = worst(m);
  return m;
}
async function refresh() {
  if (source !== "cloud" || document.hidden) return;
  const g = generation;
  for (const [i, machine] of ids.entries()) {
    if (busy.has(i)) continue;
    busy.add(i);
    (async () => {
      try {
        const res = await fetch("/api/data?kind=forecast&machine=" + machine, {
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok)
          throw Error(
            res.status === 503
              ? "Check AWS configuration"
              : "Connection unavailable",
          );
        const x = await res.json();
        if (g !== generation) return;
        if (x.machine_id !== machine || x.simulation_only !== true)
          throw Error("Unexpected response");
        if (x.status === "COLLECTING") {
          data[i] = null;
          throw Error("Collecting " + num(x.sample_count, 0) + " / 21");
        }
        const m = normalize(x),
          date = new Date(x.generated_at).toISOString();
        if (data[i] && date < data[i].date)
          throw Error("Older forecast received");
        snapshot(i, m, date, ["cloud", i, m.run, date].join("|"));
        issues[i] =
          Date.now() - Date.parse(date) > 60000 ? "Stale forecast" : "";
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
  if (source !== "cloud") return;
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
  normal: "#087c64",
  warning: "#c57605",
  inspection: "#c32b25",
  uncertain: "#546b9c",
  offline: "#7b8491",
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
      ...["uncertain", "offline"].filter((s) =>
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
const acknowledged = (x) => reviewed.has(alertId(x.i, x.k));
function queue(short = false) {
  const a = alerts();
  return (
    "<section>" +
    head(
      short ? "Service priority" : "Component alerts",
      short
        ? jump("alerts", "View all")
        : "<small>" + a.length + " active</small>",
    ) +
    (a.length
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
      : empty(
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
function table() {
  const a = scope().filter(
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
          '<button class="grid machine" data-page="predictions" data-i="' +
          i +
          '"><b>' +
          digger +
          title(i) +
          "</b><span>" +
          area(i) +
          '</span><span class="health">' +
          gauge(m, "row-" + i) +
          "</span><span>" +
          (x ? part[x.k] : "—") +
          "</span><span>" +
          (x ? due(x) : data[i] ? "Routine checks" : "—") +
          "</span><span>" +
          tag(m.status) +
          "</span><span>›</span></button>"
        );
      })
      .join("") || empty("No machines match this filter")) +
    "</section>"
  );
}
function explanation(c, m) {
  const readings = {
    pump: [
      ["Case drain", "pump_case_drain_flow_lpm", "L/min"],
      ["Vibration", "pump_vibration_rms_mm_s", "mm/s"],
    ],
    filter: [
      ["Inlet pressure", "filter_inlet_pressure_bar_g", "bar"],
      ["Outlet pressure", "filter_outlet_pressure_bar_g", "bar"],
    ],
    oil: [
      ["Temperature", "oil_temperature_c", "°C"],
      ["Oil level", "oil_level_pct", "%"],
    ],
  };
  return (
    '<div class="reason"><b>' +
    (c.status === "normal" ? "No active alert" : fault[c.k]) +
    "</b><p>" +
    (c.limit
      ? "The model reports that the reference limit was reached."
      : c.status === "normal"
        ? "The model reports normal component health."
        : "The model flagged this component for review.") +
    "</p><b>Model factors</b><ul>" +
    (c.drivers
      ?.filter(Boolean)
      .map((d) => "<li>" + esc(d) + "</li>")
      .join("") || "<li>No factors supplied</li>") +
    "</ul>" +
    readings[c.k]
      .map(
        ([label, k, u]) =>
          '<div class="row">' +
          label +
          "<b>" +
          (Number.isFinite(m.sensor?.[k])
            ? num(m.sensor[k], 2) + " " + u
            : "—") +
          "</b></div>",
      )
      .join("") +
    "</div>"
  );
}
function prediction() {
  const m = data[chosen];
  if (!m) return empty("Waiting for a complete forecast for " + title(chosen));
  const driver = role === "driver";
  return (
    "<section>" +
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
    '</div></div></section><div class="cards">' +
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
          "</section>"
        );
      })
      .join("") +
    "</div>" +
    (!driver ? trend(chosen) : "")
  );
}
function sensors() {
  return (
    "<section>" +
    head("Latest readings", jump("predictions", "Forecast")) +
    (data[chosen]
      ? '<div class="meta">' + timestamp(data[chosen].date) + " local</div>"
      : empty("Waiting for readings")) +
    Object.entries(current(chosen).sensor || {})
      .map(
        ([k, v]) =>
          '<div class="item"><span class="grow">' +
          esc(k.replaceAll("_", " ")) +
          "</span><b>" +
          num(v, 3) +
          "</b></div>",
      )
      .join("") +
    "</section>"
  );
}
function filtered() {
  const start = from ? +new Date(from + "T00:00:00") : -Infinity,
    end = to ? +new Date(to + "T23:59:59.999") : Infinity;
  return [...records.values()]
    .filter(
      (r) =>
        r.source === source &&
        (role === "driver" ? chosen === r.i : hist === -1 || hist === r.i) &&
        Date.parse(r.date) >= start &&
        Date.parse(r.date) <= end,
    )
    .sort((a, b) => b.date.localeCompare(a.date));
}
function historyPage() {
  const rows = filtered();
  offset = Math.min(offset, 30 * Math.floor(Math.max(0, rows.length - 1) / 30));
  return (
    '<section><div class="row pad filters">' +
    (role === "driver"
      ? ""
      : select(
          "historyMachine",
          { "-1": "All machines", ...machines() },
          hist,
        )) +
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
      ? "Simulation · Saved in this browser"
      : shared || "AWS simulation · Local and shared records") +
    " · Local time</div>" +
    rows
      .slice(offset, offset + 30)
      .map(
        (r) =>
          '<div class="item log"><div class="grow"><b>' +
          title(r.i) +
          "</b><small>" +
          new Date(r.date).toLocaleString() +
          "</small></div><span>" +
          num(r.h) +
          " h</span><span>" +
          pct(r.score) +
          "</span>" +
          (r.action
            ? "<strong>" + esc(r.k + " " + r.action) + "</strong>"
            : tag(r.status)) +
          "</div>",
      )
      .join("") +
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
    (1 + offset / 30) +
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
  const count = alerts().length;
  $("#role").value = role;
  $("#source").value = source;
  $("#avatar").textContent = { owner: "FO", driver: "DR", mechanic: "MT" }[
    role
  ];
  $("#crumb").innerHTML =
    "Workspace &nbsp; / &nbsp; <b>" + pages[page] + "</b>";
  $("#bell").innerHTML = icon("alerts", 21) + (count ? "<i></i>" : "");
  $("nav").innerHTML = Object.entries(pages)
    .map(
      ([k, v]) =>
        '<button class="' +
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
  $("#connection").textContent =
    (source === "demo" ? (paused ? "Paused" : "Playing") : "AWS simulation") +
    (last ? " · " + last : "");
  $("h1").textContent =
    page === "home" && role === "owner" ? "Fleet overview" : pages[page];
  const single = role === "driver" || ["predictions", "sensors"].includes(page);
  $("#tools").innerHTML =
    (single
      ? select("machine", machines(), chosen)
      : page === "history"
        ? ""
        : select(
            "site",
            { "All sites": "All sites", Palakkad: "Palakkad", Kochi: "Kochi" },
            site,
          )) +
    '<button id="refresh">' +
    icon(
      source === "cloud" || step === 32 ? "refresh" : paused ? "play" : "pause",
      16,
    ) +
    (source === "cloud"
      ? "Refresh"
      : step === 32
        ? "Replay"
        : paused
          ? "Resume"
          : "Pause") +
    '</button><small class="live">' +
    (source === "demo" ? "Simulation" : "AWS simulation") +
    "</small>";
  $("#error").textContent = [
    storageError,
    ...(source === "cloud"
      ? (single ? [chosen] : scope())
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
        ? summary() +
          '<div class="split">' +
          trend(chosen) +
          queue(true) +
          "</div>" +
          table()
        : role === "driver"
          ? prediction()
          : queue() + table(),
    machines: table,
    alerts: queue,
    predictions: prediction,
    sensors,
    history: historyPage,
  }[page]();
  animateDials(previous);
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
  if (p === "history") syncHistory();
  window.scrollTo(0, 0);
}
function start() {
  generation++;
  busy = new Set();
  data = [];
  issues = [];
  last = "";
  chosen = Math.min(chosen, all().length - 1);
  hist = -1;
  offset = 0;
  site = "All sites";
  filter = "all";
  if (source === "demo") simulate();
  else {
    shared = "Browser history only";
    render();
    refresh();
    syncHistory();
  }
}
document.onchange = (e) => {
  const v = e.target.value;
  switch (e.target.id) {
    case "role":
      role = v;
      site = "All sites";
      changePage("home");
      break;
    case "source":
      source = v;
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
    case "historyMachine":
      hist = +v;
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
  const b = e.target.closest("button");
  if (!b) {
    if (!e.target.closest("aside")) document.body.classList.remove("open");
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
  if (p) {
    if (i) {
      chosen = +i;
      site = "All sites";
    }
    if (p === "history" && b.closest(".trend")) hist = chosen;
    changePage(p);
  }
  if (f) {
    changePage("machines");
    filter = f;
  }
  if (ack) {
    const [j, k] = ack.split("-"),
      m = data[j];
    save({
      id: m.id + "-" + k,
      ref: alertId(+j, k),
      source,
      i: +j,
      k,
      h: m.h,
      action: "reviewed",
      date: stamp(),
    });
  }
  if (b.id === "menu") return document.body.classList.toggle("open");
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
        from || "Start",
        to || "Latest",
      ].join("  /  "),
    );
  if (b.id === "refresh") {
    if (source === "cloud") {
      refresh();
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
if (local) $("#source option[value=cloud]").disabled = true;
openHistory().then(() => {
  start();
  setInterval(() => {
    if (!document.hidden) {
      if (source === "cloud") refresh();
      else if (!paused) {
        step++;
        simulate();
      }
    }
  }, 3000);
  document.addEventListener("visibilitychange", refresh);
});
