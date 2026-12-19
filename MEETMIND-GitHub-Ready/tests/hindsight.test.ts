import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHindsightClient, deriveBankId, sanitizeDocumentId } from '../server/services/hindsight.ts';
import { ServiceError } from '../server/services/groq.ts';

interface StoredItem {
  id: string;
  document_id?: string;
  text: string;
  tags: string[];
}

function createFakeHindsightFetch() {
  const banks = new Map<string, StoredItem[]>();
  const requests: Array<{ url: string; method: string; auth: string | null; body?: unknown }> = [];

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';
    const headers = init?.headers as Record<string, string> | undefined;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, auth: headers?.Authorization || null, body });

    const match = url.match(/\/v1\/default\/banks\/([^/?]+)(\/[^?]*)?/);
    if (!match) return new Response(JSON.stringify({ error: 'bad url' }), { status: 400 });
    const bankId = decodeURIComponent(match[1]);
    const sub = match[2] || '';
    const store = banks.get(bankId) || [];
    banks.set(bankId, store);

    if (method === 'POST' && sub === '/memories') {
      const items = (body?.items || []) as Array<{ content: string; document_id?: string; tags?: string[] }>;
      for (const item of items) {
        if (item.document_id) {
          const filtered = store.filter((s) => s.document_id !== item.document_id);
          store.length = 0;
          store.push(...filtered);
        }
        store.push({
          id: `mem-${store.length + 1}`,
          document_id: item.document_id,
          text: item.content,
          tags: item.tags || [],
        });
      }
      return new Response(JSON.stringify({ success: true, items_count: items.length }), { status: 200 });
    }

    if (method === 'POST' && sub === '/memories/recall') {
      const query = String(body?.query || '').toLowerCase();
      const reqTags = (body?.tags || []) as string[];
      const matchMode = body?.tags_match;
      const results = store.filter((s) => {
        const textMatch = !query || query.split(/\s+/).some((w) => w.length > 2 && s.text.toLowerCase().includes(w));
        const tagMatch =
          matchMode === 'all_strict'
            ? reqTags.every((t) => s.tags.includes(t))
            : true;
        return textMatch && tagMatch;
      });
      return new Response(JSON.stringify({ results }), { status: 200 });
    }

    if (method === 'GET' && sub === '/memories/list') {
      return new Response(JSON.stringify({ items: store }), { status: 200 });
    }

    if (method === 'GET' && sub === '/documents') {
      const docs = Array.from(new Set(store.map((s) => s.document_id).filter(Boolean))).map((id) => ({ id }));
      return new Response(JSON.stringify({ items: docs }), { status: 200 });
    }

    if (method === 'DELETE' && sub.startsWith('/documents/')) {
      const docId = decodeURIComponent(sub.slice('/documents/'.length));
      const before = store.length;
      const kept = store.filter((s) => s.document_id !== docId);
      store.length = 0;
      store.push(...kept);
      return new Response(JSON.stringify({ deleted: before - kept.length }), { status: 200 });
    }

    if (method === 'DELETE' && sub === '/memories') {
      store.length = 0;
      return new Response(JSON.stringify({ cleared: true }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 });
  };

  return { fetchImpl, requests, banks };
}

describe('Hindsight Multi-Tenant Memory Isolation', () => {
  it('derives API-compatible, isolated bank IDs per user and workspace', () => {
    const aLive = deriveBankId('user-alice', 'live', 'meetmind/prod');
    const bLive = deriveBankId('user-bob', 'live', 'meetmind/prod');
    const aSample = deriveBankId('user-alice', 'sample', 'meetmind/prod');

    assert.notEqual(aLive, bLive);
    assert.notEqual(aLive, aSample);
    for (const id of [aLive, bLive, aSample]) {
      assert.ok(Buffer.byteLength(id, 'utf8') <= 192);
      assert.match(id, /^[a-zA-Z0-9_-]+$/);
      assert.equal(id.includes('/'), false);
      assert.equal(id.includes('user-alice'), false, 'raw UID must not leak into bank ID');
    }
    assert.equal(sanitizeDocumentId('meeting/123 unsafe'), 'meeting-123-unsafe');
  });

  it('isolates retain, recall, list, and delete across User A, User B, and sample workspace', async () => {
    const fake = createFakeHindsightFetch();
    const client = createHindsightClient({
      apiKey: 'hsk_test_only',
      baseUrl: 'https://api.hindsight.ai',
      bankPrefix: 'meetmind',
      fetchImpl: fake.fetchImpl,
    });

    // User A retains a confidential live memory
    await client.retain({
      uid: 'alice',
      workspace: 'live',
      documentId: 'meeting-a1',
      content: 'Alice agreed to deliver the confidential Phoenix contract on March 1.',
    });
    // User A also retains a sample memory
    await client.retain({
      uid: 'alice',
      workspace: 'sample',
      documentId: 'meeting-s1',
      content: 'Alex Morgan sample delivery deadline is January 15.',
    });
    // User B retains their own live memory
    await client.retain({
      uid: 'bob',
      workspace: 'live',
      documentId: 'meeting-b1',
      content: 'Bob scheduled the Orion renewal review for April 10.',
    });

    // Recall isolation
    const bobAsksPhoenix = await client.recall({ uid: 'bob', workspace: 'live', query: 'Phoenix contract' });
    assert.equal(bobAsksPhoenix.length, 0);

    const aliceLiveAsksSample = await client.recall({ uid: 'alice', workspace: 'live', query: 'Alex Morgan deadline' });
    assert.equal(aliceLiveAsksSample.length, 0);

    const aliceLive = await client.recall({ uid: 'alice', workspace: 'live', query: 'Phoenix contract' });
    assert.equal(aliceLive.length, 1);
    assert.ok(aliceLive[0].text.includes('Phoenix'));

    // List isolation
    const bobList = await client.listMemories({ uid: 'bob', workspace: 'live' });
    assert.equal(bobList.items.length, 1);
    assert.ok(bobList.items[0].text.includes('Orion'));

    // Delete document isolation (User A deleting meeting-a1 does NOT touch User B or sample)
    await client.deleteDocument('alice', 'live', 'meeting-a1');
    const aliceAfterDelete = await client.listMemories({ uid: 'alice', workspace: 'live' });
    assert.equal(aliceAfterDelete.items.length, 0);
    const aliceSampleAfter = await client.listMemories({ uid: 'alice', workspace: 'sample' });
    assert.equal(aliceSampleAfter.items.length, 1);
    const bobAfter = await client.listMemories({ uid: 'bob', workspace: 'live' });
    assert.equal(bobAfter.items.length, 1);

    // Clear sample workspace leaves live untouched
    await client.clearWorkspaceMemories('alice', 'sample');
    assert.equal((await client.listMemories({ uid: 'alice', workspace: 'sample' })).items.length, 0);
    assert.equal((await client.listMemories({ uid: 'bob', workspace: 'live' })).items.length, 1);

    // Verify exact official endpoint & auth header contract
    const retainCall = fake.requests.find((r) => r.method === 'POST' && r.url.endsWith('/memories'));
    assert.ok(retainCall);
    assert.equal(retainCall.auth, 'Bearer hsk_test_only');
    assert.equal((retainCall.body as { async: boolean }).async, false);
  });

  it('throws truthful 503 error when HINDSIGHT_API_KEY is missing', async () => {
    const client = createHindsightClient({ apiKey: '' });
    await assert.rejects(
      () => client.recall({ uid: 'alice', workspace: 'live', query: 'test' }),
      (err: unknown) => err instanceof ServiceError && err.statusCode === 503 && err.code === 'HINDSIGHT_NOT_CONFIGURED'
    );
  });

  it('surfaces upstream HTTP failures accurately', async () => {
    const client = createHindsightClient({
      apiKey: 'hsk_bad',
      fetchImpl: async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }),
    });
    await assert.rejects(
      () => client.listMemories({ uid: 'alice', workspace: 'live' }),
      (err: unknown) => err instanceof ServiceError && err.statusCode === 502 && err.message.includes('401')
    );
  });

  it('classifies HTTP 404 as HINDSIGHT_BANK_NOT_FOUND with diagnostic prefix message', async () => {
    const client = createHindsightClient({
      apiKey: 'hsk_valid',
      bankPrefix: 'meetmind-prod',
      fetchImpl: async () => new Response(JSON.stringify({ detail: 'Bank not found' }), { status: 404 }),
    });
    await assert.rejects(
      () => client.listMemories({ uid: 'alice', workspace: 'live' }),
      (err: unknown) =>
        err instanceof ServiceError &&
        err.statusCode === 404 &&
        err.code === 'HINDSIGHT_BANK_NOT_FOUND' &&
        err.message.includes('meetmind-prod')
    );
  });

  it('verifies read-only connectivity via GET /v1/default/banks when derived user bank returns 404', async () => {
    const calledUrls: string[] = [];
    const client = createHindsightClient({
      apiKey: 'hsk_valid',
      baseUrl: 'https://api.hindsight.ai',
      bankPrefix: 'meetmind-main',
      fetchImpl: async (input) => {
        const url = String(input);
        calledUrls.push(url);
        if (url.endsWith('/v1/default/banks')) {
          return new Response(JSON.stringify({ banks: [{ bank_id: 'meetmind-main' }] }), { status: 200 });
        }
        return new Response(JSON.stringify({ detail: 'Bank not found' }), { status: 404 });
      },
    });

    const result = await client.ping('alice', 'live');
    assert.equal(result.ok, true);
    assert.equal(result.bankExists, false);
    assert.equal(result.configuredBankFound, true);
    assert.equal(result.bankPrefix, 'meetmind-main');
    assert.ok(result.message.includes('does not exist yet (404)'));
    assert.ok(calledUrls.some((u) => u.endsWith('/v1/default/banks')));
  });
});
