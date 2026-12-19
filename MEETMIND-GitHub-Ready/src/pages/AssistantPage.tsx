import { useEffect, useRef, useState } from 'react';
import { Plus, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { api, ApiError } from '../lib/api';
import {
  appendChatMessage,
  createConversation,
  deleteConversation,
  listConversations,
  listMeetings,
  listMessages,
  listTasks,
} from '../lib/firestore';
import { buildLocalAssistantAnswer, buildWorkspaceContextStrings } from '../lib/local-memory';
import type { AppPage, ChatMessage, CompareResponse, Conversation, Meeting, Task } from '../shared/types';
import { Button, ConfirmDialog, EmptyState, ErrorBanner, MarkdownView, SkeletonRows, useToast } from '../components/ui';

function appendUniqueMessage(list: ChatMessage[], next: ChatMessage): ChatMessage[] {
  return list.some((m) => m.id === next.id) ? list : [...list, next];
}

export function AssistantPage({ onNavigate }: { onNavigate?: (page: AppPage, meetingId?: string) => void }) {
  const { user, profile, workspace, setMemoryOn } = useAuth();
  const { notify } = useToast();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [input, setInput] = useState('');
  const [compareQ, setCompareQ] = useState('');
  const [compareResult, setCompareResult] = useState<CompareResponse | null>(null);
  const [deleteConvId, setDeleteConvId] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const skipNextFetchConvIdRef = useRef<string | null>(null);

  const loadConversations = async () => {
    if (!user) return;
    try {
      const [cs, ms, ts] = await Promise.all([
        listConversations(user.uid, workspace),
        listMeetings(user.uid, workspace),
        listTasks(user.uid, workspace),
      ]);
      cs.sort((a, b) => {
        const am = (a.updatedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
        const bm = (b.updatedAt as { toMillis?: () => number })?.toMillis?.() ?? 0;
        return bm - am;
      });
      setConversations(cs);
      setMeetings(ms);
      setTasks(ts);
      if (cs.length > 0 && !activeConvId) {
        setActiveConvId(cs[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversations.');
    }
  };

  useEffect(() => {
    setActiveConvId(null);
    setMessages([]);
    loadConversations();
  }, [user?.uid, workspace]);

  useEffect(() => {
    if (!user || !activeConvId) {
      setMessages([]);
      return;
    }
    if (skipNextFetchConvIdRef.current === activeConvId) {
      skipNextFetchConvIdRef.current = null;
      return;
    }
    let cancelled = false;
    setLoadingMsgs(true);
    listMessages(user.uid, activeConvId)
      .then((loaded) => {
        if (!cancelled) setMessages(loaded);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load messages.');
      })
      .finally(() => {
        if (!cancelled) setLoadingMsgs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, activeConvId]);

  const memoryOn = profile?.memoryOn ?? true;
  const hasMicrosoft = meetings.some((m) => m.client.toLowerCase() === 'microsoft');

  const suggestedPrompts = hasMicrosoft
    ? [
        'What commitments did we make to Microsoft?',
        'What did Alex Morgan say about AI strategy?',
        'What decisions were made in the architecture review?',
        'Which tasks are overdue?',
        'What did we promise Sarah Chen?',
        'What are the unresolved risks?',
        'What should we discuss in the upcoming meeting?',
        'Summarize the last three meetings.',
        'Who owns the pilot security review?',
      ]
    : meetings.length > 0
      ? [
          `What commitments did we make to ${meetings[0].client || meetings[0].title}?`,
          'What commitments are still pending?',
          'Summarize open concerns across our recent meetings.',
          'What should I prepare for the next meeting?',
        ]
      : [
          'What commitments did we make in our last client meeting?',
          'What deadlines are approaching?',
          'Summarize unresolved risks from previous calls.',
        ];

  const handleSend = async (promptText?: string) => {
    if (!user) return;
    const text = (promptText ?? input).trim();
    if (!text) return;
    setBusy('send');
    setError('');
    setInput('');

    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await createConversation(user.uid, workspace, text.slice(0, 80));
        skipNextFetchConvIdRef.current = created.id;
        setConversations((prev) => (prev.some((c) => c.id === created.id) ? prev : [created, ...prev]));
        setActiveConvId(created.id);
        convId = created.id;
      }

      const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }));
      const userMsg = await appendChatMessage(user.uid, convId, { role: 'user', content: text });
      setMessages((prev) => appendUniqueMessage(prev, userMsg));

      const workspaceContext = memoryOn ? buildWorkspaceContextStrings(meetings, tasks, text, 16) : [];

      try {
        const res = await api.askAssistant({
          workspace,
          message: text,
          useMemory: memoryOn,
          history,
          workspaceContext,
        });

        const combinedSources = [
          ...res.memories.map((m) => `[Hindsight Cloud] ${m}`),
          ...(res.workspaceSources || []).map((w) => w),
        ].slice(0, 40);

        const assistantMsg = await appendChatMessage(user.uid, convId, {
          role: 'assistant',
          content: res.answer,
          memories: combinedSources,
          memoryError: res.memoryError || '',
          usedMemory: res.usedMemory,
        });
        setMessages((prev) => appendUniqueMessage(prev, assistantMsg));
      } catch (apiErr) {
        if (apiErr instanceof ApiError && apiErr.code === 'GROQ_NOT_CONFIGURED' && memoryOn) {
          const local = buildLocalAssistantAnswer(text, meetings, tasks);
          const assistantMsg = await appendChatMessage(user.uid, convId, {
            role: 'assistant',
            content: local.answer,
            memories: local.sources,
            memoryError: 'Answered directly from persistent workspace records (GROQ_API_KEY is not configured in server secrets).',
            usedMemory: true,
          });
          setMessages((prev) => appendUniqueMessage(prev, assistantMsg));
        } else {
          throw apiErr;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get assistant response.');
    } finally {
      setBusy('');
    }
  };

  const handleCompare = async () => {
    if (!compareQ.trim()) return;
    setBusy('compare');
    setError('');
    setCompareResult(null);
    try {
      const workspaceContext = buildWorkspaceContextStrings(meetings, tasks, compareQ.trim(), 14);
      setCompareResult(await api.compareAssistant(workspace, compareQ.trim(), workspaceContext));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setBusy('');
    }
  };

  const handleDeleteConv = async () => {
    if (!user || !deleteConvId) return;
    setBusy('delete');
    try {
      await deleteConversation(user.uid, deleteConvId);
      setConversations((prev) => prev.filter((c) => c.id !== deleteConvId));
      if (activeConvId === deleteConvId) {
        setActiveConvId(null);
        setMessages([]);
      }
      notify('success', 'Conversation deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete conversation.');
    } finally {
      setBusy('');
      setDeleteConvId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Memory control strip */}
      <div className="surface-panel rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#EEF4F3]">Organizational memory grounding</p>
          <p className="text-xs text-[#93ABA9]">
            When enabled, responses retrieve context from persistent workspace records and, when connected, Hindsight Cloud — citing every source.
          </p>
        </div>
        <Button
          variant={memoryOn ? 'primary' : 'secondary'}
          size="sm"
          onClick={async () => {
            await setMemoryOn(!memoryOn);
            notify('info', `Memory grounding ${!memoryOn ? 'enabled' : 'disabled'}.`);
          }}
        >
          Memory {memoryOn ? 'on' : 'off'}
        </Button>
      </div>

      <ErrorBanner message={error} />

      {/* Persisted Chat Workspace */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 surface-panel rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-semibold text-[#93ABA9]">Conversations</h3>
            <button
              type="button"
              onClick={() => {
                setActiveConvId(null);
                setMessages([]);
              }}
              className="inline-flex items-center gap-1 text-xs text-[#14D6BA] hover:underline"
            >
              <Plus className="w-3.5 h-3.5" />
              New
            </button>
          </div>
          {conversations.length > 0 ? (
            <div className="space-y-1 max-h-80 overflow-y-auto">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs transition-colors ${
                    activeConvId === c.id ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:bg-[#102828] hover:text-[#EEF4F3]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className="flex-1 text-left truncate"
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={() => setDeleteConvId(c.id)}
                    className="text-[#688280] hover:text-[#EF4444] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#688280] px-1 py-4">Saved threads appear here once you ask a question.</p>
          )}
        </aside>

        <div className="lg:col-span-9 surface-panel rounded-xl p-6 flex flex-col min-h-[460px]">
          <div className="flex-1 space-y-4 overflow-y-auto max-h-[500px] pr-1">
            {loadingMsgs ? (
              <SkeletonRows count={3} />
            ) : messages.length === 0 ? (
              <div className="py-6">
                <EmptyState
                  title="Ask your meeting memory"
                  description="Questions are grounded in verified workspace records and connected Hindsight Cloud memory, with inline source citations."
                />
                <div className="grid sm:grid-cols-2 gap-2 mt-3 max-w-2xl mx-auto">
                  {suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSend(p)}
                      disabled={busy === 'send'}
                      className="text-xs text-[#D6E4E3] bg-[#102828] hover:bg-[#143232] border border-[rgba(154,204,200,0.16)] rounded-lg px-3 py-2.5 transition-colors text-left"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => {
                const cloudSrcs = (m.memories || []).filter((s) => s.startsWith('[Hindsight Cloud]'));
                const wsSrcs = (m.memories || []).filter((s) => !s.startsWith('[Hindsight Cloud]'));
                const referencedMeetings =
                  m.role === 'assistant'
                    ? meetings.filter((mt) =>
                        wsSrcs.some((s) => s.toLowerCase().includes(mt.title.toLowerCase())) ||
                        m.content.toLowerCase().includes(mt.title.toLowerCase())
                      ).slice(0, 3)
                    : [];
                const mentionsTasks =
                  m.role === 'assistant' && /task|commitment|pending|overdue|owner/i.test(m.content);
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-[#14D6BA]/15 text-[#EEF4F3] border border-[#14D6BA]/30'
                          : 'bg-[#061313] text-[#EEF4F3] border border-[rgba(154,204,200,0.12)]'
                      }`}
                    >
                      {m.role === 'assistant' ? (
                        <MarkdownView content={m.content} />
                      ) : (
                        <p className="whitespace-pre-wrap">{m.content}</p>
                      )}

                      {onNavigate && (referencedMeetings.length > 0 || mentionsTasks) && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {referencedMeetings.map((mt) => (
                            <button
                              key={mt.id}
                              type="button"
                              onClick={() => onNavigate('meetings', mt.id)}
                              className="text-[11px] font-mono text-[#14D6BA] bg-[#102828] hover:bg-[#143232] border border-[rgba(154,204,200,0.18)] rounded px-2 py-0.5 transition-colors"
                            >
                              Open meeting: {mt.title}
                            </button>
                          ))}
                          {mentionsTasks && (
                            <button
                              type="button"
                              onClick={() => onNavigate('tasks')}
                              className="text-[11px] font-mono text-[#38BDF8] bg-[#102828] hover:bg-[#143232] border border-[rgba(154,204,200,0.18)] rounded px-2 py-0.5 transition-colors"
                            >
                              View tasks
                            </button>
                          )}
                        </div>
                      )}

                      {m.role === 'assistant' && (cloudSrcs.length > 0 || wsSrcs.length > 0) && (
                        <details className="mt-3 pt-2.5 border-t border-[rgba(154,204,200,0.1)] text-xs">
                          <summary className="cursor-pointer font-mono text-[#93ABA9] hover:text-[#EEF4F3]">
                            Sources ({cloudSrcs.length > 0 ? `${cloudSrcs.length} Hindsight Cloud` : ''}
                            {cloudSrcs.length > 0 && wsSrcs.length > 0 ? ' · ' : ''}
                            {wsSrcs.length > 0 ? `${wsSrcs.length} workspace record${wsSrcs.length === 1 ? '' : 's'}` : ''})
                          </summary>
                          <div className="mt-2 space-y-1.5 text-[11px] text-[#93ABA9]">
                            {cloudSrcs.map((s, i) => (
                              <p key={`mc-${i}`}>
                                <span className="font-mono text-[#14D6BA]">[M{i + 1}]</span>{' '}
                                {s.replace(/^\[Hindsight Cloud\]\s*/, '')}
                              </p>
                            ))}
                            {wsSrcs.map((s, i) => (
                              <p key={`ws-${i}`}>
                                <span className="font-mono text-[#93ABA9]">[W{i + 1}]</span> {s}
                              </p>
                            ))}
                          </div>
                        </details>
                      )}

                      {m.memoryError && (
                        <p className="mt-2 text-xs text-[#F59E0B]">{m.memoryError}</p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {messages.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {suggestedPrompts.slice(0, 3).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSend(p)}
                  disabled={busy === 'send'}
                  className="text-[11px] text-[#93ABA9] hover:text-[#EEF4F3] bg-[#0B1E1E] border border-[rgba(154,204,200,0.12)] rounded-md px-2.5 py-1 transition-colors"
                >
                  {p}
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 pt-4 border-t border-[rgba(154,204,200,0.12)] flex gap-2.5">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
              placeholder="Ask about past decisions, commitments, architecture, or upcoming meetings…"
              className="flex-1 bg-[#061313] border border-[rgba(154,204,200,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#EEF4F3] min-h-[42px]"
            />
            <Button onClick={() => handleSend()} disabled={busy === 'send' || !input.trim()}>
              <Send className="w-4 h-4" />
              {busy === 'send' ? 'Thinking…' : 'Send'}
            </Button>
          </div>
        </div>
      </div>

      {/* Memory On vs Off Comparison */}
      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#EEF4F3]">Compare Memory off versus Memory on</h3>
          <p className="text-xs text-[#93ABA9]">
            Runs the same question twice in parallel via Groq: once without meeting history, once grounded in workspace records and Hindsight Cloud memory.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <input
            value={compareQ}
            onChange={(e) => setCompareQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCompare()}
            placeholder="What decisions were made about the project architecture?"
            className="flex-1 min-w-[240px] bg-[#061313] border border-[rgba(154,204,200,0.18)] rounded-lg px-3.5 py-2 text-sm text-[#EEF4F3] min-h-[40px]"
          />
          <Button onClick={handleCompare} disabled={busy === 'compare' || !compareQ.trim()}>
            {busy === 'compare' ? 'Comparing…' : 'Run comparison'}
          </Button>
        </div>

        {compareResult && (
          <div className="grid md:grid-cols-2 gap-6 pt-3">
            {[
              { title: 'Memory off', data: compareResult.off },
              { title: 'Memory on', data: compareResult.on },
            ].map(({ title, data }) => (
              <div key={title} className="rounded-lg bg-[#061313] border border-[rgba(154,204,200,0.12)] p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-[rgba(154,204,200,0.08)] pb-2.5">
                  <h4 className="text-sm font-semibold text-[#EEF4F3]">{title}</h4>
                  <span className="text-xs font-mono text-[#93ABA9]">
                    {data.usedMemory
                      ? `${data.memories.length} cloud · ${data.workspaceSources?.length || 0} workspace`
                      : 'No memory context'}
                  </span>
                </div>
                {data.memoryError && (
                  <p className="text-xs text-[#F59E0B]">Hindsight status: {data.memoryError}</p>
                )}
                <MarkdownView content={data.answer} />
                {(data.memories.length > 0 || (data.workspaceSources?.length || 0) > 0) && (
                  <div className="pt-3 border-t border-[rgba(154,204,200,0.08)] space-y-1.5">
                    {data.memories.map((m, i) => (
                      <p key={`cm-${i}`} className="text-xs text-[#93ABA9]">
                        <span className="font-mono text-[#14D6BA]">[M{i + 1}]</span> {m}
                      </p>
                    ))}
                    {(data.workspaceSources || []).map((w, i) => (
                      <p key={`cw-${i}`} className="text-xs text-[#93ABA9]">
                        <span className="font-mono text-[#93ABA9]">[W{i + 1}]</span> {w}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteConvId)}
        title="Delete conversation?"
        description="This removes this conversation and all of its messages from Firestore permanently."
        confirmLabel="Delete"
        destructive
        busy={busy === 'delete'}
        onConfirm={handleDeleteConv}
        onCancel={() => setDeleteConvId(null)}
      />
    </div>
  );
}
