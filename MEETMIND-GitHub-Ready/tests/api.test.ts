import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from '../server/app.ts';
import { createGroqClient, ServiceError } from '../server/services/groq.ts';
import { createHindsightClient } from '../server/services/hindsight.ts';

async function withServer(app: ReturnType<typeof createApiApp>, fn: (baseUrl: string) => Promise<void>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
}

describe('Express API Security & Authorization Integration', () => {
  it('enforces authentication on protected routes and keeps /api/health minimal', async () => {
    const app = createApiApp({
      tokenVerifier: async (t) => {
        if (t === 'tok-alice') return { uid: 'alice-uid', email: 'a@example.com', emailVerified: true };
        throw new Error('invalid');
      },
      groq: createGroqClient({ apiKey: '' }),
      hindsight: createHindsightClient({ apiKey: '' }),
    });

    await withServer(app, async (base) => {
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { ok: true, service: 'meetmind-api' });

      const unauth = await fetch(`${base}/api/integrations/status`);
      assert.equal(unauth.status, 401);

      const authStatus = await fetch(`${base}/api/integrations/status`, {
        headers: { Authorization: 'Bearer tok-alice' },
      });
      assert.equal(authStatus.status, 200);
      const statusBody = (await authStatus.json()) as {
        groq: { configured: boolean; status: string };
        hindsight: { configured: boolean; status: string };
      };
      assert.equal(statusBody.groq.configured, false);
      assert.equal(statusBody.groq.status, 'not_configured');
      assert.equal(statusBody.hindsight.configured, false);
      assert.equal(statusBody.hindsight.status, 'not_configured');
    });
  });

  it('uses verified token UID instead of spoofed request payload when retaining memory', async () => {
    let retainedUid = '';
    let recalledUid = '';

    const mockHindsight = {
      ...createHindsightClient({ apiKey: 'mock' }),
      retain: async (params: { uid: string }) => {
        retainedUid = params.uid;
        return { ok: true };
      },
      recall: async (params: { uid: string }) => {
        recalledUid = params.uid;
        return [{ text: 'Verified memory for caller' }];
      },
    };

    const app = createApiApp({
      tokenVerifier: async (t) => {
        if (t === 'tok-alice') return { uid: 'alice-verified', emailVerified: true };
        throw new Error('invalid');
      },
      groq: createGroqClient({ apiKey: '' }),
      hindsight: mockHindsight,
    });

    await withServer(app, async (base) => {
      const res = await fetch(`${base}/api/meetings/mtg-1/retain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
        body: JSON.stringify({
          uid: 'bob-victim',
          ownerId: 'bob-victim',
          bankId: 'bob-bank',
          workspace: 'live',
          title: 'Q1 Review',
          date: '2026-12-19',
          summary: 'Summary text',
        }),
      });
      assert.equal(res.status, 200);
      assert.equal(retainedUid, 'alice-verified');

      const rec = await fetch(`${base}/api/memory/recall`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-alice' },
        body: JSON.stringify({ uid: 'bob-victim', workspace: 'live', query: 'Q1' }),
      });
      assert.equal(rec.status, 200);
      assert.equal(recalledUid, 'alice-verified');
    });
  });

  it('validates input payloads and handles memory failure gracefully in compare & brief', async () => {
    let recallCalls = 0;
    const mockGroq = {
      ...createGroqClient({ apiKey: 'mock' }),
      chat: async () => ({ content: 'Answer from Groq', model: 'mock-model' }),
    };
    const mockHindsight = {
      ...createHindsightClient({ apiKey: 'mock' }),
      recall: async () => {
        recallCalls++;
        throw new ServiceError('Hindsight temporarily down', 502, 'HINDSIGHT_UPSTREAM_ERROR');
      },
    };

    const app = createApiApp({
      tokenVerifier: async () => ({ uid: 'alice', emailVerified: true }),
      groq: mockGroq,
      hindsight: mockHindsight,
    });

    await withServer(app, async (base) => {
      // Invalid meeting ID rejected
      const badId = await fetch(`${base}/api/meetings/bad!id/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ transcript: 'hello' }),
      });
      assert.equal(badId.status, 400);

      // Compare returns both columns and reports memoryError truthfully
      const cmp = await fetch(`${base}/api/assistant/compare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({ workspace: 'live', question: 'What did we decide?' }),
      });
      assert.equal(cmp.status, 200);
      const body = (await cmp.json()) as {
        off: { usedMemory: boolean; memories: string[] };
        on: { usedMemory: boolean; memoryError: string | null };
      };
      assert.equal(body.off.usedMemory, false);
      assert.equal(body.off.memories.length, 0);
      assert.equal(body.on.usedMemory, true);
      assert.ok(body.on.memoryError?.includes('temporarily down'));
      assert.equal(recallCalls, 1);

      // Brief with useMemory: false does not call Hindsight
      const brief = await fetch(`${base}/api/brief`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({
          workspace: 'live',
          useMemory: false,
          meeting: { id: 'm1', title: 'Sync', date: '2026-12-20' },
        }),
      });
      assert.equal(brief.status, 200);
      assert.equal(recallCalls, 1);
    });
  });

  it('keeps workspaceContext strictly separated from Hindsight Cloud memories in assistant and brief responses', async () => {
    const seenPrompts: string[] = [];
    const mockGroq = {
      ...createGroqClient({ apiKey: 'mock' }),
      chat: async (messages: Array<{ role: string; content: string }>) => {
        seenPrompts.push(messages.map((m) => m.content).join('\n'));
        return { content: 'Grounded answer', model: 'mock-model' };
      },
    };
    const mockHindsight = {
      ...createHindsightClient({ apiKey: 'mock' }),
      recall: async () => [{ text: 'Cloud memory fact from Hindsight' }],
    };

    const app = createApiApp({
      tokenVerifier: async () => ({ uid: 'alice', emailVerified: true }),
      groq: mockGroq,
      hindsight: mockHindsight,
    });

    await withServer(app, async (base) => {
      const assistantRes = await fetch(`${base}/api/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({
          workspace: 'live',
          message: 'What are the open risks?',
          useMemory: true,
          history: [],
          workspaceContext: ['[Decision] Dual-region Azure EU/US deployment approved.'],
        }),
      });
      assert.equal(assistantRes.status, 200);
      const assistantBody = (await assistantRes.json()) as {
        memories: string[];
        workspaceSources: string[];
        memoryError: string | null;
      };
      assert.deepEqual(assistantBody.memories, ['Cloud memory fact from Hindsight']);
      assert.deepEqual(assistantBody.workspaceSources, ['[Decision] Dual-region Azure EU/US deployment approved.']);
      assert.equal(assistantBody.memoryError, null);
      assert.ok(seenPrompts[0].includes('HINDSIGHT CLOUD MEMORIES'));
      assert.ok(seenPrompts[0].includes('PERSISTENT WORKSPACE RECORDS'));

      const briefRes = await fetch(`${base}/api/brief`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
        body: JSON.stringify({
          workspace: 'live',
          useMemory: true,
          meeting: { id: 'msft_mtg_upcoming', title: 'Pilot Readiness Review', date: '2026-12-22' },
          workspaceContext: ['[Commitment] Threat model due from Kevin Sato.'],
        }),
      });
      assert.equal(briefRes.status, 200);
      const briefBody = (await briefRes.json()) as {
        memories: string[];
        workspaceSources: string[];
      };
      assert.deepEqual(briefBody.memories, ['Cloud memory fact from Hindsight']);
      assert.deepEqual(briefBody.workspaceSources, ['[Commitment] Threat model due from Kevin Sato.']);
    });
  });
});
