// Shared example data, formatting, shell and chart helpers for the Accountable mockups.
// The figures are examples. The app's sample data follows R9.2 in docs/spec.md.

const TODAY = new Date(2026, 11, 16); // Dec 16, 2026

const STAGES = [
  { key: "new", name: "New", prob: 5, color: "#118AB2", open: true },
  { key: "qualified", name: "Qualified", prob: 20, color: "#FFC145", open: true },
  { key: "proposal", name: "Proposal", prob: 40, color: "#F78C6B", open: true },
  { key: "negotiation", name: "Negotiation", prob: 70, color: "#073B4C", open: true },
  { key: "won", name: "Won", prob: 100, color: "#06D6A0", open: false },
  { key: "lost", name: "Lost", prob: 0, color: "#CDD8DB", open: false },
];
const STAGE = Object.fromEntries(STAGES.map((s) => [s.key, s]));

// [name, organization, main contact or null, stage, value, close date, probability set by hand]
const DEAL_ROWS = [
  ["Fleet tracking rollout", "Ironbridge Logistics", "Marcus Okafor", "new", 48000, "2027-02-20"],
  ["Patient portal", "Halcyon Health", "Priya Nair", "new", 36000, "2027-03-10"],
  ["Guest wifi upgrade", "Driftwood Hotels", "Elena Rossi", "new", 22000, "2027-03-28"],
  ["Store analytics pilot", "Lumen Retail", "Tom Becker", "new", 12500, "2027-01-30"],
  ["Site safety training", "Granite Peak Construction", null, "new", 8000, "2027-02-05"],
  ["Solar monitoring", "Kestrel Energy", "Hannah Weiss", "qualified", 72000, "2027-02-12"],
  ["Clinic scheduling system", "Brightwater Dental", "Sarah Lin", "qualified", 54000, "2027-01-15"],
  ["Learning platform", "Fernhill Schools", "Grace Adeyemi", "qualified", 41000, "2027-03-01"],
  ["Contract review service", "Juniper Legal", "David Mensah", "qualified", 18500, "2026-12-10"],
  ["Brand refresh", "Copperline Studio", "Leo Martins", "qualified", 15000, "2027-01-22"],
  ["Data warehouse build", "Evergreen Analytics", "Raj Patel", "proposal", 95000, "2026-12-05"],
  ["Warehouse scanners", "Ironbridge Logistics", "Marcus Okafor", "proposal", 63000, "2027-01-09"],
  ["Booking engine", "Driftwood Hotels", "Elena Rossi", "proposal", 38000, "2027-01-28", 50],
  ["Point of sale refresh", "Lumen Retail", "Tom Becker", "proposal", 27500, "2026-12-20"],
  ["Telehealth expansion", "Halcyon Health", "Priya Nair", "negotiation", 120000, "2026-12-31"],
  ["Grid analytics", "Kestrel Energy", "Hannah Weiss", "negotiation", 84000, "2026-11-28"],
  ["Smart building controls", "Granite Peak Construction", "Victor Hale", "negotiation", 58000, "2026-12-22"],
  ["Document automation", "Juniper Legal", "Amara Cole", "negotiation", 32000, "2027-01-05"],
  ["Annual support plan", "Brightwater Dental", "Sarah Lin", "won", 21000, "2026-12-11"],
  ["Analytics dashboards", "Evergreen Analytics", "Raj Patel", "won", 26000, "2026-12-03"],
  ["Campus network", "Fernhill Schools", "Grace Adeyemi", "won", 39000, "2026-11-20"],
  ["Fleet leasing", "Ironbridge Logistics", "Marcus Okafor", "lost", 44000, "2026-12-08"],
  ["Website rebuild", "Copperline Studio", "Leo Martins", "lost", 16500, "2026-11-25"],
];

function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const DEALS = DEAL_ROWS.map(([name, org, contact, stage, value, close, prob], i) => {
  const probability = prob ?? STAGE[stage].prob;
  const closeDate = parseDate(close);
  return {
    id: i + 1, name, org, contact, stage, value, close: closeDate, probability,
    expected: Math.floor((value * probability) / 100 + 0.5),
    late: STAGE[stage].open && closeDate < TODAY,
  };
});

const OPEN_DEALS = DEALS.filter((d) => STAGE[d.stage].open);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const OPEN_TOTAL = sum(OPEN_DEALS.map((d) => d.value));
const OPEN_EXPECTED = sum(OPEN_DEALS.map((d) => d.expected));
const LATE_DEALS = OPEN_DEALS.filter((d) => d.late);

function stageTotals(key) {
  const ds = DEALS.filter((d) => d.stage === key);
  return { count: ds.length, value: sum(ds.map((d) => d.value)), expected: sum(ds.map((d) => d.expected)) };
}

// Last 12 months, Jan to Dec 2026. December is the current month, so far.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const REVENUE_WON = [18000, 0, 24500, 42000, 15000, 0, 36500, 51000, 28000, 64500, 39000, 47000];
const DEALS_WON = [1, 0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 2];
const DEALS_LOST = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1];
const REVENUE_WON_TOTAL = sum(REVENUE_WON);
const DEALS_WON_TOTAL = sum(DEALS_WON);

// Value of the deals created in the range that reached each stage.
const FUNNEL = [
  { key: "new", value: 1180000, count: 34 },
  { key: "qualified", value: 865000, count: 25 },
  { key: "proposal", value: 604000, count: 18 },
  { key: "negotiation", value: 452000, count: 13 },
  { key: "won", value: 331500, count: 11 },
];

// [description, type, on (record name), date, kind of record]
const FOLLOW_UPS = [
  ["Send revised quote", "email", "Data warehouse build", "2026-12-09", "deal"],
  ["Call about budget sign-off", "call", "Hannah Weiss", "2026-12-12", "contact"],
  ["Chase signed contract", "call", "Grid analytics", "2026-12-14", "deal"],
  ["Prep demo for the clinic team", "note", "Clinic scheduling system", "2026-12-16", "deal"],
  ["Check in after the holidays", "call", "Elena Rossi", "2026-12-18", "contact"],
  ["Send the logistics case study", "email", "Warehouse scanners", "2026-12-19", "deal"],
  ["Follow up on the proposal", "email", "Point of sale refresh", "2026-12-22", "deal"],
  ["Book a site visit", "call", "Smart building controls", "2026-12-23", "deal"],
  ["Renewal call", "call", "Sarah Lin", "2026-12-29", "contact"],
].map(([text, type, on, date, kind]) => {
  const d = parseDate(date);
  const days = Math.round((d - TODAY) / 86400000);
  return { text, type, on, date: d, kind, days, group: days < 0 ? "overdue" : days === 0 ? "today" : "soon" };
});
const FOLLOW_UPS_LATER = 2;
const OVERDUE = FOLLOW_UPS.filter((f) => f.group === "overdue");

// [type, description, on, days ago, time]
const RECENT = [
  ["call", "Call with Priya Nair about rollout dates", "Telehealth expansion", 0, "10:20 AM"],
  ["stage", "Moved from Qualified to Proposal", "Point of sale refresh", 0, "9:05 AM"],
  ["email", "Sent three pricing options", "Booking engine", 1, "4:40 PM"],
  ["note", "Raj wants a phased plan, starting with finance", "Data warehouse build", 1, "11:10 AM"],
  ["stage", "Moved from Proposal to Negotiation", "Document automation", 4, "2:30 PM"],
  ["stage", "Moved from Negotiation to Won", "Annual support plan", 5, "3:00 PM"],
  ["call", "Kick-off call booked for January", "Sarah Lin", 5, "10:15 AM"],
  ["email", "Shared the contract draft", "Grid analytics", 6, "1:45 PM"],
  ["note", "Budget approved for the first quarter", "Hannah Weiss", 7, "9:30 AM"],
  ["stage", "Moved from Proposal to Lost", "Fleet leasing", 8, "5:20 PM"],
].map(([type, text, on, ago, time]) => ({ type, text, on, ago, time }));

// Formatting
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
function moneyShort(n) {
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1) + "M";
  if (n >= 1e3) return "$" + Math.round(n / 1e3) + "k";
  return "$" + n;
}
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateShort = (d) => `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`;
const dateLong = (d) => `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
function agoText(days, time) {
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return `${days} days ago`;
}
function dueText(f) {
  if (f.days < 0) return `${-f.days} day${f.days === -1 ? "" : "s"} late`;
  if (f.days === 0) return "Today";
  return dateShort(f.date);
}
const initials = (name) => (name ? name.split(" ").map((p) => p[0]).join("") : "");

// Icons, drawn in the style of lucide-react (stroke 2, 24 grid)
const ICON_PATHS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  orgs: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
  contacts: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  deals: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  pipeline: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v9"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  call: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8"/>',
  stage: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
};
const icon = (name, extra = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICON_PATHS[name]}</svg>`;
const tick = (done = false) =>
  `<span class="tick ${done ? "done" : ""}" role="checkbox" aria-checked="${done}">${done ? icon("check", 'width="12" height="12" style="color:#073B4C"') : ""}</span>`;
const typeIcon = (type) => `<span class="type-icon ${type}">${icon(type)}</span>`;
const stageChip = (key) => `<span class="chip stage"><span class="dot" style="background:${STAGE[key].color}"></span>${STAGE[key].name}</span>`;

// App shell: sidebar and top bar around a screen's content
function shell(active, inner) {
  const nav = [
    ["dashboard", "Dashboard"], ["orgs", "Organizations"], ["contacts", "Contacts"],
    ["deals", "Deals"], ["pipeline", "Pipeline"],
  ].map(([k, label]) => `<a class="nav-item ${k === active ? "active" : ""}">${icon(k)}${label}</a>`).join("");
  return `
    <aside class="sidebar">
      <div class="wordmark"><span class="wordmark-mark"><span></span></span>Accountable</div>
      ${nav}
      <div class="sidebar-foot">Sample data</div>
    </aside>
    <div class="main">
      <div class="topbar">
        <div class="search">${icon("search")}Search organizations, contacts, deals<span class="kbd">/</span></div>
        <div class="topbar-date">${dateLong(TODAY)}</div>
      </div>
      <div class="content">${inner}</div>
    </div>`;
}

// Charts. Each helper returns an SVG string drawn at the given size.

function niceMax(v) {
  const steps = [10000, 20000, 25000, 50000, 100000, 200000, 250000, 500000];
  for (const s of steps) if (v <= s * 4) return Math.ceil(v / s) * s;
  return Math.ceil(v / 1e6) * 1e6;
}

// Revenue won per month: a 2px Midnight line over a solid Sea Green area. The current month is dashed.
function lineChart(w, h, opts = {}) {
  const { values = REVENUE_WON, labels = MONTHS, padL = 8, padR = 52, padT = 12, padB = 26, edge = false, fill = "#06D6A0", gridOnFill = false, soFarLabel = true } = opts;
  const max = niceMax(Math.max(...values));
  const iw = w - padL - padR, ih = h - padT - padB;
  const x = (i) => padL + (iw * i) / (values.length - 1);
  const y = (v) => padT + ih - (ih * v) / max;
  const pts = values.map((v, i) => [x(i), y(v)]);
  const line = (ps) => ps.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const base = edge ? h : padT + ih;
  const areaLeft = edge ? 0 : padL, areaRight = edge ? w : x(values.length - 1);
  const area = `M${areaLeft},${base} L${areaLeft},${pts[0][1]} ${line(pts).replace(/^M/, "L")} L${areaRight},${pts[pts.length - 1][1]} L${areaRight},${base} Z`;
  let grid = "";
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, gy = y(v);
    if (i > 0) grid += `<line x1="${padL}" x2="${w - padR + 8}" y1="${gy}" y2="${gy}" stroke="${gridOnFill ? "rgb(7 59 76 / 14%)" : "#E3EAEC"}" stroke-width="1"/>`;
    // Over the fill, axis labels are in ink: muted ink on Sea Green would be too faint.
    grid += `<text x="${w - padR + 14}" y="${gy + 4}" ${edge ? 'class="ink"' : ""}>${moneyShort(v)}</text>`;
  }
  const xl = labels.map((m, i) => `<text x="${x(i)}" y="${edge ? h - 10 : h - 6}" text-anchor="middle" ${edge ? 'class="ink"' : ""}>${m}</text>`).join("");
  const solid = line(pts.slice(0, -1));
  const last = line(pts.slice(-2));
  const lp = pts[pts.length - 1];
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Revenue won per month">
    <path d="${area}" fill="${fill}"/>
    ${grid}
    <path d="${solid}" fill="none" stroke="#073B4C" stroke-width="2" stroke-linejoin="round"/>
    <path d="${last}" fill="none" stroke="#073B4C" stroke-width="2" stroke-dasharray="5 4"/>
    <circle cx="${lp[0]}" cy="${lp[1]}" r="4" fill="#073B4C"/>
    ${soFarLabel ? `<text x="${lp[0] - 8}" y="${lp[1] - 10}" text-anchor="end" class="ink">${moneyShort(values[values.length - 1])} so far</text>` : ""}
    ${xl}
  </svg>`;
}

// Deals won and lost per month: Won in Sea Green, Lost in neutral grey. The current month is a lighter tint.
function barChart(w, h, opts = {}) {
  const { won = DEALS_WON, lost = DEALS_LOST, labels = MONTHS, padL = 8, padR = 28, padT = 18, padB = 26, single = false } = opts;
  const max = Math.max(3, ...won, ...lost);
  const iw = w - padL - padR, ih = h - padT - padB;
  const slot = iw / won.length;
  const bw = single ? Math.min(18, slot * 0.5) : Math.min(10, slot * 0.3);
  const y = (v) => padT + ih - (ih * v) / max;
  let out = "";
  for (let i = 1; i <= max; i++) {
    out += `<line x1="${padL}" x2="${w - padR + 6}" y1="${y(i)}" y2="${y(i)}" stroke="#E3EAEC"/>`;
    out += `<text x="${w - padR + 12}" y="${y(i) + 4}">${i}</text>`;
  }
  const bar = (bx, v, color) => {
    if (!v) return `<rect x="${bx}" y="${padT + ih - 2}" width="${bw}" height="2" rx="1" fill="#E3EAEC"/>`;
    const top = y(v), bh = padT + ih - top;
    return `<path d="M${bx},${padT + ih} V${top + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${padT + ih} Z" fill="${color}"/>`;
  };
  won.forEach((v, i) => {
    const cx = padL + slot * i + slot / 2;
    const current = i === won.length - 1;
    if (single) {
      out += bar(cx - bw / 2, v, current ? "#82EBCF" : "#06D6A0");
    } else {
      out += bar(cx - bw - 1, v, current ? "#82EBCF" : "#06D6A0");
      out += bar(cx + 1, lost[i], current ? "#E4EBED" : "#CDD8DB");
    }
    // Label every other month when the slots are too narrow, always keeping the current month.
    if (slot >= 34 || i % 2 === (won.length - 1) % 2) out += `<text x="${cx}" y="${h - 6}" text-anchor="middle">${labels[i]}</text>`;
    if (current) out += `<text x="${cx}" y="${padT - 6}" text-anchor="middle" class="ink sans" style="font-size:11px">so far</text>`;
  });
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Deals won and lost per month">${out}</svg>`;
}

// Top-down funnel of the value that reached each stage. Labels sit to the right, in ink.
function funnelChart(w, h, opts = {}) {
  const { labelW = 150, gap = 2, data = FUNNEL } = opts;
  const fw = w - labelW - 12;
  const segH = (h - gap * (data.length - 1)) / data.length;
  const max = data[0].value;
  const cx = fw / 2;
  let out = "";
  data.forEach((s, i) => {
    const top = (fw * s.value) / max;
    const next = i < data.length - 1 ? (fw * data[i + 1].value) / max : top * 0.78;
    const y0 = i * (segH + gap), y1 = y0 + segH;
    const r = 4;
    out += `<path d="M${cx - top / 2 + r},${y0} H${cx + top / 2 - r} Q${cx + top / 2},${y0} ${cx + top / 2 - 0.6},${y0 + r} L${cx + next / 2},${y1} H${cx - next / 2} L${cx - top / 2 + 0.6},${y0 + r} Q${cx - top / 2},${y0} ${cx - top / 2 + r},${y0} Z" fill="${STAGE[s.key].color}"/>`;
    const ly = y0 + segH / 2;
    out += `<line x1="${cx + (top + next) / 4 + 6}" x2="${fw + 6}" y1="${ly}" y2="${ly}" stroke="#B9C9CE" stroke-dasharray="1 3"/>`;
    out += `<text x="${fw + 12}" y="${ly - 3}" class="ink sans" style="font-size:13px;font-weight:600">${STAGE[s.key].name}</text>`;
    out += `<text x="${fw + 12}" y="${ly + 13}" class="ink">${money(s.value)}</text>`;
    if (i > 0) {
      const pct = Math.round((s.value / data[i - 1].value) * 100) + "%";
      const py = y0 - gap / 2;
      out += `<rect x="${w - 40}" y="${py - 9}" width="40" height="18" rx="9" fill="#F0F4F5"/>`;
      out += `<text x="${w - 20}" y="${py + 4}" text-anchor="middle" style="font-size:11px">${pct}</text>`;
    }
  });
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Sales funnel">${out}</svg>`;
}

// Open pipeline split by stage: blocks sized by value, with 2px gaps.
function pipelineBar(w, h, opts = {}) {
  const { labels = false, minW = 0 } = opts;
  const open = STAGES.filter((s) => s.open).map((s) => ({ s, ...stageTotals(s.key) }));
  const total = sum(open.map((o) => o.value));
  const gap = 2;
  const avail = w - gap * (open.length - 1);
  let widths = open.map((o) => Math.max(minW, (avail * o.value) / total));
  const scale = avail / sum(widths);
  widths = widths.map((x) => x * scale);
  let x = 0, out = "";
  open.forEach((o, i) => {
    const bw = widths[i];
    const r = 6;
    const left = i === 0, right = i === open.length - 1;
    // With labels on it, New uses the chip shade so its small white text passes contrast (D2.2).
    const fill = labels && o.s.key === "new" ? "#107FA4" : o.s.color;
    out += `<path d="M${x + (left ? r : 0)},0 H${x + bw - (right ? r : 0)} ${right ? `Q${x + bw},0 ${x + bw},${r} V${h - r} Q${x + bw},${h} ${x + bw - r},${h}` : `V${h}`} H${x + (left ? r : 0)} ${left ? `Q${x},${h} ${x},${h - r} V${r} Q${x},0 ${x + r},0` : `V0`} Z" fill="${fill}"/>`;
    if (labels) {
      const tc = o.s.key === "negotiation" ? "#CDD8DB" : o.s.key === "new" ? "#FFFFFF" : "#073B4C";
      out += `<text x="${x + 12}" y="22" class="sans" style="fill:${tc};font-size:13px;font-weight:600">${o.s.name}</text>`;
      out += `<text x="${x + 12}" y="42" style="fill:${tc};font-size:14px;font-weight:500">${moneyShort(o.value)}</text>`;
      out += `<text x="${x + 12}" y="60" class="sans" style="fill:${tc};font-size:12px">${o.count} deals</text>`;
    }
    x += bw + gap;
  });
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Open pipeline by stage">${out}</svg>`;
}

// Draws every [data-chart] element at its laid-out size.
function mountCharts(root = document) {
  root.querySelectorAll("[data-chart]").forEach((el) => {
    const w = Math.floor(el.clientWidth), h = Math.floor(el.clientHeight);
    const opts = el.dataset.opts ? JSON.parse(el.dataset.opts) : {};
    const fn = { line: lineChart, bars: barChart, funnel: funnelChart, pipeline: pipelineBar }[el.dataset.chart];
    el.innerHTML = fn(w, h, opts);
  });
}
