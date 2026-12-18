// Keep a compact index in memory for reporting. Full snapshots stay in IndexedDB.
const records = new Map();
let db,
  storageError = "",
  shared = "";
function remember(r) {
  if (r.ref) reviewed.add(r.ref);
  const { sensor, ...summary } = r;
  records.set(r.id, summary);
}
function save(r) {
  if (records.has(r.id)) return;
  remember(r);
  if (db)
    try {
      const tx = db.transaction("records", "readwrite");
      tx.objectStore("records").put(r);
      tx.onabort = () =>
        (storageError =
          "Storage full or unavailable. Export history before closing.");
    } catch {
      storageError = "Cannot save history. Export before closing.";
    }
}
async function openHistory() {
  try {
    db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(member?"hicore-tour-log":"hicore-log", 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore("records", { keyPath: "id" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = reject;
    });
    await new Promise((resolve, reject) => {
      const req = db.transaction("records").objectStore("records").openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve();
        remember(c.value);
        c.continue();
      };
      req.onerror = reject;
    });
    if(member)return;
    const old = JSON.parse(localStorage.getItem("hicore-history") || "{}");
    for (const r of old.archive || [])
      save({
        ...r,
        source: "cloud",
        id: ["cloud", r.i, r.run, r.date].join("|"),
        status: worst(r),
      });
    for (const r of old.eventsLog || [])
      save({
        ...r,
        source: r.demo ? "demo" : "cloud",
        date: r.time,
        id: JSON.stringify(r),
      });
  } catch {
    storageError =
      "Some browser history is unavailable. Export before closing.";
  }
}
function report(rows, label) {
  // ASCII PDF 1.4, standard built-in fonts. Calculate offsets after escaping text.
  const obj = [
      "",
      "<< /Type /Catalog /Pages 2 0 R >>",
      "",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    ],
    pages = [];
  const clean = (s) =>
    String(s)
      .replace(/[^ -~]/g, "-")
      .replace(/[()\\]/g, "\\$&");
  for (let a = 0; a < rows.length; a += 30) {
    let stream = "0.99 0.33 0.09 rg 32 794 36 5 re f\n";
    function put(x, y, s, size = 10, bold = 0) {
      stream +=
        "0.1 0.14 0.18 rg BT /F" +
        bold +
        " " +
        size +
        " Tf " +
        x +
        " " +
        y +
        " Td (" +
        clean(s) +
        ") Tj ET\n";
    }
    put(32, 765, "HICORE    /    Machine history", 20, 1);
    put(32, 740, label, 11);
    put(
      32,
      722,
      "Simulation only   |   " +
        rows.length +
        " records   |   Times in UTC   |   Component estimates in operating hours",
    );
    const line = (y, arr, b = 0) =>
      arr.forEach((s, i) =>
        put([32, 148, 210, 261, 354, 427, 477, 527][i], y, s, 9, b),
      );
    line(
      690,
      [
        "Timestamp",
        "Machine",
        "Meter",
        "Status / Event",
        "Health",
        "Pump",
        "Filter",
        "Oil",
      ],
      1,
    );
    rows.slice(a, a + 30).forEach((r, j) => {
      let y = 667 - j * 20;
      if (j % 2 === 0)
        stream += "0.95 0.96 0.97 rg 28 " + (y - 6) + " 539 19 re f\n";
      line(y, [
        new Date(r.date).toISOString().slice(0, 19).replace("T", " "),
        title(r.i),
        num(r.h),
        r.action ? (r.k + " " + r.action).slice(0, 20) : states[r.status],
        pct(r.score),
        ...keys.map((k) => (r[k]?.limit ? "Limit" : num(r[k]?.hours))),
      ]);
    });
    put(
      32,
      48,
      "Health shown as a percentage. Limit = reference reached. Dash = unavailable.",
    );
    put(490, 48, "Page " + (1 + a / 30) + " / " + Math.ceil(rows.length / 30));
    pages.push(obj.length + " 0 R");
    obj.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F0 3 0 R /F1 4 0 R >> >> /Contents " +
        (obj.length + 1) +
        " 0 R >>",
      "<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream",
    );
  }
  obj[2] =
    "<< /Type /Pages /Kids [" +
    pages.join(" ") +
    "] /Count " +
    pages.length +
    " >>";
  let pdf = "%PDF-1.4\n",
    offset = "0000000000 65535 f \n";
  obj.forEach((o, i) => {
    if (i) {
      offset += String(pdf.length).padStart(10, "0") + " 00000 n \n";
      pdf += i + " 0 obj\n" + o + "\nendobj\n";
    }
  });
  pdf +=
    "xref\n0 " +
    obj.length +
    "\n" +
    offset +
    "trailer\n<< /Root 1 0 R /Size " +
    obj.length +
    " >>\nstartxref\n" +
    pdf.length +
    "\n%%EOF";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  a.download =
    "HICORE-history-" + new Date().toISOString().slice(0, 10) + ".pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
