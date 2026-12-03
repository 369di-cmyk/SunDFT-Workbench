import metadata from '../../package.json';
import {DismissibleNotice} from './DismissibleNotice';
import { useRef, useState } from 'react';
import type { FirstRunLicenseSnapshot } from '../modeling/first-run-license';
import DialogShell from './DialogShell';
import './first-run-license.css';

export interface FirstRunLicenseProps {
  snapshot: FirstRunLicenseSnapshot | null;
  loading: boolean;
  saving: boolean;
  error: string;
  onContinue(remember: boolean): void;
  onRetry(): void;
}
export default function FirstRunLicense({ snapshot, loading, saving, error, onContinue, onRetry }: FirstRunLicenseProps) {
  const text = useRef<HTMLPreElement>(null);
  const [remember, setRemember] = useState(false);
  return <DialogShell aria-label="阅读软件许可协议" className="first-run-license" initialFocus={() => text.current} onCancel={() => {}}>
    <header><h2>阅读软件许可协议</h2><p>非官方修改版 {metadata.displayVersion} · 原作者 {metadata.macPort.author} · macOS 移植与「{metadata.electrochemModule.name}」模块维护 {metadata.macPort.maintainer} · 本机预览与对应源码包一并提供</p></header>
    <pre ref={text} tabIndex={0} className="first-run-license-text" aria-label="许可协议全文">{snapshot?.text ?? (loading ? '正在读取许可协议…' : '')}</pre>
    {error && <DismissibleNotice className="first-run-license-error" role="alert">{error}</DismissibleNotice>}
    <footer className="ui-action-row">
      <label className="first-run-remember">
        <input type="checkbox" checked={remember} disabled={loading || saving || !snapshot} onChange={event => setRemember(event.target.checked)}/>
        我已仔细阅读，下次不再提示
      </label>
      {error && <button type="button" disabled={loading || saving} onClick={onRetry}>重新读取</button>}
      <button type="button" className="button button-primary" disabled={loading || saving || !snapshot} onClick={() => onContinue(remember)}>{saving ? '正在确认…' : '已阅读，继续'}</button>
    </footer>
  </DialogShell>;
}
