import { initial } from "./catalog.mjs";
import { defaults } from "./workflows.mjs";
const enc = new TextEncoder();
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (arr) => {
  let v = 0xffffffff;
  for (const b of arr) v = crcTable[(v ^ b) & 255] ^ (v >>> 8);
  return (v ^ 0xffffffff) >>> 0;
};
const join = (arr) => {
  const all = new Uint8Array(arr.reduce((n, b) => n + b.length, 0));
  let n = 0;
  for (const b of arr) {
    all.set(b, n);
    n += b.length;
  }
  return all;
};
function header(len, signature) {
  const data = new Uint8Array(len),
    view = new DataView(data.buffer);
  view.setUint32(0, signature, true);
  return {
    data,
    u16: (o, n) => view.setUint16(o, n, true),
    u32: (o, n) => view.setUint32(o, n, true),
  };
}
export function zip(files) {
  const body = [],
    directory = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    if (
      name.startsWith("/") ||
      name.includes("\\") ||
      name.split("/").some((x) => !x || x === "." || x === "..")
    )
      throw Error("无效的 ZIP 内部路径");
    const path = enc.encode(name),
      data = typeof content === "string" ? enc.encode(content) : content,
      sum = crc(data);
    const h = header(30, 0x04034b50);
    h.u16(4, 20);
    h.u16(6, 0x800);
    h.u16(12, 33);
    h.u32(14, sum);
    h.u32(18, data.length);
    h.u32(22, data.length);
    h.u16(26, path.length);
    body.push(h.data, path, data);
    const c = header(46, 0x02014b50);
    c.u16(4, 20);
    c.u16(6, 20);
    c.u16(8, 0x800);
    c.u16(14, 33);
    c.u32(16, sum);
    c.u32(20, data.length);
    c.u32(24, data.length);
    c.u16(28, path.length);
    c.u32(42, offset);
    directory.push(c.data, path);
    offset += 30 + path.length + data.length;
  }
  const d = join(directory),
    e = header(22, 0x06054b50);
  e.u16(8, directory.length / 2);
  e.u16(10, directory.length / 2);
  e.u32(12, d.length);
  e.u32(16, offset);
  return join([...body, d, e.data]);
}
const xml = (s) =>
  String(s).replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c],
  );
function col(i) {
  let out = "";
  for (i++; i; i = Math.floor((i - 1) / 26))
    out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
  return out;
}
export function tableData(rows) {
  if (!rows?.length) throw Error("没有可导出的数据");
  const keys = Object.keys(rows[0]);
  return [keys, ...rows.map((r) => keys.map((k) => r[k] ?? ""))];
}
export function delimited(rows, sep = ",") {
  return (
    tableData(rows)
      .map((r) =>
        r
          .map((x) => {
            let s = String(x);
            if (typeof x === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
            return s.includes(sep) || /["\r\n]/.test(s)
              ? '"' + s.replaceAll('"', '""') + '"'
              : s;
          })
          .join(sep),
      )
      .join("\r\n") + "\r\n"
  );
}
export function xlsx(rows) {
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
  return zip({
    "[Content_Types].xml":
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels":
      '<Relationships xmlns="' +
      pkg +
      '"><Relationship Id="rId1" Type="' +
      rel +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml":
      '<workbook xmlns="' +
      ns +
      '" xmlns:r="' +
      rel +
      '"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships xmlns="' +
      pkg +
      '"><Relationship Id="rId1" Type="' +
      rel +
      '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml":
      '<worksheet xmlns="' +
      ns +
      '"><sheetData>' +
      tableData(rows)
        .map(
          (r, i) =>
            '<row r="' +
            (i + 1) +
            '">' +
            r
              .map((v, j) => {
                const id = col(j) + (i + 1);
                return typeof v === "number"
                  ? '<c r="' + id + '"><v>' + v + "</v></c>"
                  : '<c r="' +
                      id +
                      '" t="inlineStr"><is><t xml:space="preserve">' +
                      xml(v) +
                      "</t></is></c>";
              })
              .join("") +
            "</row>",
        )
        .join("") +
      "</sheetData></worksheet>",
  });
}
export const newProject = () => ({
  schema: 1,
  ...initial,
  example: true,
  context: "bulk",
  pot: [],
  original: {
    incar: initial.incar,
    poscar: initial.poscar,
    kpoints: initial.kpoints,
  },
  resources: { ...defaults },
  workflow: "electronic",
  bandPath: "",
  history: [],
});
const safeText = (v, max = 16000000) =>
  typeof v === "string" &&
  v.length <= max &&
  !/^\s*(?:TITEL\s*=|End of Dataset|PAW_PBE\s+\S+\s+\d)/im.test(v);
export function readProject(input) {
  const d = typeof input === "string" ? JSON.parse(input) : input;
  if (!d || d.schema !== 1) throw Error("项目版本不受支持");
  const p = newProject();
  for (const k of ["incar", "poscar", "kpoints", "name"]) {
    if (!safeText(d[k], k === "name" ? 180 : 16000000))
      throw Error("项目字段无效或含受限制的势数据：" + k);
    p[k] = d[k];
  }
  p.example = d.example === true;
  p.context = d.context === "slab" ? "slab" : "bulk";
  if (d.original) {
    p.original = {};
    for (const k of ["incar", "poscar", "kpoints"]) {
      if (!safeText(d.original[k])) throw Error("原始文件不完整或包含势数据");
      p.original[k] = d.original[k];
    }
  } else p.original = { incar: p.incar, poscar: p.poscar, kpoints: p.kpoints };
  p.pot = (Array.isArray(d.pot) ? d.pot : []).map((v) => {
    if (
      !/^[A-Z][a-z]?$/.test(v.element) ||
      typeof v.title !== "string" ||
      v.title.length > 150 ||
      /[\r\n]/.test(v.title)
    )
      throw Error("势元数据无效");
    return {
      element: v.element,
      title: v.title,
      enmax: Number.isFinite(v.enmax) ? v.enmax : null,
      zval: Number.isFinite(v.zval) ? v.zval : null,
    };
  });
  for (const k of Object.keys(defaults))
    if (["number", "string"].includes(typeof d.resources?.[k]))
      p.resources[k] = d.resources[k];
  if (["electronic", "dos", "relax", "bands", "single"].includes(d.workflow))
    p.workflow = d.workflow;
  if (d.bandPath !== undefined) {
    if (!safeText(d.bandPath)) throw Error("能带路径无效");
    p.bandPath = d.bandPath;
  }
  p.history = Array.isArray(d.history)
    ? d.history
        .filter((x) => typeof x === "string" && x.length <= 180)
        .slice(-100)
    : [];
  return p;
}
export const projectJSON = (p) => JSON.stringify(readProject(p), null, 2);
