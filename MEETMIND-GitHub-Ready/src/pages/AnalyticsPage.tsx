import { useEffect, useMemo, useState } from 'react';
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
  AreaChart,
  Area,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../lib/auth-context';
import { getWorkspaceMeta, listMeetings, listRecallLogs, listTasks } from '../lib/firestore';
import { buildWorkspaceMemoryRecords, WORKSPACE_MEMORY_CATEGORIES } from '../lib/local-memory';
import { formatMonthLabel, formatShortDate, todayLocalISO } from '../lib/dates';
import type { Meeting, RecallLog, Task } from '../shared/types';
import { EmptyState, ErrorBanner, SkeletonRows } from '../components/ui';

const tooltipStyle = {
  contentStyle: {
    background: '#0B1E1E',
    border: '1px solid rgba(154,204,200,0.25)',
    borderRadius: 8,
    color: '#EEF4F3',
    fontSize: 12,
  },
};

export function AnalyticsPage() {
  const { user, workspace } = useAuth();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [recalls, setRecalls] = useState<RecallLog[]>([]);
  const [totalRecalls, setTotalRecalls] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    Promise.all([
      listMeetings(user.uid, workspace),
      listTasks(user.uid, workspace),
      listRecallLogs(user.uid, workspace).catch(() => [] as RecallLog[]),
      getWorkspaceMeta(user.uid),
    ])
      .then(([ms, ts, rs, meta]) => {
        setMeetings(ms);
        setTasks(ts);
        setRecalls(rs);
        setTotalRecalls(Math.max(meta?.totalRecalls ?? 0, rs.length));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics.'))
      .finally(() => setLoading(false));
  }, [user?.uid, workspace]);

  const memoryRecords = useMemo(() => buildWorkspaceMemoryRecords(meetings, tasks), [meetings, tasks]);

  if (loading) {
    return (
      <div className="surface-panel rounded-xl p-6">
        <SkeletonRows count={5} />
      </div>
    );
  }

  const today = todayLocalISO();
  const meetingsCompleted = meetings.filter((m) => m.status === 'completed').length;
  const meetingsUpcoming = meetings.filter((m) => m.status === 'upcoming').length;
  const meetingsCancelled = meetings.filter((m) => m.status === 'cancelled').length;
  const retainedCloud = meetings.filter((m) => m.retained).length;
  const workspaceOnlyMeetings = meetings.length - retainedCloud;

  const monthlyMap: Record<string, { monthKey: string; completed: number; upcoming: number }> = {};
  for (const m of meetings) {
    if (!m.date) continue;
    const key = m.date.slice(0, 7);
    if (!monthlyMap[key]) monthlyMap[key] = { monthKey: key, completed: 0, upcoming: 0 };
    if (m.status === 'upcoming') monthlyMap[key].upcoming += 1;
    else if (m.status === 'completed') monthlyMap[key].completed += 1;
  }
  const monthly = Object.values(monthlyMap)
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map((entry) => ({
      month: formatMonthLabel(entry.monthKey),
      completed: entry.completed,
      upcoming: entry.upcoming,
    }));

  const meetingStatusPie = [
    { name: 'Completed', value: meetingsCompleted, color: '#14D6BA' },
    { name: 'Upcoming', value: meetingsUpcoming, color: '#38BDF8' },
    { name: 'Cancelled', value: meetingsCancelled, color: '#688280' },
  ].filter((d) => d.value > 0);

  const retentionPie = [
    { name: 'Hindsight synced', value: retainedCloud, color: '#14D6BA' },
    { name: 'Workspace record only', value: workspaceOnlyMeetings, color: '#38BDF8' },
  ].filter((d) => d.value > 0);

  const completedTasks = tasks.filter((t) => t.done).length;
  const openTasks = tasks.filter((t) => !t.done).length;
  const overdue = tasks.filter((t) => !t.done && t.due && t.due < today).length;
  const inProgress = tasks.filter((t) => !t.done && t.status === 'in_progress' && !(t.due && t.due < today)).length;
  const openOnly = Math.max(0, openTasks - overdue - inProgress);
  const completionRate = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const commitmentPie = [
    { name: 'Completed', value: completedTasks, color: '#22C55E' },
    { name: 'In progress', value: inProgress, color: '#14D6BA' },
    { name: 'Open', value: openOnly, color: '#38BDF8' },
    { name: 'Overdue', value: overdue, color: '#EF4444' },
  ].filter((d) => d.value > 0);

  const priorityData = [
    { priority: 'High', open: tasks.filter((t) => !t.done && t.priority === 'high').length, done: tasks.filter((t) => t.done && t.priority === 'high').length },
    { priority: 'Medium', open: tasks.filter((t) => !t.done && t.priority === 'medium').length, done: tasks.filter((t) => t.done && t.priority === 'medium').length },
    { priority: 'Low', open: tasks.filter((t) => !t.done && t.priority === 'low').length, done: tasks.filter((t) => t.done && t.priority === 'low').length },
  ].filter((p) => p.open + p.done > 0);

  let cumulativeMem = 0;
  const knowledgeSeries = [...meetings]
    .filter((m) => m.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((m) => {
      const gained =
        (m.summary ? 1 : 0) +
        m.decisions.length +
        m.concerns.length +
        m.commitments.length +
        (m.followupDraft ? 1 : 0);
      cumulativeMem += Math.max(gained, 1);
      return {
        date: formatShortDate(m.date),
        meeting: m.title,
        total: cumulativeMem,
      };
    });

  const clientMap = new Map<string, { client: string; meetings: number; decisions: number; tasks: number }>();
  const meetingById = new Map(meetings.map((m) => [m.id, m]));
  for (const m of meetings) {
    const c = m.client || 'Internal / General';
    const cur = clientMap.get(c) || { client: c, meetings: 0, decisions: 0, tasks: 0 };
    cur.meetings += 1;
    cur.decisions += m.decisions.length;
    clientMap.set(c, cur);
  }
  for (const t of tasks) {
    const m = t.meetingId ? meetingById.get(t.meetingId) : undefined;
    const c = m?.client || 'Internal / General';
    const cur = clientMap.get(c) || { client: c, meetings: 0, decisions: 0, tasks: 0 };
    cur.tasks += 1;
    clientMap.set(c, cur);
  }
  const clientActivity = Array.from(clientMap.values()).sort((a, b) => b.meetings - a.meetings);

  const recallChartData = [...recalls]
    .slice(0, 8)
    .reverse()
    .map((r, i) => ({
      query: r.query.length > 22 ? `${r.query.slice(0, 22)}…` : r.query,
      hits: r.count,
      idx: i + 1,
    }));

  const ownerMap = new Map<string, { owner: string; completed: number; open: number }>();
  for (const t of tasks) {
    const key = (t.owner || 'Unassigned').trim();
    const cur = ownerMap.get(key) || { owner: key, completed: 0, open: 0 };
    if (t.done) cur.completed += 1;
    else cur.open += 1;
    ownerMap.set(key, cur);
  }
  const ownerWorkload = Array.from(ownerMap.values()).sort(
    (a, b) => b.open + b.completed - (a.open + a.completed)
  );

  const memoryCategoryData = WORKSPACE_MEMORY_CATEGORIES.map((cat) => ({
    category: cat,
    count: memoryRecords.filter((r) => r.category === cat).length,
  })).filter((d) => d.count > 0);

  const kpis = [
    { label: 'Total meetings', value: meetings.length, sub: `${retainedCloud} synced to Hindsight Cloud` },
    { label: 'Meetings completed', value: meetingsCompleted, sub: `${meetingsUpcoming} upcoming` },
    { label: 'Upcoming meetings', value: meetingsUpcoming, sub: 'Ready for prep briefs' },
    { label: 'Open commitments', value: openTasks, sub: `${overdue} overdue`, warn: overdue > 0 },
    { label: 'Completed tasks', value: completedTasks, sub: `of ${tasks.length} total tasks` },
    { label: 'Memory records', value: memoryRecords.length, sub: `${memoryCategoryData.length} categories active` },
    { label: 'Follow-up completion rate', value: `${completionRate}%`, sub: `${completedTasks}/${tasks.length || 0} resolved` },
    { label: 'Total memory recalls', value: totalRecalls, sub: `${recalls.length} recent logs recorded` },
  ];

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[rgba(154,204,200,0.12)] border border-[rgba(154,204,200,0.12)] rounded-xl overflow-hidden">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-[#0B1E1E] px-5 py-4">
            <p className="text-xs text-[#93ABA9]">{kpi.label}</p>
            <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#EEF4F3]">{kpi.value}</p>
            <p className={`mt-1 text-xs tabular-nums ${kpi.warn ? 'text-[#EF4444]' : 'text-[#688280]'}`}>{kpi.sub}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Meetings over time</h3>
          {monthly.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" vertical={false} />
                  <XAxis dataKey="month" stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} stroke="#688280" fontSize={12} width={28} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#14D6BA" maxBarSize={44} />
                  <Bar dataKey="upcoming" name="Upcoming" stackId="a" fill="#38BDF8" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No meeting data" description="Add meetings to visualize monthly trends." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Task completion & overdue</h3>
          {commitmentPie.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={commitmentPie} dataKey="value" nameKey="name" innerRadius={58} outerRadius={90} paddingAngle={3}>
                    {commitmentPie.map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No tasks recorded" description="Create or extract tasks to view commitment health." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Meeting status distribution</h3>
          {meetingStatusPie.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={meetingStatusPie} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>
                    {meetingStatusPie.map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No meetings yet" description="Schedule meetings to view status distribution." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Priority distribution</h3>
          {priorityData.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={priorityData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" vertical={false} />
                  <XAxis dataKey="priority" stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} stroke="#688280" fontSize={12} width={28} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                  <Bar dataKey="open" name="Pending" stackId="p" fill="#F59E0B" maxBarSize={48} />
                  <Bar dataKey="done" name="Completed" stackId="p" fill="#22C55E" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No tasks yet" description="Task priorities appear once commitments exist." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Memory growth</h3>
            <span className="text-[11px] font-mono text-[#688280]">Workspace records</span>
          </div>
          {knowledgeSeries.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={knowledgeSeries}>
                  <defs>
                    <linearGradient id="mmMemGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#14D6BA" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#14D6BA" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" vertical={false} />
                  <XAxis dataKey="date" stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} stroke="#688280" fontSize={12} width={32} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} />
                  <Area type="monotone" dataKey="total" name="Cumulative records" stroke="#14D6BA" strokeWidth={2} fill="url(#mmMemGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No completed meetings yet" description="Complete meetings to track cumulative memory growth." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Commitments by owner</h3>
          {ownerWorkload.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ownerWorkload} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="owner" stroke="#93ABA9" fontSize={11} width={115} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                  <Bar dataKey="completed" name="Completed" stackId="b" fill="#22C55E" barSize={15} />
                  <Bar dataKey="open" name="Pending" stackId="b" fill="#F59E0B" radius={[0, 4, 4, 0]} barSize={15} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No owners assigned" description="Assign task owners to visualize workload across stakeholders." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Client activity</h3>
          {clientActivity.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={clientActivity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" vertical={false} />
                  <XAxis dataKey="client" stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} stroke="#688280" fontSize={12} width={28} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                  <Bar dataKey="meetings" name="Meetings" fill="#14D6BA" maxBarSize={36} />
                  <Bar dataKey="decisions" name="Decisions" fill="#38BDF8" maxBarSize={36} />
                  <Bar dataKey="tasks" name="Tasks" fill="#F59E0B" maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No client activity yet" description="Client activity appears once meetings are added." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <h3 className="text-sm font-semibold text-[#EEF4F3] mb-4">Meeting retention (Cloud vs. Workspace)</h3>
          {retentionPie.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={retentionPie} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>
                    {retentionPie.map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#93ABA9' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No retention records" description="Meetings appear here once stored in your workspace." />
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Memory categories</h3>
            <span className="text-xs font-mono text-[#688280] tabular-nums">{memoryRecords.length} records</span>
          </div>
          {memoryCategoryData.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={memoryCategoryData} layout="vertical" margin={{ left: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="#688280" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="category" stroke="#93ABA9" fontSize={11} width={118} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Bar dataKey="count" name="Records" fill="#38BDF8" radius={[0, 4, 4, 0]} barSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No memory records yet" description="Completed meetings and tasks populate organizational memory categories." />
          )}
        </div>

        <div className="surface-panel rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#EEF4F3]">Recall activity</h3>
            <span className="text-xs font-mono text-[#688280] tabular-nums">{recalls.length} recorded queries</span>
          </div>
          {recallChartData.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={recallChartData} margin={{ bottom: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,204,200,0.08)" vertical={false} />
                  <XAxis dataKey="query" stroke="#688280" fontSize={11} tickLine={false} axisLine={false} interval={0} angle={-12} textAnchor="end" height={54} />
                  <YAxis allowDecimals={false} stroke="#688280" fontSize={12} width={28} tickLine={false} axisLine={false} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(20,214,186,0.08)' }} />
                  <Bar dataKey="hits" name="Matched records" fill="#14D6BA" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState title="No recall queries yet" description="Run searches in Memory → Recall & Retain to populate recall activity." />
          )}
        </div>
      </div>
    </div>
  );
}
