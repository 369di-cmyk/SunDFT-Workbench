//#region src/core/periodic.ts
const dot3 = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const cross3 = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const norm3 = (a) => Math.sqrt(dot3(a, a));
function cellInverse(cell) {
	const [a, b, c] = cell.vectors;
	const volume = dot3(a, cross3(b, c));
	if (!cell.vectors.flat().every(Number.isFinite) || !Number.isFinite(volume) || Math.abs(volume) < 1e-10) throw new Error("晶胞无效或奇异，不能进行周期坐标转换。");
	return [
		cross3(b, c),
		cross3(c, a),
		cross3(a, b)
	].map((v) => v.map((x) => x / volume));
}
function fractionalToCartesian(cell, f, includeOrigin = true) {
	cellInverse(cell);
	return latticeToCartesian(cell, f, includeOrigin);
}
function latticeToCartesian(cell, f, includeOrigin = false) {
	return [
		0,
		1,
		2
	].map((k) => (includeOrigin ? cell.origin?.[k] ?? 0 : 0) + f.reduce((s, x, i) => s + x * cell.vectors[i][k], 0));
}
function cartesianToFractional(cell, p, includeOrigin = true) {
	const q = p.map((x, i) => x - (includeOrigin ? cell.origin?.[i] ?? 0 : 0));
	return cellInverse(cell).map((row) => dot3(row, q));
}
function cellParameters(cell) {
	cellInverse(cell);
	const [a, b, c] = cell.vectors;
	const angle = (u, v) => Math.acos(Math.max(-1, Math.min(1, dot3(u, v) / norm3(u) / norm3(v)))) * 180 / Math.PI;
	return [
		norm3(a),
		norm3(b),
		norm3(c),
		angle(b, c),
		angle(a, c),
		angle(a, b)
	];
}
function isPeriodic(structure) {
	return structure?.cell?.pbc.some(Boolean) === true;
}
function point(s, p) {
	if (typeof p === "number") {
		if (!s.atoms[p]) throw new Error("周期坐标引用无效原子。");
		p = s.atoms[p];
	}
	return Array.isArray(p) ? p : [
		p.x,
		p.y,
		p.z
	];
}
function imageSearchBasis(cell) {
	const inverse = cellInverse(cell);
	return {
		inverse,
		reciprocalLengths: inverse.map(norm3)
	};
}
const IMAGE_SEARCH_TOLERANCE = 1e-9;
function enumerateImages(cell, basis, q, radius, visit) {
	if (!Number.isFinite(radius) || radius < 0 || !q.every(Number.isFinite)) throw new Error("周期搜索半径和坐标必须有限且非负。");
	const f = basis.inverse.map((row) => dot3(row, q));
	const bounds = basis.reciprocalLengths.map((length, i) => cell.pbc[i] ? [Math.ceil(-f[i] - length * radius - IMAGE_SEARCH_TOLERANCE), Math.floor(-f[i] + length * radius + IMAGE_SEARCH_TOLERANCE)] : [0, 0]);
	if (bounds.some((pair) => pair.some((value) => !Number.isSafeInteger(value)))) throw new Error("周期映像范围超出精确整数表示，未进入枚举。");
	if (bounds.some(([lo, hi]) => lo > hi)) return;
	for (let i = bounds[0][0]; i <= bounds[0][1]; i++) for (let j = bounds[1][0]; j <= bounds[1][1]; j++) for (let k = bounds[2][0]; k <= bounds[2][1]; k++) {
		const image = [
			i || 0,
			j || 0,
			k || 0
		], shift = latticeToCartesian(cell, image), delta = q.map((x, n) => x + shift[n]), distance = norm3(delta);
		if (distance <= radius + IMAGE_SEARCH_TOLERANCE) visit(image, delta, distance);
	}
}
/** Exact nearest lattice image, including highly skew cells; rounding fractional axes alone is insufficient. */
function minimumImage(s, a, b) {
	const pa = point(s, a), q = point(s, b).map((x, i) => x - pa[i]);
	if (!q.every(Number.isFinite)) throw new Error("周期坐标必须为有限数值。");
	if (!isPeriodic(s)) return {
		delta: q,
		image: [
			0,
			0,
			0
		],
		distance: norm3(q)
	};
	const cell = s.cell, basis = imageSearchBasis(cell), image = basis.inverse.map((row) => dot3(row, q)).map((x, i) => cell.pbc[i] ? -Math.round(x) || 0 : 0), shift = latticeToCartesian(cell, image), delta = q.map((x, i) => x + shift[i]);
	let best = {
		delta,
		image,
		distance: norm3(delta)
	};
	enumerateImages(cell, basis, q, best.distance, (im, d, distance) => {
		if (distance < best.distance - 1e-12) best = {
			delta: d,
			image: im,
			distance
		};
	});
	return best;
}
const RADII = {
	H: .31,
	He: .28,
	Li: 1.28,
	Be: .96,
	B: .84,
	C: .76,
	N: .71,
	O: .66,
	F: .57,
	Ne: .58,
	Na: 1.66,
	Mg: 1.41,
	Al: 1.21,
	Si: 1.11,
	P: 1.07,
	S: 1.05,
	Cl: 1.02,
	K: 2.03,
	Ca: 1.76,
	Sc: 1.7,
	Ti: 1.6,
	V: 1.53,
	Cr: 1.39,
	Mn: 1.39,
	Fe: 1.32,
	Co: 1.26,
	Ni: 1.24,
	Cu: 1.32,
	Zn: 1.22,
	Ga: 1.22,
	Ge: 1.2,
	As: 1.19,
	Se: 1.2,
	Br: 1.2,
	Rb: 2.2,
	Sr: 1.95,
	Y: 1.9,
	Zr: 1.75,
	Nb: 1.64,
	Mo: 1.54,
	Ru: 1.46,
	Rh: 1.42,
	Pd: 1.39,
	Ag: 1.45,
	Cd: 1.44,
	In: 1.42,
	Sn: 1.39,
	Sb: 1.39,
	Te: 1.38,
	I: 1.39,
	Cs: 2.44,
	Ba: 2.15,
	La: 2.07,
	Ce: 2.04,
	W: 1.62,
	Pt: 1.36,
	Au: 1.36,
	Hg: 1.32,
	Pb: 1.46,
	Bi: 1.48,
	U: 1.96
};
const PERIODIC_CONNECTION_SEARCH_SCALE = 1.45;
2 * Math.max(...Object.values(RADII)) * PERIODIC_CONNECTION_SEARCH_SCALE;
//#endregion
export { cartesianToFractional, cellInverse, cellParameters, cross3, dot3, fractionalToCartesian, minimumImage, norm3 };
