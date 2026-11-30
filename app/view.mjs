export const esc = (s) =>
  String(s ?? "").replace(
    /[<>&"']/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function chart(rows, xKey, series, xLabel, yLabel, integerX = false) {
  const W = 800,
    H = 295,
    L = 82,
    R = 25,
    T = 22,
    B = 48;
  const xs = rows.map((r) => r[xKey]).filter(Number.isFinite),
    ys = rows
      .flatMap((r) => series.map((s) => r[s.key]))
      .filter(Number.isFinite);
  if (!xs.length || !ys.length) return "";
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
  const pad = (y1 - y0 || Math.abs(y0) * 0.05 || 1) * 0.08;
  y0 -= pad;
  y1 += pad;
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R),
    Y = (v) => T + ((y1 - v) / (y1 - y0)) * (H - B - T);
  const fmt = (x) => Number(x.toPrecision(5));
  let grid = "";
  const ticks = new Set();
  for (let i = 0; i < 5; i++) {
    const y = y0 + ((y1 - y0) * i) / 4;
    grid +=
      '<path stroke="#dde3df" d="M' +
      L +
      " " +
      Y(y) +
      " H" +
      (W - R) +
      '"/><text x="' +
      (L - 9) +
      '" y="' +
      (Y(y) + 4) +
      '" text-anchor="end">' +
      fmt(y) +
      "</text>";
    const position = x0 + ((x1 - x0) * i) / 4;
    const tick = integerX ? Math.round(position) : position;
    if (tick >= x0 && tick <= x1) ticks.add(tick);
  }
  for (const x of ticks) {
    grid +=
      '<text x="' +
      X(x) +
      '" y="' +
      (H - B + 21) +
      '" text-anchor="middle">' +
      fmt(x) +
      "</text>";
  }
  const paths = series
    .map((s) => {
      const points = rows
        .filter((r) => Number.isFinite(r[xKey]) && Number.isFinite(r[s.key]))
        .map((r) => [X(r[xKey]), Y(r[s.key])]);
      if (!points.length) return "";
      return (
        '<polyline fill="none" stroke="' +
        s.color +
        '" stroke-width="2.5" points="' +
        points.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ") +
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
                  '"/>',
              )
              .join("")
          : "")
      );
    })
    .join("");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 295" role="img" aria-label="' +
    esc(yLabel) +
    '" font-family="Arial,sans-serif" font-size="12" fill="#43564d"><rect width="800" height="295" fill="#fff"/>' +
    grid +
    paths +
    '<text x="435" y="288" text-anchor="middle">' +
    esc(xLabel) +
    '</text><text transform="translate(17 141) rotate(-90)" text-anchor="middle">' +
    esc(yLabel) +
    "</text></svg>"
  );
}
