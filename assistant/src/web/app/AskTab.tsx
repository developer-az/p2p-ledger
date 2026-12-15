import { useEffect, useRef, useState } from 'react';
import './styles/views.css';
import './styles/ask.css';
import { api, type AvatarConfig, type BootstrapResponse, type ToolCall, type Turn } from '../api.js';
import { Avatar } from './Avatar.js';
import { useDebouncedCallback, useOnceGuard } from './debounce.js';
import { Icon } from './ui.js';

const TOOL_WORDS: Record<string, string> = {
  get_account_overview: 'your balance',
  list_transfers: 'your recent payments',
  get_transfer: 'one payment',
  summarize_activity: 'a summary of your activity',
  explain_decline_reason: 'the decline rules',
  list_peers: 'your friends',
  peer_ledger: 'payments with one friend',
  list_spends: 'what you logged',
  summarize_spending: 'your spending summary',
  weekly_spending_story: 'this week against last week',
  get_weekly_pace: 'your weekly pace',
};

const SUGGESTIONS = [
  'Why was my payment declined?',
  'How much did I spend this week?',
  'Where did most of my money go this month?',
  'Can I afford a $60 night out this week?',
];

interface Message extends Turn {
  checked?: string[];
  note?: string;
}

export function AskTab({
  accountId,
  boot,
  seed,
  onSeedUsed,
  name,
  avatarConfig,
}: {
  accountId: string;
  boot: BootstrapResponse;
  seed?: string | null;
  onSeedUsed?: () => void;
  name?: string;
  avatarConfig?: AvatarConfig | null;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  /**
   * Anti-flooding, client half. A double-tapped send, a held Enter key or two
   * suggestion taps collapse into one request here — before the network — and
   * the once-guard swallows an identical repeat inside 600ms. The server still
   * has its own layers (sliding-window limiter, LlmGuard cache, daily budget).
   */
  const askDebounced = useDebouncedCallback((question: string) => void ask(question), 260);
  const once = useOnceGuard(600);

  useEffect(() => {
    setMessages([]);
    setError(null);
  }, [accountId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy]);

  useEffect(() => {
    if (!seed) return;
    void ask(seed);
    onSeedUsed?.();
    // The seed is a one-shot prompt from another screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy || !once(q)) return;
    const history: Turn[] = [...messages.map(({ role, text: t }) => ({ role, text: t })), { role: 'user', text: q }];
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setText('');
    setBusy(true);
    setError(null);
    try {
      const r = await api.chat(accountId, history);
      const checked = [...new Set((r.toolCalls as ToolCall[]).map((c) => TOOL_WORDS[c.tool] ?? c.tool.replace(/_/g, ' ')))];
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: r.answer,
          checked,
          note:
            r.route === 'ledger-fallback'
              ? 'The AI model was unavailable, so this answer came straight from your records.'
              : r.cached
                ? 'Repeated question — served from the guard cache, no model call.'
                : undefined,
        },
      ]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const modelOn = boot.chat?.configured ?? false;

  return (
    <div className="ask-page">
      <header className="ask-head">
        <div>
          <p className="ph-kicker">Conversation · read-only</p>
          <h1 className="v-title"><em className="ph-accent">Ask</em></h1>
          <p className="v-sub">Read-only answers about your wallet, your habits and your declines; it cannot move money.</p>
        </div>
        <span className="pill pill-good"><Icon name="lock" size={14} /> Read-only</span>
      </header>

      <section className="card glass ask-panel" aria-label="Conversation">
        {!modelOn ? (
          <p className="notice notice-warn" style={{ fontSize: '0.92rem' }}>
            The language model is not connected on this server, so answers come straight from your records.
          </p>
        ) : null}
        <div className="chat" aria-live="polite">
          {messages.length === 0 ? (
            <div className="ask-empty">
              <h2>What do you want to know?</h2>
              <p className="muted">Start with a question, or pick one of these.</p>
              <div className="suggestion-grid">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="suggestion" onClick={() => askDebounced(s)}>
                    <Icon name="sparkle" size={16} />
                    <span>{s}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {messages.map((message, i) => (
            <div key={i} className={`chat-turn chat-${message.role}`}>
              <div>
                <div className={`bubble ${message.role === 'user' ? 'bubble-user' : 'bubble-ai'}`}>{message.text}</div>
                {message.role === 'assistant' && ((message.checked && message.checked.length > 0) || message.note) ? (
                  <p className="chat-grounding">
                    {message.checked && message.checked.length > 0 ? `Looked at: ${message.checked.join(', ')}.` : ''}{message.note ? ` ${message.note}` : ''}
                  </p>
                ) : null}
              </div>
              {message.role === 'user' ? (
                <Avatar name={name?.trim() || 'You'} config={avatarConfig} size={32} />
              ) : null}
            </div>
          ))}
          {busy ? (
            <div className="chat-status" role="status">
              <span className="chat-status-bars" aria-hidden="true"><i /><i /><i /></span>
              <span>P2P Ledger is reading your records…</span>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); askDebounced(text); }}>
          <label className="sr-only" htmlFor="ask-input">Your question</label>
          <input id="ask-input" className="input" placeholder="Ask about your money" value={text} maxLength={400} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-primary" type="submit" disabled={busy || !text.trim()} aria-label="Send question"><Icon name="send" /></button>
        </form>
        <p className="hint ask-hint">Answers come from read-only tools scoped to this wallet; nothing leaves your records except the question.</p>
      </section>
    </div>
  );
}
