import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createGroqClient, ServiceError } from '../server/services/groq.ts';

describe('Groq Client Reliability & Validation', () => {
  it('throws 503 GROQ_NOT_CONFIGURED when apiKey is missing', async () => {
    const client = createGroqClient({ apiKey: '' });
    await assert.rejects(
      () => client.chat([{ role: 'user', content: 'hi' }]),
      (err: unknown) => err instanceof ServiceError && err.statusCode === 503 && err.code === 'GROQ_NOT_CONFIGURED'
    );
  });

  it('validates structured extraction JSON and sanitizes invalid dates', async () => {
    const client = createGroqClient({
      apiKey: 'gsk_test_only',
      model: 'openai/gpt-oss-120b',
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    summary: 'Agreed to deliver v2.',
                    topics: ['Timeline'],
                    decisions: ['Ship Jan 15'],
                    concerns: ['Past delays'],
                    commitments: ['Weekly Friday update'],
                    actionItems: [
                      { title: 'Send status report', owner: 'Me', due: '2026-12-25' },
                      { title: 'Confirm scope', owner: 'Alex', due: 'next week' },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200 }
        ),
    });

    const { extraction, model } = await client.extractMeeting('Sample transcript');
    assert.equal(model, 'openai/gpt-oss-120b');
    assert.equal(extraction.decisions[0], 'Ship Jan 15');
    assert.equal(extraction.actionItems[0].due, '2026-12-25');
    assert.equal(extraction.actionItems[1].due, ''); // malformed date normalized
  });

  it('fails clearly on invalid JSON from upstream', async () => {
    const client = createGroqClient({
      apiKey: 'gsk_test_only',
      fetchImpl: async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'not valid json {' } }] }), { status: 200 }),
    });
    await assert.rejects(
      () => client.extractMeeting('Transcript'),
      (err: unknown) => err instanceof ServiceError && err.code === 'GROQ_INVALID_JSON'
    );
  });

  it('fails clearly on empty choices array', async () => {
    const client = createGroqClient({
      apiKey: 'gsk_test_only',
      fetchImpl: async () => new Response(JSON.stringify({ choices: [] }), { status: 200 }),
    });
    await assert.rejects(
      () => client.chat([{ role: 'user', content: 'hi' }]),
      (err: unknown) => err instanceof ServiceError && err.code === 'GROQ_EMPTY_RESPONSE'
    );
  });

  it('handles upstream 429 rate limits truthfully', async () => {
    const client = createGroqClient({
      apiKey: 'gsk_test_only',
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Rate limit exceeded' } }), { status: 429 }),
    });
    await assert.rejects(
      () => client.chat([{ role: 'user', content: 'hi' }]),
      (err: unknown) => err instanceof ServiceError && err.statusCode === 429
    );
  });
});
