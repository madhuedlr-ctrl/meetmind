import { addDaysLocalISO } from './dates';
import type { TaskPriority, WorkspaceScope, TaskStatus } from '../shared/types';

export const MICROSOFT_CLIENT_NAME = 'Microsoft';
export const MICROSOFT_WORKSPACE_LABEL = 'Microsoft — Client Workspace';
export const MICROSOFT_ID_PREFIX = 'msft_';
export const MICROSOFT_SEED_VERSION = 'v2-8-stakeholders';

const LEGACY_STAKEHOLDER_MARKERS = ['Satya Krishnan', 'Hannah Brooks', 'David Morales', 'Kevin Sato', 'Priya Nair'];

export interface StakeholderProfile {
  name: string;
  role: string;
  organization: string;
  department: string;
  email: string;
  focus: string;
  relationshipContext: string;
  pendingFollowUps: string;
}

export const MICROSOFT_STAKEHOLDERS: StakeholderProfile[] = [
  {
    name: 'Alex Morgan',
    role: 'Director of AI Strategy',
    organization: 'Microsoft',
    department: 'Enterprise AI Strategy',
    email: 'alex.morgan@microsoft.example',
    focus: 'RAG vs. fine-tuning selection, Responsible AI quality bar (>=92% citation accuracy), zero data retention, and EU data residency.',
    relationshipContext: 'Primary technical decision-maker for AI architecture principles and trust guidelines. Strongly favors verifiable citation-backed outputs over generative fluency.',
    pendingFollowUps: 'Review golden 200-question evaluation accuracy results ahead of Wave 1 Pilot Go-Live.',
  },
  {
    name: 'Sarah Chen',
    role: 'Program Manager',
    organization: 'Microsoft',
    department: 'AI Platform Delivery',
    email: 'sarah.chen@microsoft.example',
    focus: 'Delivery schedule, 40-engineer Wave 1 Pilot cohort coordination, weekly Tuesday checkpoints, and executive status reporting.',
    relationshipContext: 'Day-to-day program counterpart who tracks milestone dates, cross-team dependencies, and readiness gates across engineering and security.',
    pendingFollowUps: 'Receive promised weekly Friday progress summary and confirm final 40-engineer pilot roster.',
  },
  {
    name: 'James Wilson',
    role: 'Enterprise Architect',
    organization: 'Microsoft',
    department: 'Cloud Architecture & Infrastructure',
    email: 'james.wilson@microsoft.example',
    focus: 'Dual-region Azure topology (East US 2 and West Europe), Azure AI Search hybrid indexing, Entra ID SSO, and latency SLAs (<=2.5s p95).',
    relationshipContext: 'Owns Azure landing zone governance and capacity approvals. Enforces hard GDPR regional separation with zero cross-region failover.',
    pendingFollowUps: 'Confirm West Europe model inference quota increase approval before EMEA Wave 1 launch.',
  },
  {
    name: 'Emily Davis',
    role: 'Product Lead',
    organization: 'Microsoft',
    department: 'Global Field Operations Product',
    email: 'emily.davis@microsoft.example',
    focus: 'User workflows for 1,200 field solution architects, pilot adoption metrics, and Phase 2 Incident Resolution Memory and Meeting Prep Briefs.',
    relationshipContext: 'Champions high-ROI field workflows while respecting the Phase 1 scope boundary so Wave 1 ships on schedule.',
    pendingFollowUps: 'Provide 15 anonymized escalation post-mortems to validate Phase 2 workflow concepts.',
  },
  {
    name: 'Michael Brown',
    role: 'Security Lead',
    organization: 'Microsoft',
    department: 'Enterprise Security & Compliance',
    email: 'michael.brown@microsoft.example',
    focus: 'Pilot security review, formal Threat Model sign-off, Private Link networking, Customer-Managed Keys (CMK), and SOC 2 Type II readiness.',
    relationshipContext: 'Gatekeeper for Wave 1 Pilot Go-Live. Zero cross-ACL leakage across 500 synthetic tests cleared the main data-exposure concern, but formal sign-off remains open.',
    pendingFollowUps: 'Complete overdue Pilot Security Review & Threat Model sign-off including prompt-injection appendix.',
  },
  {
    name: 'Daniel Roberts',
    role: 'Data Engineering Lead',
    organization: 'Microsoft',
    department: 'Data Platform & Knowledge Engineering',
    email: 'daniel.roberts@microsoft.example',
    focus: 'SharePoint Graph delta connectors, Entra ID ACL trimming metadata, incremental indexing latency (<15 min SLA), and parallel OCR chunking.',
    relationshipContext: 'Hands-on engineering lead resolving scanned PDF sync spikes and maintaining the CI cross-ACL leakage harness.',
    pendingFollowUps: 'Close overdue SharePoint PDF delta sync optimization to stay consistently under 15 minutes.',
  },
  {
    name: 'Olivia Martin',
    role: 'Business Analyst',
    organization: 'Microsoft',
    department: 'Operations Excellence & Governance',
    email: 'olivia.martin@microsoft.example',
    focus: 'Search-time KPI baselines (40% reduction target), escalation triage benchmarks, 200-question evaluation rubric coordination, and EMEA works council notice.',
    relationshipContext: 'Translates field feedback and regulatory steps into trackable acceptance criteria and executive briefing packets.',
    pendingFollowUps: 'Submit German works council 10-day pilot notification packet once West Europe quota clears.',
  },
  {
    name: 'Ryan Taylor',
    role: 'Project Sponsor',
    organization: 'Microsoft',
    department: 'Enterprise Field Engineering Leadership',
    email: 'ryan.taylor@microsoft.example',
    focus: 'Executive sponsorship, $180,000 Phase 1 budget approval, global rollout governance (40 -> 250 -> 1,200 engineers), and SOC 2 timeline protection.',
    relationshipContext: 'Decision-maker for funding and scope protection. Prioritizes predictable delivery and measurable ROI over premature feature expansion.',
    pendingFollowUps: 'Review Wave 1 Go/No-Go readiness gates and approve Phase 1 burn-rate tracking baseline.',
  },
];

const stakeholderMap = new Map<string, StakeholderProfile>(
  MICROSOFT_STAKEHOLDERS.map((s) => [s.name.toLowerCase(), s])
);

export function getStakeholderProfile(name: string): StakeholderProfile | undefined {
  return stakeholderMap.get(name.trim().toLowerCase());
}

export function isLegacyMicrosoftSeed(meetings: Array<{ id: string; participants?: string[] }>): boolean {
  const discovery = meetings.find((m) => m.id === 'msft_mtg_discovery');
  if (!discovery) return false;
  const participants = discovery.participants || [];
  return participants.some((p) => LEGACY_STAKEHOLDER_MARKERS.includes(p));
}

export interface SeedMeetingSpec {
  id: string;
  title: string;
  client: string;
  date: string;
  time: string;
  participants: string[];
  status: 'upcoming' | 'completed' | 'cancelled';
  agenda: string;
  notes: string;
  transcript: string;
  summary: string;
  topics: string[];
  decisions: string[];
  concerns: string[];
  commitments: string[];
  followupDraft: string;
}

export interface SeedTaskSpec {
  id: string;
  meetingId: string;
  title: string;
  description: string;
  owner: string;
  due: string;
  priority: TaskPriority;
  status: TaskStatus;
  done: boolean;
  ai: boolean;
}

export interface SeedConversationSpec {
  id: string;
  title: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    memories: string[];
    memoryError: string;
    usedMemory: boolean;
  }>;
}

export interface SeedBriefSpec {
  id: string;
  meetingId: string;
  meetingTitle: string;
  content: string;
  memories: string[];
  memoryError: string;
  model: string;
}

export interface SeedRecallSpec {
  id: string;
  query: string;
  count: number;
}

export function buildMicrosoftSeedData(workspace: WorkspaceScope = 'live') {
  const dDiscovery = addDaysLocalISO(-36);
  const dStrategy = addDaysLocalISO(-22);
  const dArch = addDaysLocalISO(-12);
  const dIdea = addDaysLocalISO(-3);
  const dUpcoming = addDaysLocalISO(2);

  const dDueDone1 = addDaysLocalISO(-28);
  const dDueDone2 = addDaysLocalISO(-18);
  const dDueDone3 = addDaysLocalISO(-10);
  const dDueDone4 = addDaysLocalISO(-6);
  const dDueOverdue1 = addDaysLocalISO(-2);
  const dDueOverdue2 = addDaysLocalISO(-1);
  const dDueSoon1 = addDaysLocalISO(1);
  const dDueSoon2 = addDaysLocalISO(3);
  const dDueSoon3 = addDaysLocalISO(5);
  const dDueSoon4 = addDaysLocalISO(8);
  const dDueLater1 = addDaysLocalISO(12);
  const dDueLater2 = addDaysLocalISO(16);

  const meetings: SeedMeetingSpec[] = [
    {
      id: 'msft_mtg_discovery',
      title: 'Initial Project Discovery Meeting',
      client: MICROSOFT_CLIENT_NAME,
      date: dDiscovery,
      time: '10:00',
      participants: ['Ryan Taylor', 'Sarah Chen', 'James Wilson', 'Olivia Martin', 'Daniel Roberts'],
      status: 'completed',
      agenda:
        'Align on business objectives for the Enterprise Knowledge Copilot, define Phase 1 scope for Field Operations, confirm Azure landing zone constraints, and establish governance cadence.',
      notes:
        'Client information: Microsoft Enterprise Field Engineering supports 1,200 field solution architects across North America and EMEA. Technical guides, escalation histories, and compliance policies are fragmented across SharePoint, Teams wikis, and PDF runbooks.\n' +
        'Project: Enterprise Knowledge Copilot — Phase 1 targets Field Operations with a controlled 40-engineer Wave 1 Pilot inside Microsoft’s existing Azure landing zone.\n' +
        'Business objectives: Reduce time spent searching for authoritative technical answers by 40% and shorten escalation triage preparation from 90 minutes to under 15 minutes.\n' +
        'Preferences: Stakeholders prefer concise executive summaries every Friday before 4 PM and mandatory inline source citations on every answer rather than ungrounded responses.\n' +
        'Risks: Legacy SharePoint libraries contain historical permission drift that could expose restricted documents if indexed blindly; SOC 2 Type II audit window opens in 10 weeks, tightening security review timelines.',
      transcript:
        'Ryan Taylor: Thanks everyone for joining the initial discovery session. Our field architects lose hours every week hunting across SharePoint, Teams wikis, and old escalation decks. We need an Enterprise Knowledge Copilot that delivers verified answers with direct citations—never guesses.\n' +
        'Sarah Chen: For Phase 1, we recommend focusing exclusively on Field Operations—roughly 1,200 field engineers globally, starting with a controlled 40-engineer Wave 1 Pilot. We also need a crisp written progress summary sent to me every Friday before 4 PM.\n' +
        'James Wilson: Everything must deploy inside our existing Azure landing zone using Entra ID SSO. No external identity stores and no public data egress.\n' +
        'Daniel Roberts: One important flag from Data Engineering—several legacy SharePoint libraries have drifted permissions from earlier reorganizations. We cannot index a document unless retrieval enforces the caller’s exact Entra ID group membership.\n' +
        'Olivia Martin: I captured our baseline KPIs: cut search time by 40% and reduce customer escalation triage prep from 90 minutes to under 15 minutes.\n' +
        'Ryan Taylor: Keep our SOC 2 Type II audit window firmly on the radar. It opens in 10 weeks, so Pilot Go-Live requires formal security review sign-off beforehand.\n' +
        'Sarah Chen: We will hold weekly Tuesday architecture and delivery checkpoints, with our AI Strategy and Requirements Discussion locked in for two weeks from today.',
      summary:
        'Aligned with Microsoft Enterprise Field Engineering on building the Enterprise Knowledge Copilot for Field Operations (1,200 architects) inside Microsoft’s Azure landing zone with Entra ID SSO. Baseline KPIs set at 40% search-time reduction and triage prep under 15 minutes. Flagged SharePoint permission drift and the 10-week SOC 2 Type II audit window as critical prerequisites, and committed to weekly Friday progress summaries for Sarah Chen.',
      topics: [
        'Enterprise Field Engineering knowledge fragmentation',
        'Phase 1 scope for Field Operations (1,200 architects)',
        'Azure landing zone and Entra ID SSO requirements',
        'SharePoint permission drift and ACL enforcement',
        'SOC 2 Type II audit window readiness',
        'Weekly checkpoint and Friday reporting cadence',
      ],
      decisions: [
        'Focus Phase 1 exclusively on Enterprise Knowledge Copilot for Field Operations (1,200 architects)',
        'Deploy strictly inside Microsoft’s existing Azure landing zone with Entra ID SSO authentication',
        'Require verifiable inline source citations on every answer rather than ungrounded generation',
        'Hold weekly Tuesday checkpoints and send written progress reports to Sarah Chen every Friday before 4 PM',
      ],
      concerns: [
        'Legacy SharePoint libraries contain historical permission drift risking unauthorized exposure if indexed blindly',
        'SOC 2 Type II audit window opens in 10 weeks, tightening security sign-off timelines',
        'Field architects will lose trust quickly if answers omit verifiable source links',
      ],
      commitments: [
        'James Wilson to share current Azure landing zone topology and Entra ID SSO specification',
        'Sarah Chen to compile the priority SharePoint repository inventory for Field Operations',
        'Delivery team to send Sarah Chen a written progress summary every Friday before 4 PM',
        'Olivia Martin to document baseline search-time and escalation triage KPI benchmarks',
      ],
      followupDraft:
        'Subject: Recap — Initial Project Discovery Meeting (Microsoft)\n\n' +
        'Hi Ryan, Sarah, James, Olivia, and Daniel,\n\n' +
        'Thank you for a focused kickoff on the Enterprise Knowledge Copilot.\n\n' +
        'Confirmed Decisions:\n' +
        '- Phase 1 focuses on Field Operations (1,200 architects) starting with a 40-engineer pilot.\n' +
        '- All components deploy inside Microsoft’s Azure landing zone using Entra ID SSO.\n' +
        '- Every answer must include verifiable inline citations.\n' +
        '- Weekly Tuesday checkpoints + written Friday progress summaries sent to Sarah Chen before 4 PM.\n\n' +
        'Next Steps:\n' +
        '- James Wilson: Share Azure landing zone topology and Entra ID SSO spec.\n' +
        '- Sarah Chen: Compile priority SharePoint repository inventory.\n' +
        '- Olivia Martin: Publish baseline KPIs (40% search-time reduction; triage prep <15 min).\n\n' +
        'Best regards,\nMEETMIND Delivery Team',
    },
    {
      id: 'msft_mtg_ai_strategy',
      title: 'AI Strategy and Requirements Discussion',
      client: MICROSOFT_CLIENT_NAME,
      date: dStrategy,
      time: '11:00',
      participants: ['Alex Morgan', 'Sarah Chen', 'Olivia Martin', 'Michael Brown', 'Ryan Taylor'],
      status: 'completed',
      agenda:
        'Review Azure landing zone packet from Discovery, evaluate RAG versus fine-tuning, establish Responsible AI accuracy targets, latency SLAs, zero data retention, and EU data residency requirements.',
      notes:
        'Client information: Follows Discovery confirmation of Azure-only deployment and Entra ID SSO.\n' +
        'Project: Enterprise Knowledge Copilot AI Architecture & Trust Baseline.\n' +
        'Business requirement confirmed: Every answer must visually distinguish verified retrieved facts from AI-generated recommendations and enforce zero data retention on inference endpoints.\n' +
        'Preferences: Alex Morgan prefers Retrieval-Augmented Generation (RAG) over model fine-tuning so policies stay fresh weekly and ACL permissions remain enforceable in real time.\n' +
        'Risks: Hallucination liability if policy guidance lacks verified citations; EU GDPR data residency mandates completely separate European indexes and inference traffic for German field teams.',
      transcript:
        'Sarah Chen: Building on our Discovery decisions, today Alex Morgan is leading the AI strategy selection and measurable quality gates required for Wave 1 Pilot.\n' +
        'Alex Morgan: I am firmly recommending Retrieval-Augmented Generation over fine-tuning for our AI strategy. Our product guides and compliance policies update every week, and fine-tuning cannot guarantee real-time document ACL enforcement or clean auditability. With RAG, we filter strictly on Entra ID group claims before a single snippet reaches the model prompt.\n' +
        'Michael Brown: From Security’s perspective, RAG is also essential for zero data retention compliance. We must disable training/retention on every inference endpoint and maintain immutable audit logs.\n' +
        'Olivia Martin: What quantitative release gates should govern Wave 1 Pilot launch?\n' +
        'Alex Morgan: At least 92% citation accuracy on a curated 200-question golden evaluation dataset, zero cross-ACL document leakage in automated security tests, and p95 response latency at or under 2.5 seconds. Equally important—every response must clearly separate retrieved facts from AI-generated suggestions.\n' +
        'Ryan Taylor: One critical requirement from EMEA leadership: our German field engineering team requires strict EU data residency. Prompts and indexed embeddings cannot leave European regions.\n' +
        'Sarah Chen: Got it. We will carry the RAG baseline, 92% citation gate, zero data retention, and EU residency directly into next week’s Project Planning and Architecture Review.',
      summary:
        'Selected Retrieval-Augmented Generation (RAG) with Entra ID group-based ACL pre-filtering over fine-tuning based on Alex Morgan’s AI strategy guidance. Established Responsible AI launch gates: >=92% citation accuracy on a 200-question golden rubric, zero cross-ACL leakage, <=2.5s p95 latency, zero data retention on inference endpoints, clear separation of facts vs. suggestions, and EU data residency for German field teams.',
      topics: [
        'RAG versus fine-tuning AI strategy evaluation',
        'Entra ID group-based ACL pre-filtering',
        'Responsible AI citation accuracy target (>=92%)',
        'Response latency SLA (<=2.5s p95)',
        'Zero data retention on inference endpoints',
        'EU data residency requirement for German field teams',
      ],
      decisions: [
        'Adopt Retrieval-Augmented Generation (RAG) instead of model fine-tuning for enterprise knowledge',
        'Enforce Entra ID group-based ACL filtering before any document chunks enter model prompts',
        'Set Wave 1 pilot release gate at >=92% citation accuracy, zero ACL leakage, and <=2.5s p95 latency',
        'Mandate zero data retention on inference endpoints and strict EU data residency for German teams',
        'Visually distinguish verified source facts from AI-generated recommendations in all outputs',
      ],
      concerns: [
        'Hallucination liability if policy guidance is surfaced without verified citations',
        'EU GDPR residency requires physically isolated European indexes and inference traffic',
        'Golden 200-question rubric must accurately reflect real escalation terminology',
      ],
      commitments: [
        'Olivia Martin to publish the 200-question Responsible AI golden evaluation rubric',
        'Alex Morgan to validate citation grounding thresholds and fact-vs-suggestion policy with Leadership',
        'Sarah Chen to nominate 40 field architects for the Wave 1 Pilot evaluation cohort',
        'Delivery team to deliver the dual-region East US 2 and West Europe RAG blueprint for Architecture Review',
      ],
      followupDraft:
        'Subject: Recap — AI Strategy & Requirements Decisions (Microsoft)\n\n' +
        'Hi team,\n\n' +
        'Following our AI Strategy and Requirements Discussion led by Alex Morgan, here are the confirmed baselines:\n\n' +
        'Decisions:\n' +
        '- RAG with Entra ID ACL pre-filtering selected over fine-tuning for freshness and auditability.\n' +
        '- Release gates: >=92% citation accuracy, zero cross-ACL leakage, <=2.5s p95 latency.\n' +
        '- Zero data retention enforced on all inference endpoints; EU data residency mandatory for Germany.\n' +
        '- All outputs must separate verified retrieved facts from AI suggestions.\n\n' +
        'Open Actions:\n' +
        '- Olivia Martin: Publish 200-question golden evaluation rubric.\n' +
        '- Alex Morgan: Sign off on fact-vs-suggestion evaluation rubric.\n' +
        '- Sarah Chen: Nominate 40 field architects for Wave 1 Pilot.\n\n' +
        'Best,\nMEETMIND Delivery Team',
    },
    {
      id: 'msft_mtg_architecture',
      title: 'Project Planning and Architecture Review',
      client: MICROSOFT_CLIENT_NAME,
      date: dArch,
      time: '14:00',
      participants: ['James Wilson', 'Alex Morgan', 'Sarah Chen', 'Michael Brown', 'Daniel Roberts', 'Olivia Martin'],
      status: 'completed',
      agenda:
        'Validate the dual-region RAG architecture blueprint, standardize on Azure AI Search hybrid indexing, confirm Private Link and CMK security controls, assign pilot security review ownership, and approve the 3-wave rollout.',
      notes:
        'Client information: Implements all AI Strategy requirements across East US 2 (Americas) and West Europe (EMEA/GDPR).\n' +
        'Project: Dual-Region Enterprise Knowledge Copilot Rollout — Wave 1 Pilot (40 engineers), Wave 2 Regional (250), Wave 3 Global (1,200).\n' +
        'Preferences: Hard GDPR regional isolation preferred over cross-region failover convenience so West Europe queries never touch East US 2.\n' +
        'Risks: West Europe model inference quota increase request remains pending approval; SharePoint incremental delta sync spiked to 22 minutes on large scanned PDFs versus the 15-minute SLA; formal Pilot Security Review & Threat Model sign-off must close before Go-Live.',
      transcript:
        'James Wilson: This blueprint turns every decision from Alex Morgan’s AI strategy session into a production Azure topology. East US 2 serves North America and West Europe serves EMEA with completely isolated search indexes and storage accounts.\n' +
        'Alex Morgan: Verify that regional failover never routes a West Europe query to East US 2 during an outage. Hard GDPR isolation must win over failover convenience.\n' +
        'James Wilson: Agreed—cross-region inference failover is disabled. We will standardize on Azure AI Search hybrid vector plus BM25 keyword retrieval with Entra ID ACL metadata filters refreshed every 15 minutes.\n' +
        'Michael Brown: From Security, Private Link across all internal tiers looks solid, and I am owning the formal Pilot Security Review and Threat Model sign-off. Before Wave 1 goes live, I also require Customer-Managed Keys (CMK) via Azure Key Vault, 365-day immutable audit logs for SOC 2 Type II, and a prompt-injection red-team test log.\n' +
        'Daniel Roberts: On data ingestion, our 500 synthetic cross-ACL leakage tests passed with zero unauthorized snippets. Average SharePoint delta sync is 13.5 minutes, though scanned PDF folders still spike to 21–22 minutes. I will enable parallel OCR chunking to stay reliably under 15 minutes.\n' +
        'Olivia Martin: Note one EMEA operational dependency—our German works council requires 10 days’ advance notice before onboarding local engineers into Wave 1.\n' +
        'Sarah Chen: Let’s lock the 3-wave rollout: Wave 1 Pilot (40 engineers), Wave 2 Regional (250), Wave 3 Global (1,200)—explicitly gated by Michael Brown’s Pilot Security Review sign-off, James Wilson’s West Europe quota ticket, and Daniel Roberts’s <15-minute sync target.',
      summary:
        'Approved the dual-region RAG architecture (East US 2 and West Europe) with zero cross-region failover, Azure AI Search hybrid vector + BM25 indexing, Private Link networking, Customer-Managed Keys (CMK), and 365-day immutable audit logs for SOC 2 Type II. Verified zero cross-ACL leakage across 500 synthetic queries. Locked the 3-wave rollout (40 -> 250 -> 1,200 engineers) gated on Michael Brown’s Pilot Security Review, West Europe quota approval, and Daniel Roberts’s <15m SharePoint delta sync.',
      topics: [
        'Dual-region topology (East US 2 + West Europe)',
        'Hard GDPR regional isolation without cross-region failover',
        'Azure AI Search hybrid vector + BM25 indexing',
        'Private Link, Customer-Managed Keys (CMK), and 365-day audit logs',
        '500-query synthetic cross-ACL leakage audit (passed)',
        'SharePoint 15-minute incremental sync SLA & OCR chunking',
        '3-wave rollout plan (40 -> 250 -> 1,200 engineers)',
      ],
      decisions: [
        'Approve dual-region deployment (East US 2 for Americas, West Europe for EMEA) with zero cross-region failover',
        'Standardize on Azure AI Search hybrid vector + BM25 index with Entra ID ACL metadata filters',
        'Mandate Private Link networking, Customer-Managed Keys (CMK) via Azure Key Vault, and 365-day immutable audit logs',
        'Adopt the 500-query synthetic cross-ACL leakage test suite as a recurring CI release gate',
        'Execute 3-wave rollout: Wave 1 Pilot (40 engineers), Wave 2 Regional (250), Wave 3 Global (1,200)',
        'Assign Michael Brown as owner of the formal Pilot Security Review & Threat Model sign-off required before launch',
        'Require 10-day German works council notice before activating EMEA Wave 1 pilot accounts',
      ],
      concerns: [
        'West Europe model inference quota increase ticket remains pending approval',
        'SharePoint PDF incremental sync spiked to 22 minutes vs. the 15-minute SLA target',
        'Formal Pilot Security Review & Threat Model sign-off remains open and blocks Wave 1 launch',
        'German works council 10-day lead time could stagger EMEA behind North America',
      ],
      commitments: [
        'Michael Brown to complete and sign off the formal Pilot Security Review & Threat Model',
        'James Wilson to escalate and confirm the West Europe model inference quota increase ticket',
        'Daniel Roberts to enable parallel OCR chunking to keep SharePoint PDF delta sync under 15 minutes',
        'Olivia Martin to prepare the German works council 10-day pilot notification packet',
        'Sarah Chen to circulate the Wave 1 Pilot readiness checklist and track open gates weekly',
      ],
      followupDraft:
        'Subject: Recap — Project Planning & Architecture Review (Microsoft)\n\n' +
        'Hi all,\n\n' +
        'Thank you for approving the dual-region architecture during our review.\n\n' +
        'Key Decisions:\n' +
        '- East US 2 + West Europe deployment with hard GDPR isolation (no cross-region failover).\n' +
        '- Azure AI Search hybrid vector + BM25 index with Entra ID ACL pre-filtering.\n' +
        '- Private Link, CMK via Azure Key Vault, and 365-day immutable audit logs mandated.\n' +
        '- 3-wave rollout approved: 40 (Pilot) -> 250 (Regional) -> 1,200 (Global).\n' +
        '- Michael Brown owns the formal Pilot Security Review & Threat Model sign-off.\n\n' +
        'Action Items:\n' +
        '- Michael Brown: Complete Pilot Security Review & Threat Model sign-off.\n' +
        '- James Wilson: Confirm West Europe inference quota increase.\n' +
        '- Daniel Roberts: Tune SharePoint PDF delta sync reliably under 15 minutes.\n' +
        '- Olivia Martin: Prepare German works council 10-day notice packet.\n' +
        '- Sarah Chen: Circulate Wave 1 readiness checklist.\n\n' +
        'Regards,\nMEETMIND Delivery Team',
    },
    {
      id: 'msft_mtg_project_idea',
      title: 'Project Idea Discussion',
      client: MICROSOFT_CLIENT_NAME,
      date: dIdea,
      time: '15:30',
      participants: ['Ryan Taylor', 'Emily Davis', 'Sarah Chen', 'Alex Morgan', 'James Wilson'],
      status: 'completed',
      agenda:
        'Evaluate Phase 2 workflow ideas building on the approved dual-region RAG layer, protect Wave 1 Pilot scope and delivery date, and finalize Phase 1 budget sign-off.',
      notes:
        'Client information: Field Operations stakeholders are already exploring follow-on productivity wins beyond the core Knowledge Copilot.\n' +
        'Project: Phase 2 Backlog Scoping — Incident Resolution Memory and Proactive Meeting Prep Briefs.\n' +
        'Preferences: Ryan Taylor prioritizes protecting the Wave 1 Pilot timeline and hitting >=92% citation accuracy before expanding scope into Phase 2 features.\n' +
        'Risks: Adding new workflows inside Sprint 1–2 would jeopardize SOC 2 audit readiness and delay Wave 1 Pilot; regional change-management playbooks are needed to drive sustained adoption.',
      transcript:
        'Emily Davis: After reviewing the approved Architecture Review, Field Operations has two high-value expansion ideas that build cleanly on the dual-region retrieval layer. First is Incident Resolution Memory—automatically capturing verified root causes and workarounds from escalation calls. Second is Proactive Meeting Prep Briefs before major customer escalations.\n' +
        'James Wilson: Technically, both extensions fit neatly on top of the East US 2 and West Europe RAG foundation without architecture rework—just dedicated extraction schemas and prompt pipelines.\n' +
        'Alex Morgan: I like both ideas, provided we keep the exact same >=92% citation accuracy bar and fact-vs-suggestion distinction in Phase 2.\n' +
        'Sarah Chen: My primary concern is protecting our Wave 1 Pilot date and Michael Brown’s security review timeline. We should not pull Phase 2 features into the current sprint.\n' +
        'Ryan Taylor: Agreed—we do not slip Phase 1. Today I am formally approving the $180,000 Phase 1 budget envelope for the core Enterprise Knowledge Copilot pilot. We will slot Incident Resolution Memory and Proactive Meeting Prep Briefs into Phase 2 scoping right after Wave 1 meets its accuracy and latency targets.\n' +
        'Emily Davis: Sounds great. I will share 15 anonymized escalation post-mortems so the team can validate Phase 2 extraction schemas once Wave 1 is live.\n' +
        'Sarah Chen: Next up is our Pilot Readiness & Executive Alignment Review in a few days to close the remaining overdue security, sync latency, and West Europe quota gates.',
      summary:
        'Evaluated two Phase 2 workflow proposals from Emily Davis—Incident Resolution Memory and Proactive Meeting Prep Briefs—and confirmed both fit the approved dual-region RAG layer without rework. Deferred both to Phase 2 to protect Wave 1 schedule and SOC 2 compliance. Ryan Taylor formally approved the $180,000 Phase 1 budget envelope.',
      topics: [
        'Incident Resolution Memory concept for recurring escalations',
        'Proactive Meeting Prep Briefs for customer escalation calls',
        'Phase 1 scope protection vs. Phase 2 backlog',
        '$180,000 Phase 1 budget approval',
        'Field enablement and adoption playbooks',
      ],
      decisions: [
        'Formally approve the $180,000 Phase 1 budget envelope for the core Enterprise Knowledge Copilot pilot',
        'Defer Incident Resolution Memory and Proactive Meeting Prep Briefs to Phase 2 to protect Wave 1 delivery date',
        'Gate Phase 2 kickoff on Wave 1 meeting >=92% citation accuracy and <=2.5s p95 latency',
        'Validate Phase 2 concepts using 15 anonymized escalation post-mortems supplied by Emily Davis',
      ],
      concerns: [
        'Scope creep could jeopardize the Wave 1 Pilot launch and SOC 2 Type II audit timeline',
        'Regional change management and citation-verification training require structured playbooks',
      ],
      commitments: [
        'Emily Davis to provide 15 anonymized escalation post-mortems for Phase 2 validation',
        'Sarah Chen to publish the final 40-engineer Wave 1 Pilot cohort roster and training dates',
        'Ryan Taylor to approve the Phase 1 $180K burn-rate tracker and milestone billing schedule',
        'Delivery team to deliver the Executive Alignment packet ahead of the Pilot Readiness Review',
      ],
      followupDraft:
        'Subject: Recap — Project Idea Discussion & Phase 1 Budget Approval (Microsoft)\n\n' +
        'Hi Ryan, Emily, Sarah, Alex, and James,\n\n' +
        'Great session aligning on Phase 1 execution and Phase 2 expansion concepts.\n\n' +
        'Confirmed Decisions:\n' +
        '- $180,000 Phase 1 budget formally approved for the Wave 1 Pilot.\n' +
        '- Incident Resolution Memory and Proactive Meeting Prep Briefs approved as Phase 2 tracks after Wave 1 hits >=92% citation accuracy and <=2.5s latency.\n\n' +
        'Open Commitments:\n' +
        '- Emily Davis: Share 15 anonymized escalation post-mortems for Phase 2 validation.\n' +
        '- Sarah Chen: Finalize the 40-engineer Wave 1 Pilot roster.\n' +
        '- Ryan Taylor: Review Phase 1 $180K burn-rate tracker baseline.\n\n' +
        'Best regards,\nMEETMIND Delivery Team',
    },
    {
      id: 'msft_mtg_upcoming_review',
      title: 'Pilot Readiness & Executive Alignment Review',
      client: MICROSOFT_CLIENT_NAME,
      date: dUpcoming,
      time: '10:30',
      participants: [
        'Ryan Taylor',
        'Alex Morgan',
        'Sarah Chen',
        'James Wilson',
        'Emily Davis',
        'Michael Brown',
        'Daniel Roberts',
        'Olivia Martin',
      ],
      status: 'upcoming',
      agenda:
        '1. Review closure status for overdue Wave 1 Pilot launch gates (Michael Brown’s Pilot Security Review, Daniel Roberts’s PDF sync SLA <15m).\n' +
        '2. Confirm James Wilson’s West Europe model inference quota approval and hard GDPR regional isolation readiness.\n' +
        '3. Check Olivia Martin’s German works council 10-day notice filing and Sarah Chen’s 40-engineer pilot cohort roster.\n' +
        '4. Align on Phase 1 $180K burn-rate baseline and Phase 2 validation milestones.',
      notes:
        'Client information: Executive Go/No-Go alignment checkpoint prior to Microsoft Wave 1 Pilot (40 field engineers across Americas and EMEA).\n' +
        'Project: Wave 1 Pilot Launch Readiness — Final gate sign-off.\n' +
        'Risks: Michael Brown’s Pilot Security Review & Threat Model sign-off is overdue; Daniel Roberts’s SharePoint PDF delta sync optimization is overdue; James Wilson’s West Europe inference quota ticket remains open.',
      transcript: '',
      summary: '',
      topics: [],
      decisions: [],
      concerns: [],
      commitments: [],
      followupDraft: '',
    },
  ];

  const tasks: SeedTaskSpec[] = [
    {
      id: 'msft_tsk_landing_zone',
      meetingId: 'msft_mtg_discovery',
      title: 'Share Azure landing zone topology and Entra ID SSO spec',
      description: `Linked commitment: Discovery infra packet. Completed on ${dDueDone1}. Provided subnet layout, identity group naming conventions, and approved region policies.`,
      owner: 'James Wilson',
      due: dDueDone1,
      priority: 'high',
      status: 'done',
      done: true,
      ai: true,
    },
    {
      id: 'msft_tsk_sharepoint_inv',
      meetingId: 'msft_mtg_discovery',
      title: 'Compile priority SharePoint repository inventory for Field Operations',
      description: `Linked commitment: Discovery data scope. Completed on ${dDueDone1}. Identified top technical guides, runbooks, and legacy sites needing ACL remediation.`,
      owner: 'Sarah Chen',
      due: dDueDone1,
      priority: 'high',
      status: 'done',
      done: true,
      ai: true,
    },
    {
      id: 'msft_tsk_kpi_baseline',
      meetingId: 'msft_mtg_discovery',
      title: 'Document baseline search-time and escalation triage KPI benchmarks',
      description: `Linked commitment: Success metrics baseline. Completed on ${dDueDone2}. Locked 40% search-time reduction and 90m -> <15m triage prep target.`,
      owner: 'Olivia Martin',
      due: dDueDone2,
      priority: 'medium',
      status: 'done',
      done: true,
      ai: false,
    },
    {
      id: 'msft_tsk_eval_rubric',
      meetingId: 'msft_mtg_ai_strategy',
      title: 'Publish 200-question Responsible AI golden evaluation rubric',
      description: `Linked commitment: AI Strategy release gate. Completed on ${dDueDone2}. Included grounding checks, cross-ACL negative tests, and >=92% citation accuracy threshold.`,
      owner: 'Olivia Martin',
      due: dDueDone2,
      priority: 'high',
      status: 'done',
      done: true,
      ai: true,
    },
    {
      id: 'msft_tsk_acl_harness',
      meetingId: 'msft_mtg_architecture',
      title: 'Automate 500-query synthetic cross-ACL leakage test suite in CI',
      description: `Linked commitment: Zero ACL leakage CI gate. Completed on ${dDueDone3}. Passed all 500 synthetic Entra ID queries with zero unauthorized snippets.`,
      owner: 'Daniel Roberts',
      due: dDueDone3,
      priority: 'high',
      status: 'done',
      done: true,
      ai: true,
    },
    {
      id: 'msft_tsk_pilot_checklist',
      meetingId: 'msft_mtg_architecture',
      title: 'Circulate Wave 1 Pilot readiness checklist to stakeholders',
      description: `Linked commitment: Program tracking gate. Completed on ${dDueDone4}. Distributed tracking checklist covering security, quota, sync latency, and evaluation rubric.`,
      owner: 'Sarah Chen',
      due: dDueDone4,
      priority: 'medium',
      status: 'done',
      done: true,
      ai: false,
    },
    {
      id: 'msft_tsk_threat_model',
      meetingId: 'msft_mtg_architecture',
      title: 'Complete pilot security review and formal Threat Model sign-off',
      description: 'Linked commitment: Architecture Review Go-Live gate (Owner: Michael Brown). Validate Private Link isolation, CMK Key Vault controls, prompt-injection mitigations, and zero cross-ACL exposure.',
      owner: 'Michael Brown',
      due: dDueOverdue1,
      priority: 'high',
      status: 'in_progress',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_sync_tuning',
      meetingId: 'msft_mtg_architecture',
      title: 'Tune SharePoint PDF delta sync latency under 15 minutes',
      description: 'Linked commitment: Architecture Review ingestion SLA. Enable parallel OCR chunking to eliminate 21–22 minute peaks on scanned PDF libraries.',
      owner: 'Daniel Roberts',
      due: dDueOverdue2,
      priority: 'high',
      status: 'in_progress',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_eu_quota',
      meetingId: 'msft_mtg_architecture',
      title: 'Confirm West Europe model inference quota increase approval',
      description: 'Linked commitment: Hard GDPR regional isolation gate. Follow up with capacity team so West Europe never needs cross-region failover to East US 2.',
      owner: 'James Wilson',
      due: dDueSoon1,
      priority: 'high',
      status: 'in_progress',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_audit_retention',
      meetingId: 'msft_mtg_architecture',
      title: 'Validate 365-day immutable Azure Blob audit-log retention policy',
      description: 'Linked commitment: SOC 2 Type II evidence readiness. Confirm immutability lock aligns with auditor sampling window.',
      owner: 'Michael Brown',
      due: dDueSoon1,
      priority: 'high',
      status: 'in_progress',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_friday_report',
      meetingId: 'msft_mtg_discovery',
      title: 'Send weekly Friday progress report to Sarah Chen before 4 PM',
      description: 'Linked commitment: Promise to Sarah Chen in Discovery Meeting. Include completed milestones, overdue blockers, and Wave 1 readiness confidence.',
      owner: 'Sarah Chen',
      due: dDueSoon2,
      priority: 'high',
      status: 'open',
      done: false,
      ai: false,
    },
    {
      id: 'msft_tsk_fact_rubric',
      meetingId: 'msft_mtg_ai_strategy',
      title: 'Sign off fact-vs-suggestion evaluation rubric for pilot UX',
      description: 'Linked commitment: AI Strategy trust baseline. Verify UI cleanly separates retrieved source citations from AI-generated recommendations.',
      owner: 'Alex Morgan',
      due: dDueSoon2,
      priority: 'high',
      status: 'in_progress',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_works_council',
      meetingId: 'msft_mtg_architecture',
      title: 'Submit German works council 10-day pilot notification packet',
      description: 'Linked commitment: EMEA regulatory gate. Unblock German field engineer onboarding into Wave 1 once West Europe quota clears.',
      owner: 'Olivia Martin',
      due: dDueSoon3,
      priority: 'high',
      status: 'open',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_pilot_roster',
      meetingId: 'msft_mtg_project_idea',
      title: 'Finalize 40-engineer Wave 1 Pilot cohort roster and training schedule',
      description: 'Linked commitment: Wave 1 enablement milestone. Balance Americas (24) and EMEA (16) architects and lock onboarding calendar invites.',
      owner: 'Sarah Chen',
      due: dDueSoon3,
      priority: 'medium',
      status: 'open',
      done: false,
      ai: true,
    },
    {
      id: 'msft_tsk_exec_brief',
      meetingId: 'msft_mtg_project_idea',
      title: 'Deliver Executive Alignment packet for Pilot Readiness Review',
      description: 'Linked commitment: Pre-read for Ryan Taylor and steering committee summarizing $180K budget, open gates, and Phase 2 transition criteria.',
      owner: 'Olivia Martin',
      due: dDueSoon1,
      priority: 'medium',
      status: 'open',
      done: false,
      ai: false,
    },
    {
      id: 'msft_tsk_emea_playbook',
      meetingId: 'msft_mtg_upcoming_review',
      title: 'Publish localized citation-verification onboarding guide',
      description: 'Linked commitment: Adoption risk mitigation. Include regional degradation guidance if West Europe capacity scales.',
      owner: 'Emily Davis',
      due: dDueSoon4,
      priority: 'medium',
      status: 'open',
      done: false,
      ai: false,
    },
    {
      id: 'msft_tsk_budget_tracking',
      meetingId: 'msft_mtg_project_idea',
      title: 'Approve Phase 1 $180K burn-rate tracker and billing schedule',
      description: 'Linked commitment: Ryan Taylor budget governance milestone. Align monthly burn visibility with procurement finance.',
      owner: 'Ryan Taylor',
      due: dDueLater1,
      priority: 'low',
      status: 'open',
      done: false,
      ai: false,
    },
    {
      id: 'msft_tsk_postmortems',
      meetingId: 'msft_mtg_project_idea',
      title: 'Share 15 anonymized escalation post-mortems for Phase 2 validation',
      description: 'Linked commitment: Phase 2 Incident Resolution Memory scoping once Wave 1 meets >=92% citation accuracy and <=2.5s latency.',
      owner: 'Emily Davis',
      due: dDueLater2,
      priority: 'low',
      status: 'open',
      done: false,
      ai: true,
    },
  ];

  const conversations: SeedConversationSpec[] = [
    {
      id: 'msft_v2_conv_arch',
      title: 'Architecture decisions & security ownership',
      messages: [
        {
          id: 'msft_v2_msg_c1_u1',
          role: 'user',
          content: 'What decisions were made in the architecture review?',
          memories: [],
          memoryError: '',
          usedMemory: false,
        },
        {
          id: 'msft_v2_msg_c1_a1',
          role: 'assistant',
          content:
            'Based on **Project Planning and Architecture Review** (' + dArch + ') [W1]:\n\n' +
            '- **Dual-region deployment**: Approved **East US 2** (Americas) and **West Europe** (EMEA) with **hard GDPR isolation** and zero cross-region failover [W1].\n' +
            '- **Hybrid retrieval**: Standardized on **Azure AI Search hybrid vector + BM25 index** with **Entra ID ACL metadata filters** [W1].\n' +
            '- **Security baseline**: Mandated **Private Link**, **Customer-Managed Keys (CMK)** in Azure Key Vault, **365-day immutable audit logs**, and a recurring **500-query cross-ACL CI test suite** (zero leakage verified) [W1].\n' +
            '- **Pilot security owner**: Assigned **Michael Brown** (Security Lead) as owner of the formal **Pilot Security Review & Threat Model sign-off** [W1].\n' +
            '- **Rollout plan**: Approved 3 waves — **40 (Pilot) -> 250 (Regional) -> 1,200 (Global)** engineers, plus a **10-day German works council notice** for EMEA [W1].',
          memories: [
            '[Project Planning and Architecture Review] Approved East US 2 + West Europe dual-region topology with zero cross-region failover, Azure AI Search hybrid index, Private Link + CMK, and 365-day immutable audit logs.',
            '[Project Planning and Architecture Review] Assigned Michael Brown to own formal Pilot Security Review & Threat Model sign-off before Wave 1 launch.',
            '[Project Planning and Architecture Review] Approved 3-wave rollout (40 -> 250 -> 1,200) and 10-day German works council notice.',
          ],
          memoryError: '',
          usedMemory: true,
        },
        {
          id: 'msft_v2_msg_c1_u2',
          role: 'user',
          content: 'Who owns the pilot security review?',
          memories: [],
          memoryError: '',
          usedMemory: false,
        },
        {
          id: 'msft_v2_msg_c1_a2',
          role: 'assistant',
            content:
              '**Michael Brown** (Security Lead, Enterprise Security & Compliance) owns the formal **Pilot Security Review & Threat Model sign-off** [W1].\n\n' +
              '- **Current status**: **In progress · High priority · Overdue** (due `' + dDueOverdue1 + '`) [W2].\n' +
              '- **Scope**: Validate Private Link isolation, CMK Key Vault access controls, prompt-injection mitigations, and zero cross-ACL exposure ahead of Wave 1 Pilot Go-Live [W2].',
          memories: [
            '[Project Planning and Architecture Review] Michael Brown owns the formal Pilot Security Review & Threat Model sign-off required prior to Wave 1 Pilot launch.',
            '[Task · Overdue] Complete pilot security review and formal Threat Model sign-off — Michael Brown (high priority, in progress).',
          ],
          memoryError: '',
          usedMemory: true,
        },
      ],
    },
    {
      id: 'msft_v2_conv_strategy',
      title: 'Alex Morgan AI strategy & Sarah Chen promises',
      messages: [
        {
          id: 'msft_v2_msg_c2_u1',
          role: 'user',
          content: 'What did Alex Morgan say about AI strategy?',
          memories: [],
          memoryError: '',
          usedMemory: false,
        },
        {
          id: 'msft_v2_msg_c2_a1',
          role: 'assistant',
          content:
            'In **AI Strategy and Requirements Discussion** (' + dStrategy + '), **Alex Morgan** (Director of AI Strategy) outlined four core positions [W1]:\n\n' +
            '1. **RAG over fine-tuning**: Recommended Retrieval-Augmented Generation because product guides update weekly and fine-tuning cannot enforce real-time document ACLs or auditability [W1].\n' +
            '2. **Pre-retrieval ACL filtering**: Filter strictly on Entra ID group claims before any snippet reaches the prompt [W1].\n' +
            '3. **Quantitative pilot bar**: **>=92% citation accuracy** on a 200-question golden evaluation rubric, **zero cross-ACL leakage**, and **<=2.5s p95 latency** [W1].\n' +
            '4. **Fact vs. suggestion clarity & GDPR**: Outputs must visually separate retrieved facts from AI suggestions, and regional failover must never route West Europe traffic to East US 2 [W2].',
          memories: [
            '[AI Strategy and Requirements Discussion] Alex Morgan recommended RAG over fine-tuning with Entra ID ACL pre-filtering, >=92% citation accuracy, zero ACL leakage, and <=2.5s p95 latency.',
            '[Project Planning and Architecture Review] Alex Morgan insisted hard GDPR isolation wins over cross-region failover convenience.',
          ],
          memoryError: '',
          usedMemory: true,
        },
      ],
    },
    {
      id: 'msft_v2_conv_risks',
      title: 'Overdue tasks & unresolved launch risks',
      messages: [
        {
          id: 'msft_v2_msg_c3_u1',
          role: 'user',
          content: 'Which tasks are overdue?',
          memories: [],
          memoryError: '',
          usedMemory: false,
        },
        {
          id: 'msft_v2_msg_c3_a1',
          role: 'assistant',
          content:
            'There are **2 overdue tasks** blocking Wave 1 Pilot readiness right now:\n\n' +
            '1. **Michael Brown** — *Complete pilot security review and formal Threat Model sign-off* (**High · In progress · Due `' + dDueOverdue1 + '`**) [W1]\n' +
            '2. **Daniel Roberts** — *Tune SharePoint PDF delta sync latency under 15 minutes* (**High · In progress · Due `' + dDueOverdue2 + '`**) [W2]',
          memories: [
            '[Task · Overdue] Complete pilot security review and formal Threat Model sign-off — Michael Brown (high priority, in progress).',
            '[Task · Overdue] Tune SharePoint PDF delta sync latency under 15 minutes — Daniel Roberts (high priority, in progress).',
          ],
          memoryError: '',
          usedMemory: true,
        },
      ],
    },
  ];

  const briefs: SeedBriefSpec[] = [
    {
      id: 'msft_brief_upcoming',
      meetingId: 'msft_mtg_upcoming_review',
      meetingTitle: 'Pilot Readiness & Executive Alignment Review',
      content:
        '## Meeting Overview\n' +
        'Executive Go/No-Go alignment review for **Microsoft — Enterprise Knowledge Copilot (Wave 1 Pilot: 40 field engineers)** scheduled on **' +
        dUpcoming +
        ' at 10:30** with all 8 core stakeholders.\n\n' +
        '## Client Background\n' +
        '- **Microsoft Enterprise Field Engineering** supports **1,200 field solution architects** across North America and EMEA [W1].\n' +
        '- Knowledge across SharePoint, Teams wikis, and PDF runbooks is fragmented; Phase 1 targets a **40% reduction in search time** and cutting escalation triage prep from **90 minutes to under 15 minutes** [W1].\n' +
        '- Mandatory platform baseline: **Azure landing zone**, **Entra ID SSO**, **SOC 2 Type II audit window** (~10 weeks from Discovery), and **hard EU GDPR residency** for German teams [W1] [W2].\n\n' +
        '## Previous Discussion Summary\n' +
        '- **Initial Project Discovery Meeting** (' + dDiscovery + '): Scoped Phase 1 to Field Operations, locked Entra ID SSO and inline citations, and promised **Sarah Chen** weekly Friday reports before 4 PM [W1].\n' +
        '- **AI Strategy and Requirements Discussion** (' + dStrategy + '): **Alex Morgan** selected **RAG over fine-tuning** with ACL pre-filtering, **>=92% citation accuracy**, **<=2.5s p95 latency**, zero data retention, and EU residency [W2].\n' +
        '- **Project Planning and Architecture Review** (' + dArch + '): Approved **East US 2 + West Europe** dual-region topology (no failover), Azure AI Search hybrid index, Private Link + CMK, 365-day immutable logs, 500-query ACL audit (passed), and assigned **Michael Brown** to own Pilot Security Review [W3].\n' +
        '- **Project Idea Discussion** (' + dIdea + '): **Ryan Taylor** approved the **$180,000 Phase 1 budget**; deferred **Emily Davis’s** Incident Resolution Memory and Meeting Prep Briefs to Phase 2 [W4].\n\n' +
        '## Important Decisions\n' +
        '- Focus Phase 1 exclusively on Field Operations with a 3-wave rollout (**40 -> 250 -> 1,200 engineers**) [W1] [W3].\n' +
        '- Adopt **RAG with Entra ID ACL pre-filtering** rather than model fine-tuning [W2].\n' +
        '- Enforce **hard GDPR regional isolation** (zero cross-region failover from West Europe to East US 2) [W3].\n' +
        '- Mandate **Private Link, CMK via Azure Key Vault, 365-day immutable audit logs**, and a **10-day German works council notice** [W3].\n' +
        '- Formally approve **$180,000 Phase 1 budget** and defer Phase 2 expansion workflows until Wave 1 hits >=92% accuracy and <=2.5s latency [W4].\n\n' +
        '## Outstanding Commitments\n' +
        '- **Michael Brown** — *Complete pilot security review and formal Threat Model sign-off* (**High · In progress · Overdue**) [W5].\n' +
        '- **Daniel Roberts** — *Tune SharePoint PDF delta sync latency under 15 minutes* (**High · In progress · Overdue**) [W5].\n' +
        '- **James Wilson** — *Confirm West Europe model inference quota increase approval* (**High · In progress**) [W5].\n' +
        '- **Michael Brown** — *Validate 365-day immutable Azure Blob audit-log retention policy* (**High · In progress**) [W5].\n' +
        '- **Alex Morgan** — *Sign off fact-vs-suggestion evaluation rubric for pilot UX* (**High · In progress**) [W5].\n' +
        '- **Sarah Chen** — *Receive weekly Friday progress report before 4 PM* & *finalize 40-engineer Pilot roster* [W5].\n' +
        '- **Olivia Martin** — *Submit German works council 10-day pilot notification packet* (**High · Open**) & *deliver Executive Alignment packet* [W5].\n' +
        '- **Emily Davis** — *Publish localized onboarding guide* & *share 15 anonymized escalation post-mortems for Phase 2* [W5].\n' +
        '- **Ryan Taylor** — *Approve Phase 1 $180K burn-rate tracker and billing schedule* (**Low · Open**) [W5].\n\n' +
        '## Participant Context\n' +
        '- **Ryan Taylor** (Project Sponsor): Approved $180K budget; enforces Phase 1 schedule discipline.\n' +
        '- **Alex Morgan** (Director of AI Strategy): Owns RAG architecture principles, >=92% citation accuracy bar, and fact-vs-suggestion trust policy.\n' +
        '- **Sarah Chen** (Program Manager): Tracks weekly readiness gates, Friday progress reports, and 40-engineer pilot cohort.\n' +
        '- **James Wilson** (Enterprise Architect): Owns East US 2 + West Europe topology and West Europe inference quota escalation.\n' +
        '- **Michael Brown** (Security Lead): Owns overdue Pilot Security Review & Threat Model sign-off and SOC 2 immutable logs.\n' +
        '- **Daniel Roberts** (Data Engineering Lead): Owns SharePoint Graph delta sync (<15m SLA) and 500-query CI ACL test harness.\n' +
        '- **Olivia Martin** (Business Analyst): Coordinates KPI benchmarks, 200-question golden rubric, and German works council notice.\n' +
        '- **Emily Davis** (Product Lead): Drives pilot adoption guides and Phase 2 Incident Resolution Memory scoping.\n\n' +
        '## Key Discussion Points\n' +
        '- Closure timeline for the two overdue launch gates (Pilot Security Review & PDF delta sync <15m).\n' +
        '- West Europe inference quota approval status and decision on unified vs. phased regional launch.\n' +
        '- Golden 200-question evaluation progress against >=92% citation accuracy and <=2.5s p95 latency.\n' +
        '- Confirming German works council filing date and 40-engineer cohort onboarding schedule.\n\n' +
        '## Suggested Talking Points\n' +
        '- *(suggestion)* Open by acknowledging the strong completed milestones: 500/500 synthetic cross-ACL tests passing with zero leakage and formal $180K budget approval.\n' +
        '- *(suggestion)* Walk straight into the two overdue items with **Michael Brown** and **Daniel Roberts**, asking for concrete closure dates within 48 hours.\n' +
        '- *(suggestion)* Frame West Europe capacity transparently: ask **Ryan Taylor** and **James Wilson** whether Americas (24 engineers) should launch first if EMEA quota or the 10-day German notice slips.\n' +
        '- *(suggestion)* Close with a quick confirmation of the Phase 2 entry gate so **Emily Davis’s** escalation post-mortem analysis stays cleanly sequenced after Wave 1 KPIs.\n\n' +
        '## Questions to Ask\n' +
        '- *(suggestion)* What single remaining item blocks **Michael Brown’s** formal Pilot Security Review & Threat Model sign-off this week?\n' +
        '- *(suggestion)* After enabling parallel OCR chunking, what is **Daniel Roberts’s** p95 PDF delta sync time against the 15-minute SLA?\n' +
        '- *(suggestion)* If West Europe quota approval slips another week, should we launch the 24 Americas pilot engineers first or hold a unified launch?\n' +
        '- *(suggestion)* Has **Olivia Martin** received confirmation of the exact German works council filing date?\n\n' +
        '## Risks and Unresolved Issues\n' +
        '- Overdue **Pilot Security Review & Threat Model sign-off** directly blocks Wave 1 Pilot launch [W3] [W5].\n' +
        '- Overdue **SharePoint PDF delta sync tuning** (21–22 min spikes vs. 15 min SLA) could show stale policies to engineers [W3] [W5].\n' +
        '- Pending **West Europe inference quota increase** puts EMEA participation at risk because cross-region failover is disabled [W3].\n' +
        '- **German works council 10-day lead time** may stagger EMEA behind North America [W3].\n' +
        '- **SOC 2 Type II audit window** and regional **change-management adoption** require sustained governance [W1] [W4].\n\n' +
        '## Recommended Next Steps\n' +
        '- *(suggestion)* Lock firm completion dates with **Michael Brown** (Security Review) and **Daniel Roberts** (OCR sync SLA) within 48 hours, with backup reviewers assigned if needed.\n' +
        '- *(suggestion)* Document conditional Go-Live criteria separating Americas (24 engineers) from EMEA (16 engineers) if quota or works council timing drifts.\n' +
        '- *(suggestion)* Send the promised Friday progress summary to **Sarah Chen** reflecting the final Go/No-Go decisions and schedule a Day-14 post-launch KPI review.',
      memories: [
        '[Initial Project Discovery Meeting] Scoped Phase 1 to Field Operations (1,200 architects) inside Azure landing zone with Entra ID SSO; promised Sarah Chen weekly Friday progress reports.',
        '[AI Strategy and Requirements Discussion] Alex Morgan chose RAG over fine-tuning, >=92% citation accuracy, <=2.5s p95 latency, zero data retention, and EU residency.',
        '[Project Planning and Architecture Review] Approved East US 2 + West Europe dual-region topology (no failover), Azure AI Search hybrid index, Private Link + CMK, 365-day immutable logs, and Michael Brown as Pilot Security Review owner.',
        '[Project Idea Discussion] Ryan Taylor approved $180,000 Phase 1 budget; deferred Incident Resolution Memory and Meeting Prep Briefs to Phase 2.',
        '[Open Commitments] 12 pending tasks including 2 overdue gates: Michael Brown (Pilot Security Review) and Daniel Roberts (SharePoint PDF sync <15m).',
      ],
      memoryError: '',
      model: 'workspace-records',
    },
  ];

  const recalls: SeedRecallSpec[] = [
    { id: 'msft_v2_rec_1', query: 'What decisions were made in the architecture review?', count: 7 },
    { id: 'msft_v2_rec_2', query: 'What did Alex Morgan say about AI strategy?', count: 5 },
    { id: 'msft_v2_rec_3', query: 'Who owns the pilot security review?', count: 3 },
    { id: 'msft_v2_rec_4', query: 'Which tasks are overdue?', count: 2 },
    { id: 'msft_v2_rec_5', query: 'What did we promise Sarah Chen?', count: 4 },
    { id: 'msft_v2_rec_6', query: 'What are the unresolved risks?', count: 6 },
  ];

  return { workspace, meetings, tasks, conversations, briefs, recalls };
}
