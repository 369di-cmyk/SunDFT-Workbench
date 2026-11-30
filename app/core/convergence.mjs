import { parseIncar, num, numberPattern } from "./inputs.mjs";
import { oszicarProgress, outcar } from "./results.mjs";

function float(value) {
  try {
    return num(value);
  } catch {
    return null;
  }
}
function currentRun(text) {
  const runs = text.split(/^\s*vasp\.\d+[^\n]*$/im);
  return runs.at(-1);
}
function settings(sample, outText) {
  const tags = parseIncar(sample.incar?.text ?? "").tags;
  const values = {};
  for (const key of ["EDIFF", "EDIFFG", "NELM", "NSW", "IBRION"]) {
    const match = [
      ...outText.matchAll(
        new RegExp("\\b" + key + "\\s*=\\s*(" + numberPattern + ")", "gi"),
      ),
    ].at(-1);
    values[key] = float(match?.[1] ?? tags[key]);
  }
  return values;
}
export function convergence(sample) {
  const tail = sample.out?.text ?? "";
  const latest = currentRun(tail);
  // A new VASP banner inside a retained tail invalidates the previous run's header.
  const outText =
    latest === tail ? (sample.out?.header ?? "") + "\n" + latest : latest;
  const tags = settings(sample, outText);
  let out = null;
  const count = outText.match(/\bNIONS\s*=\s*\d+/)?.[0] ?? "";
  try {
    out = outcar(count + "\n" + latest);
  } catch {}
  const { rows, active, completed } = oszicarProgress(sample.osz?.text ?? "");
  let start = 0;
  for (let i = 1; i < rows.length; i++)
    if (rows[i].step <= rows[i - 1].step) start = i;
  const history = rows.slice(start).slice(-80);
  const last = history.at(-1);
  const scf = (active.length ? active : completed).slice(-80);
  const logStep = last ? last.step + (active.length ? 1 : 0) : null;
  const stopping = Boolean(out?.footer || out?.ionic);
  const mismatch = Boolean(
    stopping &&
    ((out.lastIonic && logStep && logStep !== out.lastIonic) ||
      (active.length &&
        (!out.lastIonic ||
          !logStep ||
          (sample.osz?.mtime ?? 0) > (sample.out?.mtime ?? 0)))),
  );
  const terminal = out?.footer === true && !mismatch;
  const lastElectronic = scf.at(-1);
  const errors = (out?.diagnostics ?? []).filter((x) =>
    ["内存不足", "超过时限", "数值求解异常"].includes(x),
  );
  const electronicStep = active.length
    ? active.at(-1).step
    : out?.lastScf || lastElectronic?.step || null;
  let electronic = "待确认";
  if (out?.unconverged && !mismatch) electronic = "输出报告未收敛";
  else if (
    out?.electronic &&
    !mismatch &&
    !(logStep && out.lastIonic && logStep > out.lastIonic) &&
    !(
      active.length &&
      (lastElectronic.step > out.lastScf ||
        (!logStep && sample.osz?.mtime > sample.out?.mtime))
    )
  )
    electronic = "已达到 EDIFF";
  else if (tags.NELM > 0 && electronicStep >= tags.NELM)
    electronic = "已达 NELM，待核实";
  else if (
    lastElectronic?.delta != null &&
    lastElectronic.bandDelta != null &&
    tags.EDIFF > 0 &&
    Math.abs(lastElectronic.delta) < tags.EDIFF &&
    Math.abs(lastElectronic.bandDelta) < tags.EDIFF
  )
    electronic = "两项变化低于 EDIFF";
  else if (electronicStep) electronic = "已有电子步";
  let ionic = "待确认";
  if (tags.NSW === 0 || tags.IBRION === -1) ionic = "静态计算，无离子弛豫";
  else if (tags.IBRION === 0 || last?.temp != null)
    ionic = "分子动力学，无弛豫判据";
  else if (tags.IBRION != null && tags.IBRION >= 5)
    ionic = "当前任务不按结构弛豫判断";
  else if (out?.ionic && !mismatch) ionic = "已达到结构停止条件";
  else if (
    terminal &&
    tags.NSW > 0 &&
    (logStep ?? out?.lastIonic ?? 0) >= tags.NSW
  )
    ionic = "已达 NSW，未见收敛标记";
  const status = errors.length
    ? "输出有异常"
    : mismatch
      ? "两份日志进度待核对"
      : terminal
        ? "已正常结束"
        : out || last || active.length
          ? "已有输出，尚无结束标记"
          : "等待计算输出";
  return {
    tags,
    history,
    scf,
    electronic,
    ionic,
    status,
    errors,
    terminal,
    electronicStep,
    ionicStep: logStep ?? out?.lastIonic ?? null,
    free: last?.free ?? out?.energies.at(-1) ?? null,
    forceHistory: (out?.forces ?? [])
      .filter((f) => f.ionicStep != null)
      .slice(-80),
    maxForce: out?.forces.at(-1)?.maxForce ?? null,
    delta: lastElectronic?.delta ?? null,
    truncated: Boolean(sample.out?.truncated || sample.osz?.truncated),
    updated: Math.max(sample.out?.mtime ?? 0, sample.osz?.mtime ?? 0),
  };
}
