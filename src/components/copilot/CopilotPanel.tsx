import { useEffect, useRef, useState } from 'react';
import { type ChatMessage, useCopilotStore } from '@/components/dashboard/stores/copilotStore';
import { normalizeCustomProviderBaseURL, providerById } from '@/lib/copilot/providers';
import { abortActive, clearChat, sendMessage } from '@/lib/copilot/runtime';
import { ConfirmCard, MessageBubble, PanelIconButton } from './CopilotPanelParts';
import { CopilotSettingsForm } from './CopilotSettingsForm';

const SUGGESTIONS = [
  'Which queues are backing up right now?',
  'Show DLQ stats for every queue and what is failing.',
  'Summarize server health and worker status.',
];

const INITIAL_FOCUSABLE =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

const AUTO_SCROLL_THRESHOLD_PX = 48;

function completedReplyAnnouncement(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role !== 'assistant' || !m.done) continue;
    if (m.error) return `Copilot error: ${m.content}`;
    if (m.content) return `Copilot replied: ${m.content.slice(0, 200)}`;
    return 'Copilot stopped.';
  }
  return '';
}

export function CopilotPanel() {
  const config = useCopilotStore((s) => s.config);
  const setConfig = useCopilotStore((s) => s.setConfig);
  const messages = useCopilotStore((s) => s.messages);
  const pending = useCopilotStore((s) => s.pending);
  const busy = useCopilotStore((s) => s.busy);
  const setOpen = useCopilotStore((s) => s.setOpen);
  const resolveConfirm = useCopilotStore((s) => s.resolveConfirm);
  const customBaseValid =
    config.provider !== 'custom' || normalizeCustomProviderBaseURL(config.baseURL) !== null;
  const configured =
    config.apiKey.trim().length > 0 && config.model.trim().length > 0 && customBaseValid;

  const [input, setInput] = useState('');
  const [showConfig, setShowConfig] = useState(!configured);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const pinnedToBottomRef = useRef(true);
  const prevScrollHeightRef = useRef(0);

  // Auto-scroll inside RAF only when the viewport is pinned near the bottom so
  // scrolling up to read earlier replies is never hijacked during streaming.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const isNearBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < AUTO_SCROLL_THRESHOLD_PX;
    const wasNearPrevBottom =
      prevScrollHeightRef.current > 0 &&
      prevScrollHeightRef.current - el.scrollTop - el.clientHeight < AUTO_SCROLL_THRESHOLD_PX;
    const shouldScroll = isNearBottom || (pinnedToBottomRef.current && wasNearPrevBottom);
    prevScrollHeightRef.current = el.scrollHeight;
    if (!shouldScroll) return;
    const frame = requestAnimationFrame(() => {
      const node = scrollRef.current;
      if (!node) return;
      node.scrollTo({ top: node.scrollHeight });
      prevScrollHeightRef.current = node.scrollHeight;
      pinnedToBottomRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, pending]);

  useEffect(() => {
    const dialog = dialogRef.current;
    (dialog?.querySelector<HTMLElement>(INITIAL_FOCUSABLE) ?? dialog)?.focus();
  }, []);

  const submit = (text: string) => {
    const t = text.trim();
    if (!t || busy || !configured) return;
    setInput('');
    void sendMessage(t);
  };

  const changeProvider = (id: string) => {
    const p = providerById(id);
    setConfig({
      provider: id,
      // Named providers use their code-defined endpoint. Never copy it into the
      // editable/persisted field where a stale value could later look trusted.
      baseURL: '',
      model: p?.models[0] ?? '',
    });
  };

  const liveAnnouncement = completedReplyAnnouncement(messages);

  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close Copilot"
        onClick={() => setOpen(false)}
        className="fixed inset-0 z-[55] cursor-default bg-black/30"
      />
      <aside
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Copilot"
        className="fixed inset-y-0 right-0 z-[60] flex w-full max-w-md flex-col border-l border-line bg-surface shadow-xl"
      >
        {/* Header */}
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <span className="font-semibold text-fg">Copilot</span>
          <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
            experimental
          </span>
          <div className="ml-auto flex items-center gap-1">
            <PanelIconButton
              label="Settings"
              active={showConfig}
              onClick={() => setShowConfig((v) => !v)}
            >
              <path d="M10 4a2 2 0 014 0 6 6 0 012.6 1.5 2 2 0 002.7 2.7 6 6 0 010 3.6 2 2 0 00-2.7 2.7A6 6 0 0114 18a2 2 0 01-4 0 6 6 0 01-2.6-1.5 2 2 0 00-2.7-2.7 6 6 0 010-3.6 2 2 0 002.7-2.7A6 6 0 0110 4z" />
              <circle cx="12" cy="12" r="2.5" />
            </PanelIconButton>
            <PanelIconButton
              label="Clear chat"
              onClick={() => {
                if (
                  messages.length === 0 ||
                  window.confirm('Clear the entire Copilot conversation from this browser?')
                ) {
                  clearChat();
                }
              }}
            >
              <path d="M6 7h12M9 7V5h6v2m-7 0v11a1 1 0 001 1h6a1 1 0 001-1V7" />
            </PanelIconButton>
            <PanelIconButton label="Close" onClick={() => setOpen(false)}>
              <path d="M6 6l12 12M18 6L6 18" />
            </PanelIconButton>
          </div>
        </header>

        {showConfig && (
          <CopilotSettingsForm
            config={config}
            customBaseValid={customBaseValid}
            onChangeProvider={changeProvider}
            onChangeConfig={setConfig}
          />
        )}

        {/* Messages */}
        <div
          ref={scrollRef}
          onScroll={() => {
            const el = scrollRef.current;
            if (!el) return;
            pinnedToBottomRef.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < AUTO_SCROLL_THRESHOLD_PX;
          }}
          className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4"
        >
          {messages.length === 0 && (
            <div className="space-y-3 pt-6">
              <p className="text-sm text-muted">
                Ask about your queues, jobs, DLQ, workers, or crons. I read live data and can
                propose only promote and pause/resume. Every action names its target server and
                waits for your confirmation.
              </p>
              <div className="space-y-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    type="button"
                    key={s}
                    onClick={() => submit(s)}
                    disabled={!configured}
                    className="block w-full rounded-lg border border-line px-3 py-2 text-left text-sm text-muted transition-colors hover:border-accent/50 hover:text-fg disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
              {!configured && (
                <p className="text-xs text-warning">
                  Set a provider, model, and API key above to start.
                </p>
              )}
            </div>
          )}
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}
        </div>
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </p>

        {/* Pending confirmations pinned above the input */}
        {pending.length > 0 && (
          <div className="space-y-2 border-t border-line px-4 py-3">
            {pending.map((p) => (
              <ConfirmCard
                key={p.id}
                confirm={p}
                onConfirm={() => resolveConfirm(p.id, true)}
                onDecline={() => resolveConfirm(p.id, false)}
              />
            ))}
          </div>
        )}

        {/* Input */}
        <div className="border-t border-line px-4 py-3">
          <div className="flex items-end gap-2">
            <textarea
              name="copilot-message"
              aria-label="Message to Copilot"
              autoComplete="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  if (e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  submit(input);
                }
              }}
              rows={2}
              placeholder={configured ? 'Ask the Copilot…' : 'Add an API key in settings first'}
              disabled={!configured}
              className="min-h-0 flex-1 resize-none rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-fg outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
            />
            {busy ? (
              <button
                type="button"
                onClick={() => abortActive()}
                className="rounded-lg border border-line px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-fg"
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => submit(input)}
                disabled={!input.trim() || !configured}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-50"
              >
                Send
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
