import { useState } from 'react';
import { motion, MotionConfig } from 'framer-motion';
import {
  BarChart3,
  Brain,
  CalendarDays,
  LayoutDashboard,
  ListChecks,
  Menu,
  MessageSquare,
  PanelLeft,
  Plug,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './lib/auth-context';
import { ErrorBoundary, ToastProvider } from './components/ui';
import { LandingPage } from './pages/LandingPage';
import { AuthPage, EmailVerificationGate } from './pages/AuthPage';
import { OverviewPage } from './pages/OverviewPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { PrepPage } from './pages/PrepPage';
import { MemoryPage } from './pages/MemoryPage';
import { TasksPage } from './pages/TasksPage';
import { PeoplePage } from './pages/PeoplePage';
import { AssistantPage } from './pages/AssistantPage';
import { IntegrationsPage } from './pages/IntegrationsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { AppPage } from './shared/types';

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'meetings', label: 'Meetings', icon: CalendarDays },
  { id: 'prep', label: 'Meeting Prep', icon: Sparkles },
  { id: 'memory', label: 'Memory', icon: Brain },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'people', label: 'People', icon: Users },
  { id: 'assistant', label: 'AI Assistant', icon: MessageSquare },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const PAGE_DESC: Record<AppPage, string> = {
  overview: 'Workspace summary, upcoming reviews, and open commitments',
  meetings: 'Manage conversations, transcripts, extraction, and follow-ups',
  prep: 'Persisted pre-meeting briefs grounded in workspace records and Hindsight Cloud',
  memory: 'Structured workspace records and Hindsight Cloud memory recall',
  tasks: 'Track commitments, owners, priorities, and overdue follow-ups',
  people: 'Stakeholders, accounts, and participants across your meetings',
  assistant: 'Saved conversations and Memory on versus off comparisons',
  analytics: 'Metrics and charts computed directly from your Firestore records',
  integrations: 'Live status for Groq, Hindsight Cloud, and Firebase Auth',
  settings: 'Profile, memory grounding defaults, and workspace data management',
};

function WorkspaceShell() {
  const { user, profile, workspace, sampleSeeded, ready, authError, setWorkspace } = useAuth();
  const [publicView, setPublicView] = useState<'landing' | 'login' | 'register'>('landing');
  const [page, setPage] = useState<AppPage>('overview');
  const [targetMeetingId, setTargetMeetingId] = useState<string | undefined>(undefined);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#061313] flex items-center justify-center text-sm text-[#93ABA9]">
        Loading workspace…
      </div>
    );
  }

  if (!user) {
    if (publicView === 'landing') {
      return (
        <LandingPage
          onGetStarted={() => setPublicView('register')}
          onSignIn={() => setPublicView('login')}
        />
      );
    }
    return <AuthPage initialMode={publicView} onBack={() => setPublicView('landing')} />;
  }

  if (!user.emailVerified) {
    return <EmailVerificationGate />;
  }

  const navigate = (nextPage: AppPage, meetingId?: string) => {
    setTargetMeetingId(meetingId);
    setPage(nextPage);
    setMobileNavOpen(false);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === page) || NAV_ITEMS[0];
  const displayName = profile?.displayName || user.displayName || user.email || 'User';

  const renderPage = () => {
    switch (page) {
      case 'overview':
        return <OverviewPage onNavigate={navigate} />;
      case 'meetings':
        return <MeetingsPage onNavigate={navigate} initialMeetingId={targetMeetingId} />;
      case 'prep':
        return <PrepPage key={targetMeetingId || 'prep'} initialMeetingId={targetMeetingId} />;
      case 'memory':
        return <MemoryPage onNavigate={navigate} />;
      case 'tasks':
        return <TasksPage onNavigate={navigate} />;
      case 'people':
        return <PeoplePage onNavigate={navigate} />;
      case 'assistant':
        return <AssistantPage onNavigate={navigate} />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'integrations':
        return <IntegrationsPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 flex items-center justify-between border-b border-[rgba(154,204,200,0.1)]">
        {!collapsed && (
          <span className="text-sm font-bold tracking-[0.04em] text-[#EEF4F3] whitespace-nowrap">
            MEETMIND
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label="Toggle sidebar"
          className="hidden lg:inline-flex items-center justify-center w-8 h-8 rounded-md text-[#93ABA9] hover:text-[#EEF4F3] hover:bg-[#102828]"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-[#93ABA9] hover:text-[#EEF4F3]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = page === id;
          return (
            <button
              key={id}
              type="button"
              title={collapsed ? label : undefined}
              aria-current={active ? 'page' : undefined}
              onClick={() => navigate(id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#143232] text-[#EEF4F3]'
                  : 'text-[#93ABA9] hover:text-[#EEF4F3] hover:bg-[#102828]/70'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">{label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[rgba(154,204,200,0.1)]">
        <button
          type="button"
          onClick={() => navigate('settings')}
          className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-[#102828] transition-colors text-left ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <div className="w-8 h-8 rounded-full bg-[#14D6BA] text-[#031917] font-semibold text-xs flex items-center justify-center shrink-0">
            {displayName.charAt(0).toUpperCase()}
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#EEF4F3] truncate">{displayName}</p>
              <p className="text-[11px] text-[#688280] truncate">{user.email}</p>
            </div>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#061313] flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 sticky top-0 h-screen bg-[#081919] border-r border-[rgba(154,204,200,0.1)] transition-[width] duration-200 no-print ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-[260px] bg-[#081919] border-r border-[rgba(154,204,200,0.12)] h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 px-5 sm:px-8 border-b border-[rgba(154,204,200,0.1)] bg-[#061313]/92 backdrop-blur-md flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#93ABA9] hover:text-[#EEF4F3] hover:bg-[#102828]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-[#EEF4F3] truncate">
                {currentNav.label}
              </h1>
              <p className="hidden sm:block text-xs text-[#688280] truncate">{PAGE_DESC[page]}</p>
            </div>
          </div>

          {sampleSeeded && (
            <div className="inline-flex items-center p-1 rounded-lg bg-[#0B1E1E] border border-[rgba(154,204,200,0.16)] shrink-0">
              <button
                type="button"
                onClick={() => setWorkspace('live')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  workspace === 'live' ? 'bg-[#143232] text-[#EEF4F3]' : 'text-[#93ABA9] hover:text-[#EEF4F3]'
                }`}
              >
                Live
              </button>
              <button
                type="button"
                onClick={() => setWorkspace('sample')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  workspace === 'sample' ? 'bg-[#F59E0B]/20 text-[#F59E0B]' : 'text-[#93ABA9] hover:text-[#EEF4F3]'
                }`}
              >
                Sample
              </button>
            </div>
          )}
        </header>

        {workspace === 'sample' && (
          <div className="px-5 sm:px-8 py-2.5 border-b border-[#F59E0B]/25 bg-[#F59E0B]/8 text-xs text-[#FCD34D] flex flex-wrap items-center justify-between gap-2 no-print">
            <span>Viewing isolated sample workspace (Alex Morgan scenario). Real customer records are separate.</span>
            <button
              type="button"
              onClick={() => setWorkspace('live')}
              className="font-medium underline underline-offset-2 hover:text-[#EEF4F3]"
            >
              Switch to live workspace
            </button>
          </div>
        )}

        {authError && (
          <div className="px-5 sm:px-8 pt-4">
            <div className="rounded-lg border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#FCA5A5]">
              {authError}
            </div>
          </div>
        )}

        <main className="flex-1 p-5 sm:p-8 max-w-[1360px] w-full mx-auto">
          <motion.div
            key={`${workspace}-${page}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {renderPage()}
          </motion.div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <AuthProvider>
            <WorkspaceShell />
          </AuthProvider>
        </ToastProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
