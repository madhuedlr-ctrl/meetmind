import express, { type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { ID_PATTERN } from '../src/shared/types.ts';
import { buildIntegrationsStatus, getFirebaseConfig } from './config.ts';
import { createAuthMiddleware, createFirebaseTokenVerifier, type TokenVerifier } from './auth.ts';
import { createGroqClient, ServiceError, type GroqClient } from './services/groq.ts';
import { createHindsightClient, type HindsightClient } from './services/hindsight.ts';

const workspaceSchema = z.enum(['live', 'sample']).default('live');

const extractBodySchema = z.object({
  transcript: z.string().trim().min(1, 'Add a transcript first.').max(120_000),
});

const retainMeetingSchema = z.object({
  workspace: workspaceSchema,
  title: z.string().trim().min(1).max(200),
  client: z.string().trim().max(160).optional().default(''),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  summary: z.string().max(8000).optional().default(''),
  notes: z.string().max(20000).optional().default(''),
  decisions: z.array(z.string().max(1000)).max(60).optional().default([]),
  concerns: z.array(z.string().max(1000)).max(60).optional().default([]),
  commitments: z.array(z.string().max(1000)).max(60).optional().default([]),
});

const recallSchema = z.object({
  workspace: workspaceSchema,
  query: z.string().trim().min(1, 'Enter a question.').max(500),
});

const retainManualSchema = z.object({
  workspace: workspaceSchema,
  content: z.string().trim().min(1, 'Memory text is required.').max(20_000),
  context: z.string().trim().max(200).optional().default('manual'),
  documentId: z.string().trim().max(160).optional(),
});

const workspaceContextSchema = z.array(z.string().max(2500)).max(30).optional().default([]);

const assistantSchema = z.object({
  workspace: workspaceSchema,
  message: z.string().trim().min(1, 'Enter a message.').max(4000),
  useMemory: z.boolean().optional().default(true),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(10_000),
      })
    )
    .max(20)
    .optional()
    .default([]),
  workspaceContext: workspaceContextSchema,
});

const compareSchema = z.object({
  workspace: workspaceSchema,
  question: z.string().trim().min(1, 'Enter a question.').max(2000),
  workspaceContext: workspaceContextSchema,
});

const briefSchema = z.object({
  workspace: workspaceSchema,
  useMemory: z.boolean().optional().default(true),
  meeting: z.object({
    id: z.string().regex(ID_PATTERN),
    title: z.string().min(1).max(200),
    client: z.string().max(160).optional().default(''),
    date: z.string().max(20),
    time: z.string().max(20).optional().default(''),
    participants: z.array(z.string().max(120)).max(50).optional().default([]),
    agenda: z.string().max(5000).optional().default(''),
    notes: z.string().max(20_000).optional().default(''),
  }),
  openTasks: z
    .array(
      z.object({
        title: z.string().max(300),
        due: z.string().max(20).optional().default(''),
        owner: z.string().max(120).optional().default(''),
        priority: z.string().max(20).optional().default('medium'),
      })
    )
    .max(100)
    .optional()
    .default([]),
  workspaceContext: workspaceContextSchema,
});

const followupSchema = z.object({
  title: z.string().min(1).max(200),
  client: z.string().max(160).optional().default(''),
  date: z.string().max(20).optional().default(''),
  summary: z.string().max(8000).optional().default(''),
  decisions: z.array(z.string().max(1000)).max(60).optional().default([]),
  commitments: z.array(z.string().max(1000)).max(60).optional().default([]),
  tasks: z.array(z.string().max(300)).max(60).optional().default([]),
});

export interface AppDependencies {
  tokenVerifier?: TokenVerifier;
  groq?: GroqClient;
  hindsight?: HindsightClient;
}

export function createApiApp(deps: AppDependencies = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const groq = deps.groq || createGroqClient();
  const hindsight = deps.hindsight || createHindsightClient();
  const firebaseCfg = getFirebaseConfig();
  const verifier =
    deps.tokenVerifier ||
    (firebaseCfg.projectId ? createFirebaseTokenVerifier(firebaseCfg.projectId) : async () => {
      throw new Error('Firebase projectId is not configured on the server.');
    });

  const requireAuth = createAuthMiddleware(verifier);

  // Public minimal liveness check (no secrets or tenant details)
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'meetmind-api' });
  });

  // Every route below requires a cryptographically verified Firebase ID token.
  app.use('/api', requireAuth);

  const handleError = (res: Response, err: unknown) => {
    if (err instanceof ServiceError) {
      res.status(err.statusCode).json({ code: err.code, error: err.message });
      return;
    }
    if (err instanceof z.ZodError) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        error: err.issues.map((i) => i.message).join('; ') || 'Invalid request payload.',
      });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(502).json({ code: 'INTERNAL_ERROR', error: msg });
  };

  const asyncRoute = (fn: (req: Request, res: Response) => Promise<void>) => {
    return (req: Request, res: Response) => {
      Promise.resolve(fn(req, res)).catch((err) => handleError(res, err));
    };
  };

  app.get('/api/integrations/status', (_req, res) => {
    res.json(buildIntegrationsStatus());
  });

  app.post(
    '/api/integrations/verify/groq',
    asyncRoute(async (_req, res) => {
      const result = await groq.ping();
      res.json({ verified: true, ...result });
    })
  );

  app.post(
    '/api/integrations/verify/hindsight',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const result = await hindsight.ping(uid, 'live');
      res.json({ verified: true, ...result });
    })
  );

  // --- Meeting AI Extraction & Memory Lifecycle ---
  app.post(
    '/api/meetings/:id/extract',
    asyncRoute(async (req, res) => {
      if (!ID_PATTERN.test(req.params.id)) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Invalid meeting ID.' });
        return;
      }
      const body = extractBodySchema.parse(req.body);
      const { extraction, model } = await groq.extractMeeting(body.transcript);
      res.json({ ...extraction, model });
    })
  );

  app.post(
    '/api/meetings/:id/retain',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      if (!ID_PATTERN.test(req.params.id)) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Invalid meeting ID.' });
        return;
      }
      const body = retainMeetingSchema.parse(req.body);
      const documentId = `meeting-${req.params.id}`;
      const content = [
        `Meeting "${body.title}" with ${body.client || 'N/A'} on ${body.date}.`,
        body.summary ? `Summary: ${body.summary}` : '',
        body.notes ? `Notes: ${body.notes}` : '',
        body.decisions.length ? `Decisions: ${body.decisions.join('; ')}.` : '',
        body.concerns.length ? `Concerns: ${body.concerns.join('; ')}.` : '',
        body.commitments.length ? `Commitments: ${body.commitments.join('; ')}.` : '',
      ]
        .filter(Boolean)
        .join(' ');

      await hindsight.retain({
        uid,
        workspace: body.workspace,
        content,
        context: `meeting:${req.params.id}; client:${body.client || 'general'}`,
        documentId,
        tags: ['kind:meeting', body.client ? `client:${body.client.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 48)}` : ''].filter(Boolean),
      });

      res.json({ retained: true, documentId });
    })
  );

  app.delete(
    '/api/meetings/:id/memory',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      if (!ID_PATTERN.test(req.params.id)) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Invalid meeting ID.' });
        return;
      }
      const workspace = workspaceSchema.parse(req.query.workspace);
      const documentId = `meeting-${req.params.id}`;
      await hindsight.deleteDocument(uid, workspace, documentId);
      res.json({ deleted: true, documentId });
    })
  );

  // --- Organizational Memory ---
  app.post(
    '/api/memory/recall',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const body = recallSchema.parse(req.body);
      const items = await hindsight.recall({ uid, workspace: body.workspace, query: body.query });
      res.json({ results: items.map((m) => m.text), items });
    })
  );

  app.post(
    '/api/memory/retain',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const body = retainManualSchema.parse(req.body);
      await hindsight.retain({
        uid,
        workspace: body.workspace,
        content: body.content,
        context: body.context,
        documentId: body.documentId,
        tags: ['kind:manual'],
      });
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/memory/list',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const workspace = workspaceSchema.parse(req.query.workspace);
      const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200) : undefined;
      const type =
        req.query.type === 'world' || req.query.type === 'experience' || req.query.type === 'observation'
          ? req.query.type
          : undefined;
      const limit = Number(req.query.limit) || 50;
      const data = await hindsight.listMemories({ uid, workspace, q, type, limit });
      res.json(data);
    })
  );

  app.get(
    '/api/memory/documents',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const workspace = workspaceSchema.parse(req.query.workspace);
      const data = await hindsight.listDocuments(uid, workspace);
      res.json(data);
    })
  );

  app.delete(
    '/api/memory/documents/:documentId',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const workspace = workspaceSchema.parse(req.query.workspace);
      await hindsight.deleteDocument(uid, workspace, req.params.documentId);
      res.json({ deleted: true });
    })
  );

  app.delete(
    '/api/memory/workspace',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const workspace = workspaceSchema.parse(req.query.workspace);
      await hindsight.clearWorkspaceMemories(uid, workspace);
      res.json({ cleared: true, workspace });
    })
  );

  // --- Assistant & Memory On/Off Compare ---
  async function runAssistantAnswer(
    uid: string,
    workspace: 'live' | 'sample',
    question: string,
    useMemory: boolean,
    history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
    workspaceContext: string[] = []
  ) {
    let memories: string[] = [];
    let memoryError: string | null = null;
    const workspaceSources = useMemory ? workspaceContext.slice(0, 20) : [];

    if (useMemory) {
      try {
        const recalled = await hindsight.recall({ uid, workspace, query: question });
        memories = recalled.map((m) => m.text);
      } catch (err) {
        memoryError = err instanceof Error ? err.message : 'Memory recall failed.';
      }
    }

    const systemPrompt = useMemory
      ? `You are MEETMIND, an enterprise meeting-intelligence assistant. Use ONLY the verified sources below for historical facts.\n` +
        `Cite Hindsight Cloud memories as [M1], [M2], etc., and cite persistent Workspace Records as [W1], [W2], etc. Never fabricate facts not present below.\n\n` +
        `HINDSIGHT CLOUD MEMORIES:\n${
          memories.length ? memories.map((m, i) => `[M${i + 1}] ${m}`).join('\n') : '(none retrieved)'
        }\n\n` +
        `PERSISTENT WORKSPACE RECORDS:\n${
          workspaceSources.length ? workspaceSources.map((w, i) => `[W${i + 1}] ${w}`).join('\n') : '(none provided)'
        }`
      : 'You are MEETMIND. Organizational memory is turned OFF for this response. Do not guess or fabricate past meetings, commitments, or decisions; state plainly that you lack historical meeting context.';

    const { content, model } = await groq.chat([
      { role: 'system', content: systemPrompt },
      ...history.slice(-8),
      { role: 'user', content: question },
    ]);

    return { answer: content, memories, workspaceSources, memoryError, usedMemory: useMemory, model };
  }

  app.post(
    '/api/assistant',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const body = assistantSchema.parse(req.body);
      const result = await runAssistantAnswer(
        uid,
        body.workspace,
        body.message,
        body.useMemory,
        body.history,
        body.workspaceContext
      );
      res.json(result);
    })
  );

  app.post(
    '/api/assistant/compare',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const body = compareSchema.parse(req.body);
      const [off, on] = await Promise.all([
        runAssistantAnswer(uid, body.workspace, body.question, false, [], []),
        runAssistantAnswer(uid, body.workspace, body.question, true, [], body.workspaceContext),
      ]);
      res.json({ off, on });
    })
  );

  // --- Brief & Follow-up ---
  app.post(
    '/api/brief',
    asyncRoute(async (req, res) => {
      const uid = req.auth!.uid;
      const body = briefSchema.parse(req.body);

      let memories: string[] = [];
      let memoryError = '';
      const workspaceSources = body.useMemory ? body.workspaceContext.slice(0, 24) : [];

      if (body.useMemory) {
        try {
          const query = `${body.meeting.client} ${body.meeting.title} decisions commitments concerns deadlines`.trim();
          const recalled = await hindsight.recall({ uid, workspace: body.workspace, query });
          memories = recalled.map((m) => m.text);
        } catch (err) {
          memoryError = err instanceof Error ? err.message : 'Memory recall failed.';
        }
      }

      const taskLines = body.openTasks.length
        ? body.openTasks.map((t) => `- [${t.priority}] ${t.title} (owner: ${t.owner || 'Unassigned'}, due: ${t.due || 'No date'})`).join('\n')
        : '(none)';

      const { content, model } = await groq.chat([
        {
          role: 'system',
          content:
            'Write a crisp, executive meeting preparation brief in Markdown with these exact H2 headings: ' +
            '## Meeting Overview, ## Client Background, ## Previous Discussion Summary, ## Important Decisions, ' +
            '## Outstanding Commitments, ## Participant Context, ## Key Discussion Points, ' +
            '## Questions to Ask, ## Risks and Unresolved Issues, ## Suggested Next Steps. ' +
            'Historical facts must come ONLY from HINDSIGHT CLOUD MEMORIES (cite as [M1], [M2]...), PERSISTENT WORKSPACE RECORDS (cite as [W1], [W2]...), MEETING NOTES, or OPEN TASKS. ' +
            'Label AI-generated recommendations clearly with "*(suggestion)*". Write "Unknown — no record retrieved" where evidence is missing.',
        },
        {
          role: 'user',
          content:
            `MEETING: ${body.meeting.title} on ${body.meeting.date}${body.meeting.time ? ' at ' + body.meeting.time : ''}\n` +
            `CLIENT: ${body.meeting.client || 'N/A'}\n` +
            `PARTICIPANTS: ${body.meeting.participants.join(', ') || 'None listed'}\n` +
            `AGENDA: ${body.meeting.agenda || 'None listed'}\n` +
            `MEETING NOTES: ${body.meeting.notes || '(none)'}\n\n` +
            `HINDSIGHT CLOUD MEMORIES:\n${memories.length ? memories.map((m, i) => `[M${i + 1}] ${m}`).join('\n') : '(none retrieved)'}\n\n` +
            `PERSISTENT WORKSPACE RECORDS:\n${workspaceSources.length ? workspaceSources.map((w, i) => `[W${i + 1}] ${w}`).join('\n') : '(none provided)'}\n\n` +
            `OPEN TASKS:\n${taskLines}`,
        },
      ]);

      res.json({ brief: content, memories, workspaceSources, memoryError, model });
    })
  );

  app.post(
    '/api/followup',
    asyncRoute(async (req, res) => {
      const body = followupSchema.parse(req.body);
      const { content, model } = await groq.chat([
        {
          role: 'system',
          content:
            'Write a concise, professional follow-up email with a clear Subject line, brief recap, confirmed decisions, and next steps/action items. Use ONLY the facts provided. Do not invent names, dates, or commitments.',
        },
        { role: 'user', content: JSON.stringify(body) },
      ]);
      res.json({ draft: content, model });
    })
  );

  return app;
}
