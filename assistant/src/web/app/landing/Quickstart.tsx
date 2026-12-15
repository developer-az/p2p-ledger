import { useState } from 'react';

const CMD = [
  'git clone https://github.com/developer-az/p2p-ledger',
  'cd p2p-ledger/assistant && npm install',
  'npm run dev:stack',
].join('\n');

/** Terminal-style quickstart with a copy button and a polite status line. */
export function Quickstart() {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const onCopy = () => {
    const fallback = () => {
      const area = document.createElement('textarea');
      area.value = CMD;
      area.style.cssText = 'position:fixed;opacity:0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      setStatus(ok ? 'copied' : 'failed');
    };
    const pending = navigator.clipboard?.writeText(CMD);
    if (pending) pending.then(() => setStatus('copied'), fallback);
    else fallback();
  };

  return (
    <div className="lp-terminal lp-quick">
      <div className="lp-quick-bar">
        <span className="lp-quick-dots" aria-hidden="true"><i /><i /><i /></span>
        <button type="button" className="lp-quick-copy" onClick={onCopy}>
          {status === 'copied' ? 'Copied' : 'Copy commands'}
        </button>
      </div>
      <pre className="lp-quick-pre"><code>{`$ ${CMD.replace(/\n/g, '\n$ ')}`}</code></pre>
      <p className="lp-quick-status" role="status">
        {status === 'copied' ? 'Copied.' : status === 'failed' ? 'Copy was blocked. Select the commands above.' : 'Node 22+ and Docker Compose'}
      </p>
    </div>
  );
}
