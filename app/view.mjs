export const esc = (s) =>
  String(s ?? "").replace(
    /[<>&"']/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const W = 800,
  H = 295,
  L = 82,
  R = 25,
  T = 22,
  B = 48;
const short = (x) => Number(x.toPrecision(5));

/**
 * Shared geometry of a line chart. options.log plots |value| on a decade axis;
 * options.threshold ({ value, label }) keeps a criterion inside the plotted range.
 */
function plot(rows, xKey, series, { log = false, threshold } = {}) {
  const level = (v) =>
    !Number.isFinite(v) || (log && v === 0)
      ? NaN
      : log
        ? Math.log10(Math.abs(v))
        : v;
  const xs = rows.map((r) => r[xKey]).filter(Number.isFinite),
    ys = rows
      .flatMap((r) => series.map((s) => level(r[s.key])))
      .filter(Number.isFinite);
  if (!xs.length || !ys.length) return null;
  const limit = threshold ? level(threshold.value) : NaN;
  if (Number.isFinite(limit)) ys.push(limit);
  const extent = (a) =>
    a.reduce(
      ([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)],
      [Infinity, -Infinity],
    );
  let [x0, x1] = extent(xs),
    [y0, y1] = extent(ys);
  if (x0 === x1) {
    x0 -= 0.5;
    x1 += 0.5;
  }
  const pad = (y1 - y0 || (log ? 1 : Math.abs(y0) * 0.05) || 1) * 0.08;
  y0 -= pad;
  y1 += pad;
  const ticks = [];
  if (log) {
    const first = Math.ceil(y0),
      last = Math.floor(y1),
      step = Math.max(1, Math.ceil((last - first) / 5));
    for (let power = first; power <= last; power += step)
      ticks.push({ at: power, text: "1e" + power });
  }
  if (ticks.length < 2) {
    ticks.length = 0;
    for (let i = 0; i < 5; i++) {
      const at = y0 + ((y1 - y0) * i) / 4;
      ticks.push({ at, text: log ? (10 ** at).toExponential(1) : short(at) });
    }
  }
  const X = (value) => L + ((value - x0) / (x1 - x0)) * (W - L - R),
    Y = (at) => T + ((y1 - at) / (y1 - y0)) * (H - B - T);
  return { x0, x1, ticks, limit, X, Y, level };
}

export function chart(
  rows,
  xKey,
  series,
  xLabel,
  yLabel,
  integerX = false,
  options = {},
) {
  const p = plot(rows, xKey, series, options);
  if (!p) return "";
  const { x0, x1, X, Y, level, limit } = p;
  let grid = p.ticks
    .map(
      ({ at, text }) =>
        '<path class="grid" stroke="#e3e6ea" d="M' +
        L +
        " " +
        Y(at) +
        " H" +
        (W - R) +
        '"/><text x="' +
        (L - 9) +
        '" y="' +
        (Y(at) + 4) +
        '" text-anchor="end">' +
        text +
        "</text>",
    )
    .join("");
  const columns = [];
  const step = integerX
    ? Math.max(1, Math.ceil((x1 - x0) / 6))
    : (x1 - x0) / 4;
  for (let i = 0; i < 7; i++) {
    const tick = (integerX ? Math.ceil(x0) : x0) + step * i;
    if (tick <= x1 + step * 1e-9) columns.push(tick);
  }
  for (const x of columns)
    grid +=
      '<text x="' +
      X(x) +
      '" y="' +
      (H - B + 21) +
      '" text-anchor="middle">' +
      short(x) +
      "</text>";
  const criterion = Number.isFinite(limit)
    ? '<path class="threshold" stroke="#b3261e" stroke-width="1.5" stroke-dasharray="6 4" d="M' +
      L +
      " " +
      Y(limit) +
      " H" +
      (W - R) +
      '"/><text class="threshold-label" x="' +
      (L + 6) +
      '" y="' +
      (Y(limit) - 6) +
      '">' +
      esc(options.threshold.label) +
      "</text>"
    : "";
  const lines = series
    .map((s, index) => {
      const points = rows
        .map((r) => [r[xKey], level(r[s.key])])
        .filter((pair) => pair.every(Number.isFinite))
        .map(([x, y]) => [X(x), Y(y)]);
      if (!points.length) return "";
      const mark = '" data-series="' + (index + 1) + '"';
      return (
        '<polyline fill="none" stroke="' +
        s.color +
        mark +
        ' stroke-width="2" stroke-linejoin="round" points="' +
        points.map((q) => q.map((v) => v.toFixed(2)).join(",")).join(" ") +
        '"/>' +
        (points.length <= 100
          ? points
              .map(
                ([x, y]) =>
                  '<circle cx="' +
                  x +
                  '" cy="' +
                  y +
                  '" r="3" fill="' +
                  s.color +
                  mark +
                  "/>",
              )
              .join("")
          : "")
      );
    })
    .join("");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 295" role="img" aria-label="' +
    esc(yLabel) +
    '" font-family="-apple-system,Helvetica,Arial,sans-serif" font-size="12" fill="#4a5260"><rect width="800" height="295" fill="#fff"/>' +
    grid +
    criterion +
    lines +
    '<text x="435" y="288" text-anchor="middle">' +
    esc(xLabel) +
    '</text><text transform="translate(17 141) rotate(-90)" text-anchor="middle">' +
    esc(yLabel) +
    "</text></svg>"
  );
}

/** Crosshair readout for a chart already drawn in box; works with pointer and arrow keys. */
export function attachReadout(box, rows, xKey, series, xLabel, options = {}) {
  const svg = box?.querySelector("svg"),
    p = svg && plot(rows, xKey, series, options);
  if (!p) return;
  const points = rows.filter(
    (r) =>
      Number.isFinite(r[xKey]) &&
      series.some((s) => Number.isFinite(p.level(r[s.key]))),
  );
  const doc = box.ownerDocument,
    line = doc.createElementNS("http://www.w3.org/2000/svg", "path"),
    tip = doc.createElement("div");
  line.setAttribute("class", "crosshair");
  tip.className = "readout";
  tip.hidden = true;
  svg.append(line);
  box.append(tip);
  svg.setAttribute("tabindex", "0");
  let index = -1;
  const hide = () => {
    index = -1;
    tip.hidden = true;
    line.removeAttribute("d");
  };
  const show = (next) => {
    index = Math.max(0, Math.min(points.length - 1, next));
    const row = points[index],
      x = p.X(row[xKey]);
    line.setAttribute("d", "M" + x + " " + T + " V" + (H - B));
    tip.replaceChildren();
    for (const s of series) {
      if (!Number.isFinite(row[s.key])) continue;
      const item = doc.createElement("div"),
        value = doc.createElement("b"),
        name = doc.createElement("span");
      value.textContent = String(row[s.key]);
      name.textContent = s.label ?? s.key;
      item.append(value, name);
      tip.append(item);
    }
    const where = doc.createElement("small");
    where.textContent = xLabel + " " + short(row[xKey]);
    tip.append(where);
    tip.hidden = false;
    const share = x / W;
    tip.style.left = share * 100 + "%";
    tip.style.transform =
      share > 0.6 ? "translateX(calc(-100% - 10px))" : "translateX(10px)";
  };
  svg.onpointermove = (event) => {
    const area = svg.getBoundingClientRect(),
      at = ((event.clientX - area.left) / area.width) * W;
    let nearest = 0;
    points.forEach((r, i) => {
      if (
        Math.abs(p.X(r[xKey]) - at) < Math.abs(p.X(points[nearest][xKey]) - at)
      )
        nearest = i;
    });
    show(nearest);
  };
  svg.onpointerleave = svg.onblur = hide;
  svg.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === "Escape") hide();
    if (!step) return;
    event.preventDefault();
    show(index < 0 ? (step > 0 ? 0 : points.length - 1) : index + step);
  };
}
