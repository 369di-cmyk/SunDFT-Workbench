import { cart } from "./core/inputs.mjs";
import { fractionalToCartesian } from "./core/lattice.mjs";
export const colors = {
  Ru: "#478b91",
  O: "#e37965",
  Li: "#9a86bd",
  S: "#d9b751",
  Ti: "#7791b8",
  Fe: "#bd805e",
  C: "#636968",
  H: "#e8e9e2",
  Si: "#ae9776",
};
export const esc = (s) =>
  String(s ?? "").replace(
    /[<>&"']/g,
    (c) =>
      ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function viewer(canvas, s, settings, onPick) {
  const ctx = canvas.getContext("2d");
  let dots = [],
    drag = null;
  const V = s.cell.vectors;
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.scale(dpr, dpr);
    const style = getComputedStyle(canvas),
      bg = style.getPropertyValue("--view").trim() || "#172c31",
      ink = style.getPropertyValue("--line3d").trim() || "#b6cccc";
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const center = [0, 1, 2].map((k) => V.reduce((v, r) => v + r[k] * 0.5, 0));
    let max = 0;
    for (const i of [0, 1])
      for (const j of [0, 1])
        for (const k of [0, 1]) {
          const p = fractionalToCartesian(s.cell, [i, j, k]);
          max = Math.max(max, Math.hypot(...p.map((v, l) => v - center[l])));
        }
    const scale = ((Math.min(w, h) * 0.35) / (max || 1)) * settings.zoom,
      cy = Math.cos(settings.yaw),
      sy = Math.sin(settings.yaw),
      cx = Math.cos(settings.pitch),
      sx = Math.sin(settings.pitch);
    function pr(p) {
      const [x, y, z] = p.map((v, i) => v - center[i]);
      const X = cy * x - sy * y,
        Y = sy * x + cy * y;
      return [
        w * 0.5 + X * scale,
        h * 0.52 - (Y * sx + z * cx) * scale,
        Y * cx - z * sx,
      ];
    }
    const corners = [];
    for (let i = 0; i < 8; i++)
      corners.push(
        pr(fractionalToCartesian(s.cell, [i & 1, (i >> 1) & 1, (i >> 2) & 1])),
      );
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 8; i++)
      for (const bit of [1, 2, 4])
        if (!(i & bit)) {
          ctx.beginPath();
          ctx.moveTo(...corners[i].slice(0, 2));
          ctx.lineTo(...corners[i | bit].slice(0, 2));
          ctx.stroke();
        }
    ctx.globalAlpha = 1;
    for (const [j, key, color] of [
      [1, "a", "#f19f84"],
      [2, "b", "#a5c98f"],
      [4, "c", "#8bbcd3"],
    ]) {
      const p = corners[j];
      ctx.fillStyle = color;
      ctx.font = "bold 13px monospace";
      ctx.fillText(key, p[0] + 7, p[1] - 6);
    }
    const pts = [];
    for (let index = 0; index < s.atoms.length; index++) {
      const atom = s.atoms[index];
      const f = atom.f.map((v) => ((v % 1) + 1) % 1);
      const opts = f.map((v) =>
        settings.images && s.atoms.length < 350 && Math.min(v, 1 - v) < 1e-7
          ? [0, 1]
          : [v],
      );
      for (const x of opts[0])
        for (const y of opts[1])
          for (const z of opts[2]) {
            const p = fractionalToCartesian(s.cell, [x, y, z]);
            pts.push({ v: pr(p), p, index, atom });
          }
    }
    if (settings.links && pts.length <= 450) {
      ctx.lineWidth = Math.max(1, Math.min(3, scale * 0.065));
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.32;
      for (let i = 0; i < pts.length; i++)
        for (let j = 0; j < i; j++) {
          const a = pts[i],
            b = pts[j];
          const d = Math.hypot(...a.p.map((x, k) => x - b.p[k]));
          if (d > 0.25 && d <= settings.cutoff) {
            ctx.beginPath();
            ctx.moveTo(...a.v.slice(0, 2));
            ctx.lineTo(...b.v.slice(0, 2));
            ctx.stroke();
          }
        }
      ctx.globalAlpha = 1;
    }
    dots = pts.sort((a, b) => b.v[2] - a.v[2]);
    for (const {
      v: [x, y, z],
      atom,
      index,
    } of dots) {
      const r = Math.min(
        18,
        Math.max(3, scale * (atom.el === "O" ? 0.24 : 0.32)),
      );
      const g = ctx.createRadialGradient(x - r * 0.34, y - r * 0.4, 0, x, y, r);
      g.addColorStop(0, "#f2f5ed");
      g.addColorStop(0.32, colors[atom.el] ?? "#899fc7");
      g.addColorStop(1, colors[atom.el] ?? "#899fc7");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
      if (atom.flags.some((b) => !b) || settings.selected.includes(index)) {
        ctx.strokeStyle = settings.selected.includes(index)
          ? "#ffe29b"
          : "#f4f2e4";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x, y, r + 3, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, X: e.clientX, Y: e.clientY };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    settings.yaw += (e.clientX - drag.x) * 0.012;
    settings.pitch -= (e.clientY - drag.y) * 0.012;
    drag.x = e.clientX;
    drag.y = e.clientY;
    draw();
  };
  canvas.onpointerup = (e) => {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.X, e.clientY - drag.Y) < 4) {
      const box = canvas.getBoundingClientRect();
      const hit = [...dots]
        .reverse()
        .find(
          (d) =>
            Math.hypot(
              e.clientX - box.left - d.v[0],
              e.clientY - box.top - d.v[1],
            ) < 17,
        );
      if (hit) onPick(hit.index);
    }
    drag = null;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    settings.zoom = Math.max(
      0.35,
      Math.min(3, settings.zoom * (e.deltaY < 0 ? 1.12 : 0.9)),
    );
    draw();
  };
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  draw();
  return { draw, close: () => observer.disconnect() };
}
export function chart(rows, xKey, series, xLabel, yLabel) {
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
    const x = x0 + ((x1 - x0) * i) / 4;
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
