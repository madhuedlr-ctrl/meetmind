import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui';

export function LandingPage({
  onGetStarted,
  onSignIn,
}: {
  onGetStarted: () => void;
  onSignIn: () => void;
}) {
  const capabilities = [
    {
      index: '01',
      title: 'Structured conversation capture',
      body: 'Paste or upload any meeting transcript. Groq extracts a factual summary, topics, decisions, client concerns, commitments, and dated action items for your review.',
    },
    {
      index: '02',
      title: 'Long-term memory per user',
      body: 'Approved meeting takeaways are retained in an isolated Hindsight Cloud memory bank unique to your account. Re-syncing replaces stale facts cleanly.',
    },
    {
      index: '03',
      title: 'Evidence-backed preparation briefs',
      body: 'Generate structured pre-meeting briefs grounded in recalled history and open commitments, with clickable source citations and clear separation of fact versus suggestion.',
    },
    {
      index: '04',
      title: 'Memory comparison & accountability',
      body: 'Ask questions across past meetings or run side-by-side Memory on versus Memory off comparisons. Track follow-ups with owners, priorities, and overdue alerts.',
    },
  ];

  const steps = [
    {
      num: '1',
      title: 'Capture & extract',
      body: 'Log meetings, attach notes or transcripts, and extract structured facts with Groq.',
    },
    {
      num: '2',
      title: 'Review & retain',
      body: 'Edit extracted decisions and tasks before committing to Firestore and retaining to Hindsight.',
    },
    {
      num: '3',
      title: 'Prepare & execute',
      body: 'Walk into every check-in with recalled context, open commitments, and a drafted follow-up.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#061313] text-[#EEF4F3]">
      {/* Strict 3-zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[rgba(154,204,200,0.12)] bg-[#061313]/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base font-bold tracking-[0.04em] text-[#EEF4F3] whitespace-nowrap shrink-0"
          >
            MEETMIND
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#93ABA9]">
            <a href="#capabilities" className="hover:text-[#EEF4F3] transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-[#EEF4F3] transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#security" className="hover:text-[#EEF4F3] transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
            <a href="#integrations" className="hover:text-[#EEF4F3] transition-colors whitespace-nowrap shrink-0">
              Integrations
            </a>
          </nav>

          <Button size="sm" onClick={onSignIn} className="shrink-0">
            Sign in
          </Button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#14D6BA] tracking-wide mb-4">
                Enterprise meeting intelligence
              </p>
              <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-[#EEF4F3] max-w-2xl">
                Meetings that remember every decision and commitment.
              </h1>
              <p className="mt-6 text-base sm:text-lg text-[#93ABA9] leading-relaxed max-w-xl">
                MEETMIND turns transcripts and notes into durable organizational memory — helping account leads and delivery teams walk into every meeting prepared and close every follow-up on time.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Button onClick={onGetStarted}>
                  Open workspace
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button variant="ghost" onClick={onSignIn}>
                  Sign in with existing account
                </Button>
              </div>
              <p className="mt-8 text-xs text-[#688280]">
                New accounts start with a clean empty workspace · Optional isolated sample workspace included
              </p>
            </div>

            {/* Structured Product Preview (illustrative format) */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="surface-panel rounded-xl p-6 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[rgba(154,204,200,0.12)]">
                    <div>
                      <p className="text-xs text-[#93ABA9]">Illustrative brief structure</p>
                      <h2 className="mt-1 text-base font-semibold text-[#EEF4F3]">
                        Delivery check-in — Alex Morgan
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-[#93ABA9] tabular-nums shrink-0">
                      15:00
                    </span>
                  </div>

                  <div className="divide-y divide-[rgba(154,204,200,0.08)] mt-2">
                    <div className="py-4">
                      <p className="text-xs font-medium text-[#22C55E] mb-1">
                        From memory · <span className="font-mono">[M1]</span>
                      </p>
                      <p className="text-sm text-[#D6E4E3] leading-relaxed">
                        Final delivery deadline confirmed for January 15. Client raised concerns about earlier delivery delays.
                      </p>
                    </div>
                    <div className="py-4">
                      <p className="text-xs font-medium text-[#22C55E] mb-1">
                        Outstanding commitment · <span className="font-mono">[M2]</span>
                      </p>
                      <p className="text-sm text-[#D6E4E3] leading-relaxed">
                        Weekly written progress reports promised every Friday before 4 PM.
                      </p>
                    </div>
                    <div className="py-4">
                      <p className="text-xs font-medium text-[#F59E0B] mb-1">
                        Talking point (suggestion)
                      </p>
                      <p className="text-sm text-[#D6E4E3] leading-relaxed">
                        Open by confirming schedule confidence for January 15 and reviewing Friday report feedback.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[rgba(154,204,200,0.12)] flex items-center justify-between text-xs text-[#688280]">
                  <span>Sources cited inline</span>
                  <span className="font-mono">2 memories · 1 open task</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities (balanced 2x2 grid) */}
        <section id="capabilities" className="border-t border-[rgba(154,204,200,0.1)] py-20">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#EEF4F3]">
                Built for recurring client and execution workflows
              </h2>
              <p className="mt-3 text-sm sm:text-base text-[#93ABA9] leading-relaxed">
                Every workflow keeps humans in review before knowledge becomes durable memory or team commitments.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-px bg-[rgba(154,204,200,0.12)] border border-[rgba(154,204,200,0.12)] rounded-xl overflow-hidden">
              {capabilities.map((item) => (
                <div key={item.index} className="bg-[#0B1E1E] p-8">
                  <span className="font-mono text-xs text-[#14D6BA] tabular-nums">{item.index}.</span>
                  <h3 className="mt-3 text-lg font-semibold text-[#EEF4F3]">{item.title}</h3>
                  <p className="mt-2.5 text-sm text-[#93ABA9] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="workflow" className="border-t border-[rgba(154,204,200,0.1)] py-20">
          <div className="max-w-7xl mx-auto px-6">
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#EEF4F3] mb-12">
              From transcript to recalled brief in three steps
            </h2>
            <div className="grid md:grid-cols-3 gap-10">
              {steps.map((s) => (
                <div key={s.num} className="border-t border-[rgba(154,204,200,0.2)] pt-5">
                  <span className="font-mono text-xs text-[#93ABA9] tabular-nums">Step {s.num}</span>
                  <h3 className="mt-2 text-lg font-semibold text-[#EEF4F3]">{s.title}</h3>
                  <p className="mt-2 text-sm text-[#93ABA9] leading-relaxed">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Security & Integrations */}
        <section id="security" className="border-t border-[rgba(154,204,200,0.1)] py-20">
          <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-12">
            <div>
              <div className="flex items-center gap-2 text-[#14D6BA] mb-3">
                <ShieldCheck className="w-4 h-4" />
                <span className="text-xs font-medium">Architecture & data isolation</span>
              </div>
              <h2 className="text-2xl font-semibold text-[#EEF4F3]">
                User-scoped by design across database and memory
              </h2>
              <p className="mt-3 text-sm text-[#93ABA9] leading-relaxed">
                Records persist in Cloud Firestore under strict per-user paths protected by security rules requiring verified identity. Backend API routes verify Firebase ID tokens cryptographically using Google’s published public keys before invoking Groq or Hindsight Cloud.
              </p>
              <p className="mt-3 text-sm text-[#93ABA9] leading-relaxed">
                Every user receives a separate hashed Hindsight memory bank, and sample data is stored in its own isolated partition so it never mixes with live customer history.
              </p>
            </div>

            <div id="integrations" className="surface-panel rounded-xl divide-y divide-[rgba(154,204,200,0.1)]">
              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#EEF4F3]">Groq</p>
                  <p className="text-xs text-[#93ABA9]">Transcript extraction, briefs, assistant, and follow-up drafts</p>
                </div>
                <span className="text-xs text-[#93ABA9] shrink-0">Server secret</span>
              </div>
              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#EEF4F3]">Hindsight Cloud</p>
                  <p className="text-xs text-[#93ABA9]">Per-user persistent memory banks and document lifecycle</p>
                </div>
                <span className="text-xs text-[#93ABA9] shrink-0">Server secret</span>
              </div>
              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#EEF4F3]">Firebase Auth & Firestore</p>
                  <p className="text-xs text-[#93ABA9]">Account authentication and isolated multi-user persistence</p>
                </div>
                <span className="text-xs text-[#22C55E] shrink-0">Provisioned</span>
              </div>
              <div className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#EEF4F3]">Calendar, Email sending & Slack</p>
                  <p className="text-xs text-[#93ABA9]">OAuth connectors are not yet built</p>
                </div>
                <span className="text-xs text-[#688280] shrink-0">Not available</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[rgba(154,204,200,0.1)] py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#688280]">
          <span>MEETMIND · Meetings with Memory</span>
          <button
            type="button"
            onClick={onSignIn}
            className="text-[#93ABA9] hover:text-[#EEF4F3] transition-colors"
          >
            Sign in to workspace
          </button>
        </div>
      </footer>
    </div>
  );
}
