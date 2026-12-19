import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
  CartesianGrid,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { api } from '../lib/api';
import { listBriefs, listMeetings, listTasks, syncMicrosoftWorkspace } from '../lib/firestore';
import { buildWorkspaceMemoryRecords } from '../lib/local-memory';
import { MICROSOFT_ID_PREFIX, MICROSOFT_WORKSPACE_LABEL } from '../lib/workspace-data';
import { addDaysLocalISO, formatMonthLabel, formatShortDate, todayLocalISO } from '../lib/dates';
import type { AppPage, Brief, IntegrationsStatus, Meeting, Task } from '../shared/types';
import { Button, EmptyState, ErrorBanner, SkeletonRows, useToast } from '../components/ui';

const chartTooltip = {
  contentStyle: {
    background: '#0B1E1E',
    border: '1px solid rgba(154,204,200,0.25)',
    borderRadius: 8,
    color: '#EEF4F3',
    fontSize: 12,
  },
};

function buildMonthlySeries(meetings: Meeting[]) {
  const map: Record<string, { monthKey: string; completed: number; upcoming: number }> = {};
  for (const m of meetings) {
    if (!m.date) continue;
    const key = m.date.slice(0, 7);
    if (!map[key]) map[key] = { monthKey: key, completed: 0, upcoming: 0 };
    if (m.status === 'upcoming') map[key].upcoming += 1;
    else if (m.status === 'completed') map[key].completed += 1;
  }
  return Object.values(map)
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-8)
    .map((entry) => ({
      month: formatMonthLabel(entry.monthKey),
      completed: entry.completed,
      upcoming: entry.upcoming,
    }));
}

function statusLabel(s: IntegrationsStatus['groq']['status']) {
  if (s === 'verified') return { text: 'Verified live', color: 'text-[#22C55E]' };
  if (s === 'configured_unverified') return { text: 'Configured (unverified)', color: 'text-[#F59E0B]' };
  if (s === 'error') return { text: 'Error', color: 'text-[#EF4444]' };
  return { text: 'Not configured', color: 'text-[#93ABA9]' };
}

function priorityRank(p: Task['priority']) {
  if (p === 'high') return 0;
  if (p === 'medium') return 1;
  return 2;
}

export function OverviewPage({
  onNavigate,
}: {
  onNavigate: (page: AppPage, meetingId?: string) => void;
}) {
  const { user, profile, workspace } = useAuth();
  const { notify } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [status, setStatus] = useState<IntegrationsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [ms, ts, bs] = await Promise.all([
        listMeetings(user.uid, workspace),
        listTasks(user.uid, workspace),
        listBriefs(user.uid, workspace),
      ]);
      setMeetings(ms);
      setTasks(ts);
      setBriefs(bs);
      api.getIntegrationsStatus().then(setStatus).catch(() => setStatus(null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.uid, workspace]);

  const handleLoadMicrosoft = async () => {
    if (!user) return;
    setLoadingWorkspace(true);
    setError('');
    try {
      const res = await syncMicrosoftWorkspace(user.uid, 'load', workspace);
      notify('success', `Loaded ${MICROSOFT_WORKSPACE_LABEL} (${res.created} records added).`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load Microsoft workspace data.';
      setError(msg);
      notify('error', msg);
    } finally {
      setLoadingWorkspace(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="surface-panel rounded-xl p-6">
          <SkeletonRows count={4} />
        </div>
      </div>
    );
  }

  const today = todayLocalISO();
  const weekStart = addDaysLocalISO(-7);
  const weekEnd = addDaysLocalISO(7);
  const meetingsThisWeek = meetings.filter((m) => m.date >= weekStart && m.date <= weekEnd);
  const completedMeetings = meetings.filter((m) => m.status === 'completed');
  const upcoming = meetings
    .filter((m) => m.status === 'upcoming')
    .sort((a, b) => a.date.localeCompare(b.date));
  const openTasks = tasks.filter((t) => !t.done);
  const overdueTasks = openTasks.filter((t) => t.due && t.due < today);
  const completedTasks = tasks.filter((t) => t.done);
  const inProgressTasks = openTasks.filter((t) => t.status === 'in_progress' && !(t.due && t.due < today));
  const openOnlyTasks = Math.max(0, openTasks.length - overdueTasks.length - inProgressTasks.length);
  const retainedMeetings = meetings.filter((m) => m.retained);
  const memoryRecords = buildWorkspaceMemoryRecords(meetings, tasks);
  const hasMicrosoftWorkspace = meetings.some((m) => m.id.startsWith(MICROSOFT_ID_PREFIX));

  const taskChartData = [
    { name: 'Completed', value: completedTasks.length, color: '#22C55E' },
    { name: 'In progress', value: inProgressTasks.length, color: '#14D6BA' },
    { name: 'Open', value: openOnlyTasks, color: '#38BDF8' },
    { name: 'Overdue', value: overdueTasks.length, color: '#EF4444' },
  ].filter((d) => d.value > 0);

  const upcomingDeadlines = [...openTasks]
    .filter((t) => Boolean(t.due))
    .sort((a, b) => a.due.localeCompare(b.due));

  const priorityCommitments = [...openTasks].sort((a, b) => {
    const aOver = a.due && a.due < today ? 0 : 1;
    const bOver = b.due && b.due < today ? 0 : 1;
    return aOver - bOver || priorityRank(a.priority) - priorityRank(b.priority) || (a.due || '9999').localeCompare(b.due || '9999');
  });

  const decisions = [...meetings]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((m) => m.decisions.map((text) => ({ text, meeting: m })));

  const recentActivity = [
    ...completedMeetings.map((m) => ({
      id: `act-m-${m.id}`,
      date: m.date,
      label: `Completed meeting: ${m.title}`,
      meta: `${m.client || 'Workspace'} · ${m.decisions.length} decisions`,
      targetPage: 'meetings' as AppPage,
      meetingId: m.id,
    })),
    ...briefs.map((b) => ({
      id: `act-b-${b.id}`,
      date: upcoming.find((m) => m.id === b.meetingId)?.date || today,
      label: `Preparation brief saved: ${b.meetingTitle || b.meetingId}`,
      meta: b.model === 'workspace-records' ? 'Workspace records' : b.model || 'Groq',
      targetPage: 'prep' as AppPage,
      meetingId: b.meetingId,
    })),
    ...completedTasks.slice(0, 4).map((t) => ({
      id: `act-t-${t.id}`,
      date: t.due || today,
      label: `Completed commitment: ${t.title}`,
      meta: t.owner || 'Unassigned',
      targetPage: 'tasks' as AppPage,
      meetingId: undefined,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const monthly = buildMonthlySeries(meetings);
  const firstName = (profile?.displayName || user?.displayName || 'there').split(' ')[0];

  if (meetings.length === 0 && tasks.length === 0 && !error) {
    return (
      <div className="space-y-6">
        <div className="surface-panel rounded-xl p-8">
          <h2 className="text-2xl font-semibold text-[#EEF4F3]">Welcome, {firstName}.</h2>
          <p className="mt-2 text-sm text-[#93ABA9] max-w-xl leading-relaxed">
            Your workspace is ready. Create your first meeting to attach notes or transcripts, extract decisions and commitments, and build persistent client memory—or load the {MICROSOFT_WORKSPACE_LABEL} dataset to start with an interconnected enterprise history.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => onNavigate('meetings')}>
              Create meeting
              <ArrowRight className="w-4 h-4" />
            </Button>
            {workspace === 'live' && (
              <Button variant="secondary" onClick={handleLoadMicrosoft} disabled={loadingWorkspace}>
                {loadingWorkspace ? 'Loading workspace…' : `Load ${MICROSOFT_WORKSPACE_LABEL}`}
              </Button>
            )}
          </div>
          <p className="mt-4 text-xs text-[#688280]">
            Loaded records stay isolated to your account and can be refreshed or cleared individually from Settings without affecting meetings you create.
          </p>
        </div>

        {status && (
          <div className="surface-panel rounded-xl p-6">
            <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Service configuration</h3>
            <div className="grid sm:grid-cols-2 gap-6 text-sm">
              <div>
                <p className="text-[#EEF4F3] font-medium">Groq ({status.groq.model})</p>
                <p className={`text-xs mt-1 ${statusLabel(status.groq.status).color}`}>
                  {statusLabel(status.groq.status).text}
                </p>
              </div>
              <div>
                <p className="text-[#EEF4F3] font-medium">Hindsight Cloud</p>
                <p className={`text-xs mt-1 ${statusLabel(status.hindsight.status).color}`}>
                  {statusLabel(status.hindsight.status).text}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const monthPrefix = today.slice(0, 7);
  const meetingsThisMonth = meetings.filter((m) => m.date.startsWith(monthPrefix));

  const kpis = [
    { label: 'Total meetings', value: meetings.length, sub: `${completedMeetings.length} completed · ${upcoming.length} upcoming` },
    { label: 'Meetings this week', value: meetingsThisWeek.length, sub: `${meetingsThisMonth.length} this month` },
    { label: 'Upcoming meetings', value: upcoming.length, sub: upcoming[0] ? `Next: ${formatShortDate(upcoming[0].date)}` : 'None scheduled' },
    { label: 'Completed meetings', value: completedMeetings.length, sub: `${retainedMeetings.length} synced to Hindsight` },
    { label: 'Open commitments', value: openTasks.length, sub: `${inProgressTasks.length} in progress` },
    { label: 'Overdue tasks', value: overdueTasks.length, sub: overdueTasks.length > 0 ? 'Needs attention' : 'On track', warn: overdueTasks.length > 0 },
    { label: 'Completed tasks', value: completedTasks.length, sub: `${tasks.length ? Math.round((completedTasks.length / tasks.length) * 100) : 0}% completion rate` },
    { label: 'Stored memories', value: memoryRecords.length, sub: `${briefs.length} prep brief${briefs.length === 1 ? '' : 's'} saved` },
  ];

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onRetry={load} />

      {/* Focus banner */}
      <div className="surface-panel rounded-xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div>
          {hasMicrosoftWorkspace && (
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#14D6BA] mb-1.5">
              {MICROSOFT_WORKSPACE_LABEL}
            </p>
          )}
          <h2 className="text-2xl font-semibold text-[#EEF4F3]">Good to see you, {firstName}.</h2>
          <p className="mt-1.5 text-sm text-[#93ABA9] max-w-2xl">
            {memoryRecords.length} workspace memory records across {completedMeetings.length} completed meetings.{' '}
            {overdueTasks.length > 0
              ? `${overdueTasks.length} overdue commitment${overdueTasks.length === 1 ? '' : 's'} need attention. `
              : ''}
            {upcoming[0]
              ? `Next up: ${upcoming[0].title} on ${formatShortDate(upcoming[0].date)}.`
              : 'No upcoming meetings scheduled.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          {upcoming[0] && (
            <Button onClick={() => onNavigate('prep', upcoming[0].id)}>
              Prepare brief
              <ArrowRight className="w-4 h-4" />
            </Button>
          )}
          <Button variant="secondary" onClick={() => onNavigate('assistant')}>
            Ask memory
          </Button>
        </div>
      </div>

      {/* Complete 8-KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[rgba(154,204,200,0.12)] border border-[rgba(154,204,200,0.12)] rounded-xl overflow-hidden">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-[#0B1E1E] px-5 py-4">
            <p className="text-xs text-[#93ABA9]">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-semibold text-[#EEF4F3] font-mono tabular-nums">{kpi.value}</p>
            <p className={`mt-1 text-xs tabular-nums ${kpi.warn ? 'text-[#EF4444]' : 'text-[#688280]'}`}>{kpi.sub}</p>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Meeting activity</h3>
          {monthly.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" vertical={false} />
                  <XAxis dataKey="month" stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} stroke="#688280" fontSize={12} width={28} tickLine={false} axisLine={false} />
                  <Tooltip {...chartTooltip} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#14D6BA" maxBarSize={44} />
                  <Bar dataKey="upcoming" name="Upcoming" stackId="a" fill="#38BDF8" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No activity yet" description="Add a meeting to populate monthly activity." />
          )}
        </div>

        <div className="lg:col-span-5 surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Task completion</h3>
          {taskChartData.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={taskChartData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={86} paddingAngle={3}>
                    {taskChartData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip {...chartTooltip} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No tasks yet" description="Create or extract tasks to visualize completion." />
          )}
        </div>
      </div>

      {/* Upcoming meetings + Upcoming deadlines */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Upcoming meetings</h3>
            <button type="button" onClick={() => onNavigate('meetings')} className="text-xs text-[#14D6BA] hover:underline">
              View all
            </button>
          </div>
          {upcoming.length > 0 ? (
            <div className="divide-y divide-[rgba(154,204,200,0.08)]">
              {upcoming.slice(0, 5).map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigate('meetings', m.id)}
                      className="text-left text-sm font-medium text-[#EEF4F3] hover:text-[#14D6BA] truncate block max-w-full"
                    >
                      {m.title}
                    </button>
                    <p className="text-xs text-[#93ABA9] truncate font-mono tabular-nums">
                      {m.client || 'No client'} · {formatShortDate(m.date)} {m.time} · {m.participants.length} participants
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => onNavigate('prep', m.id)}>
                    Brief
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#93ABA9] py-6">No upcoming meetings scheduled.</p>
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Upcoming deadlines</h3>
            <button type="button" onClick={() => onNavigate('tasks')} className="text-xs text-[#14D6BA] hover:underline">
              Manage tasks
            </button>
          </div>
          {upcomingDeadlines.length > 0 ? (
            <div className="divide-y divide-[rgba(154,204,200,0.08)]">
              {upcomingDeadlines.slice(0, 6).map((t) => {
                const isOverdue = t.due < today;
                return (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-[#EEF4F3] truncate">{t.title}</p>
                      <p className="text-xs text-[#93ABA9] truncate">{t.owner || 'Unassigned'}</p>
                    </div>
                    <span className={`text-xs font-mono tabular-nums shrink-0 ${isOverdue ? 'text-[#EF4444] font-semibold' : 'text-[#93ABA9]'}`}>
                      {isOverdue ? 'Overdue · ' : ''}{formatShortDate(t.due)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[#93ABA9] py-6">No upcoming task deadlines.</p>
          )}
        </div>
      </div>

      {/* Priority commitments + Recent decisions */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Priority commitments</h3>
            <button type="button" onClick={() => onNavigate('tasks')} className="text-xs text-[#14D6BA] hover:underline">
              Open board
            </button>
          </div>
          {priorityCommitments.length > 0 ? (
            <div className="divide-y divide-[rgba(154,204,200,0.08)]">
              {priorityCommitments.slice(0, 6).map((t) => {
                const isOverdue = Boolean(t.due && t.due < today);
                return (
                  <div key={t.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-[#EEF4F3] truncate">{t.title}</p>
                      <p className="mt-1 text-xs text-[#93ABA9] font-mono tabular-nums">
                        {t.owner || 'Unassigned'} · {t.priority} priority · {t.status.replace('_', ' ')}
                      </p>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${isOverdue ? 'text-[#EF4444]' : t.priority === 'high' ? 'text-[#F59E0B]' : 'text-[#688280]'}`}>
                      {isOverdue ? 'Overdue' : t.priority}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-[#93ABA9] py-4">No pending commitments.</p>
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-3">Recent decisions</h3>
          {decisions.length > 0 ? (
            <div className="divide-y divide-[rgba(154,204,200,0.08)]">
              {decisions.slice(0, 6).map((d, i) => (
                <div key={`${d.meeting.id}-${i}`} className="py-3">
                  <p className="text-sm text-[#EEF4F3]">{d.text}</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('meetings', d.meeting.id)}
                    className="mt-1 text-xs text-[#93ABA9] hover:text-[#14D6BA] font-mono tabular-nums"
                  >
                    {d.meeting.title} · {formatShortDate(d.meeting.date)}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#93ABA9] py-4">Decisions appear after extracting and saving a meeting transcript.</p>
          )}
        </div>
      </div>

      {/* Recent activity */}
      <div className="surface-panel rounded-xl p-6">
        <h3 className="text-sm font-semibold text-[#EEF4F3] mb-3">Recent activity</h3>
        {recentActivity.length > 0 ? (
          <div className="divide-y divide-[rgba(154,204,200,0.08)]">
            {recentActivity.map((item) => (
              <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetPage, item.meetingId)}
                    className="text-left text-sm text-[#EEF4F3] hover:text-[#14D6BA] transition-colors"
                  >
                    {item.label}
                  </button>
                  <p className="text-xs text-[#93ABA9]">{item.meta}</p>
                </div>
                <span className="text-xs font-mono text-[#688280] tabular-nums">{formatShortDate(item.date)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[#93ABA9]">No recent activity recorded yet.</p>
        )}
      </div>

      {/* Honest integration status strip */}
      {status && (
        <div className="surface-panel rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <span>
              <span className="text-[#93ABA9]">Groq: </span>
              <span className={`font-medium ${statusLabel(status.groq.status).color}`}>
                {statusLabel(status.groq.status).text}
              </span>
            </span>
            <span>
              <span className="text-[#93ABA9]">Hindsight Cloud: </span>
              <span className={`font-medium ${statusLabel(status.hindsight.status).color}`}>
                {statusLabel(status.hindsight.status).text}
              </span>
            </span>
          </div>
          <button type="button" onClick={() => onNavigate('integrations')} className="text-xs text-[#14D6BA] hover:underline">
            Inspect connections
          </button>
        </div>
      )}
    </div>
  );
}
