/* HICORE loop diagrams: the oil's round trip drawn as a picture, so a problem is seen where it is.
     HC.loop.fleet(o)  an excavator: oil tank -> pump -> arm -> filter -> back to the tank. Each part has a health ring
                       in its condition's colour and can be pressed (data-part) to show its details.
     HC.loop.rig(o)    the lab rig's water loop with every live reading written at the place it is measured.
   Both return SVG text. The moving dashes show the flow; they stop when nothing flows and for people who ask their
   device for less motion (styles.css). Pure functions: no page access. */
(function () {
  'use strict';
  const HC = (window.HC = window.HC || {}), L = (HC.loop = {});
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ICON = {
    pump: '<circle cx="12" cy="12" r="7.5"/><path d="M12 4.5v6M18.5 15.7l-5.2-3M5.5 15.7l5.2-3"/><circle cx="12" cy="12" r="1.6"/>',
    filter: '<path d="M7 5.5h10M8 5.5v13h8v-13M10.4 8.5v7M13.6 8.5v7M10 21h4"/>',
    oil: '<path d="M12 3.6c3.4 4 5.4 6.9 5.4 9.7a5.4 5.4 0 0 1-10.8 0c0-2.8 2-5.7 5.4-9.7Z"/><path d="M9.6 14.2a2.6 2.6 0 0 0 2 2.2"/>',
    arm: '<path d="M4 18.5 8.5 7l7 1.5 3.8 5"/><path d="m16.8 14.6 4.4-1.6.3 4.2a3 3 0 0 1-4.6-.5Z"/><circle cx="8.5" cy="7" r="1.3"/>'
  };
  const ring = (x, y, r, h, st) => {
    const c = 2 * Math.PI * r, v = h == null ? 0 : Math.max(0.02, Math.min(1, h / 100));
    return `<circle class="lr" cx="${x}" cy="${y}" r="${r}"/><circle class="lv ${st}" cx="${x}" cy="${y}" r="${r}" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${x} ${y})"/>`;
  };
  const pipe = (d, cls) => `<path class="lp ${cls || ''}" d="${d}"/><path class="lf ${cls || ''}" d="${d}"/>`;

  /* o: { parts: { pump, filter, oil: { h, st, word } }, sel, flow: true|false, mid: { label, value, unit, note, st } }
     Names stand beside the parts, not above and below them, so the picture stays readable when it is short. */
  L.fleet = function (o) {
    const P = o.parts, X0 = 138, X1 = 362, Y0 = 50, Y1 = 178, R = 37;
    const node = (k, x, y, name) => {
      const p = P[k], st = p ? p.st : 'nt', on = o.sel === k, left = x === X0, tx = left ? x - R - 13 : x + R + 13, an = left ? 'end' : 'start';
      const inner = `${p ? ring(x, y, R, p.h, st) : `<circle class="lr" cx="${x}" cy="${y}" r="${R}"/>`}${st === 'act' ? `<circle class="lh" cx="${x}" cy="${y}" r="${R - 3}"/>` : ''}
        <g class="li" transform="translate(${x - 18} ${y - 18}) scale(1.5)">${ICON[k]}</g>
        <text class="ln" x="${tx}" y="${p ? y - 1 : y + 6}" text-anchor="${an}">${esc(name)}</text>${p ? `<text class="lw ${st}" x="${tx}" y="${y + 18}" text-anchor="${an}">${esc(p.word)}</text>` : ''}`;
      return p ? `<g class="lnode ${st}${on ? ' on' : ''}" data-part="${k}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${esc(name)}: ${esc(p.word)}${p.h == null ? '' : ', health ' + p.h}"><rect class="hit" x="${left ? 0 : x - R}" y="${y - R - 6}" width="${X0 + R}" height="${2 * R + 12}"/>${inner}</g>` : `<g class="lnode nt">${inner}</g>`;
    };
    const m = o.mid || {}, cy = (Y0 + Y1) / 2;
    return `<svg class="loop${o.flow ? ' run' : ''}" viewBox="0 0 500 228" role="group" aria-label="The oil’s round trip: tank, pump, arm, filter and back">
      ${pipe(`M${X0} ${Y1 - R}V${Y0 + R}`, 'cold')}${pipe(`M${X0 + R} ${Y0}H${X1 - R}`, 'hot')}${pipe(`M${X1} ${Y0 + R}V${Y1 - R}`, 'ret')}${pipe(`M${X1 - R} ${Y1}H${X0 + R}`, 'ret')}
      ${node('pump', X0, Y0, 'Pump')}${node('arm', X1, Y0, 'Arm')}${node('filter', X1, Y1, 'Filter')}${node('oil', X0, Y1, 'Oil')}
      ${m.value == null ? '' : `<text class="lml" x="250" y="${cy - 21}" text-anchor="middle">${esc(m.label)}</text><text class="lmv ${m.st || ''}" x="250" y="${cy + 11}" text-anchor="middle">${esc(m.value)}<tspan class="lmu" dx="5">${esc(m.unit || '')}</tspan></text>${m.note ? `<text class="lml" x="250" y="${cy + 31}" text-anchor="middle">${esc(m.note)}</text>` : ''}`}
    </svg>`;
  };

  /* o: { r: { t, l, d, v, q, p, u, k } live readings (number or null), n: their normals, off: [keys off now], run, clear } */
  L.rig = function (o) {
    /* clear water can read a hair below zero */
    const clip = x => Object.assign({}, x, x && x.u < 0 ? { u: 0 } : {}), r = clip(o.r), n = clip(o.n), off = new Set(o.off || []), f = (v, d) => (typeof v === 'number' ? v.toFixed(d) : '–');
    const lv = typeof r.l === 'number' ? Math.max(0, Math.min(100, r.l)) : null;
    /* one reading: name, value, what is normal here */
    const tag = (k, x, y, name, d, unit, anchor) => `<g class="rtg${off.has(k) ? ' off' : ''}" text-anchor="${anchor || 'start'}"><text class="rl" x="${x}" y="${y}">${esc(name)}</text><text class="rv" x="${x}" y="${y + 25}">${f(r[k], d)}<tspan class="ru" dx="4">${esc(unit)}</tspan></text><text class="rn" x="${x}" y="${y + 41}">${typeof n[k] === 'number' ? 'normal ' + f(n[k], d) : ''}</text></g>`;
    const yT = 96, yB = 250, top = lv == null ? yB : yB - (yB - yT - 14) * lv / 100, on = r.d == null ? '–' : r.d <= 0 ? 'Off' : r.d >= 99.5 ? 'On' : r.d.toFixed(0) + ' %';
    const turbid = typeof r.u === 'number' && r.u >= 10;
    return `<svg class="loop rigl${o.run ? ' run' : ''}" viewBox="0 0 860 330" role="img" aria-label="The rig’s water loop with its live readings">
      ${pipe('M180 238H232V296H318V262', 'cold')}${pipe('M342 192V70H480', 'hot')}${pipe('M520 70H606', 'hot')}${pipe('M654 70H738V120', 'ret')}${pipe('M738 206V312H22V44H88V104', 'ret')}
      ${lv == null ? '' : `<path class="wat${turbid ? ' tb' : ''}" d="M62 ${Math.min(top, yB - 13).toFixed(1)}V${yB - 12}a12 12 0 0 0 12 12H166a12 12 0 0 0 12-12V${Math.min(top, yB - 13).toFixed(1)}Z"/>`}
      <path class="cup" d="M60 ${yT}V${yB - 10}a12 12 0 0 0 12 12H168a12 12 0 0 0 12-12V${yT}"/>
      <g class="rpt${off.has('t') ? ' off' : ''}"><path d="M112 96V196"/><circle cx="112" cy="202" r="5"/></g>
      <g class="rpt${off.has('l') ? ' off' : ''}"><rect x="54" y="86" width="132" height="10" rx="3"/><rect x="130" y="69" width="38" height="17" rx="3"/></g>
      <g class="rpump${off.has('v') ? ' off' : ''}"><circle cx="330" cy="227" r="36"/><g class="rot"><path d="M330 227V202M330 227l21.6 12.5M330 227l-21.6 12.5"/></g><circle cx="330" cy="227" r="6"/></g>
      <g class="rpt${off.has('q') ? ' off' : ''}"><circle cx="630" cy="70" r="25"/><path d="M618 78a14 14 0 1 1 24 0M630 72l7-8"/></g>
      <g class="rpt"><path d="M486 52v13M480 52h12M486 88V75M480 88h12"/><rect x="480" y="64" width="40" height="12" rx="6"/></g>
      <g class="rpt${off.has('u') || off.has('k') ? ' off' : ''}"><rect x="714" y="120" width="48" height="86" rx="9"/><path class="beam" d="M700 163h76"/><circle class="las" cx="698" cy="163" r="5"/></g>
      ${tag('t', 196, 112, 'Water', 1, '°C')}${tag('l', 196, 186, 'Level', 0, '%')}
      <g class="rtg"><text class="rl" x="384" y="194">Pump</text><text class="rv" x="384" y="219">${on}</text></g>${tag('v', 384, 244, 'Shaking', 2, 'mm/s')}
      ${tag('p', 366, 108, 'Pressure (worked out)', 1, 'kPa')}
      ${tag('q', 590, 122, 'Flow', 2, 'L/min')}
      ${tag('u', 690, 236, turbid ? 'Turbid water' : 'Clear water', 1, '%', 'end')}${tag('k', 846, 236, 'Bubbles', 1, '%', 'end')}
      <text class="rl" x="500" y="42" text-anchor="middle">Pinch here</text>
    </svg>`;
  };
})();
