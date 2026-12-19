import { z } from 'zod';
import { getEnvConfig, verificationState } from '../config.ts';
import type { ExtractionResult } from '../../src/shared/types.ts';

export class ServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'UPSTREAM_ERROR') {
    super(message);
    this.name = 'ServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export const extractionSchema = z.object({
  summary: z.string().default(''),
  topics: z.array(z.string()).default([]),
  decisions: z.array(z.string()).default([]),
  concerns: z.array(z.string()).default([]),
  commitments: z.array(z.string()).default([]),
  actionItems: z
    .array(
      z.object({
        title: z.string().min(1),
        owner: z.string().optional().default(''),
        due: z
          .string()
          .optional()
          .default('')
          .transform((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '')),
      })
    )
    .default([]),
});

export interface GroqClientOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function createGroqClient(options: GroqClientOptions = {}) {
  const fetchFn = options.fetchImpl || fetch;
  const timeoutMs = options.timeoutMs ?? 30_000;

  async function chat(messages: ChatMessageInput[], jsonMode = false): Promise<{ content: string; model: string }> {
    const env = getEnvConfig();
    const apiKey = options.apiKey ?? env.groqApiKey;
    const model = options.model ?? env.groqModel;

    if (!apiKey) {
      throw new ServiceError(
        'GROQ_API_KEY is not configured in server secrets. Add it in Google AI Studio Secrets to enable AI processing.',
        503,
        'GROQ_NOT_CONFIGURED'
      );
    }

    const checkedAt = new Date().toISOString();
    verificationState.groqLastCheckedAt = checkedAt;

    let response: Response;
    try {
      response = await fetchFn('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const msg = err instanceof Error && err.name === 'TimeoutError'
        ? `Groq request timed out after ${Math.round(timeoutMs / 1000)}s.`
        : `Could not reach Groq API: ${err instanceof Error ? err.message : 'network error'}`;
      verificationState.groqLastError = msg;
      throw new ServiceError(msg, 504, 'GROQ_UNREACHABLE');
    }

    const data = (await response.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      const msg = `Groq error ${response.status}: ${data.error?.message || 'request failed'}`;
      verificationState.groqLastError = msg;
      throw new ServiceError(msg, response.status === 429 ? 429 : 502, 'GROQ_UPSTREAM_ERROR');
    }

    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      const msg = 'Groq returned an empty response payload.';
      verificationState.groqLastError = msg;
      throw new ServiceError(msg, 502, 'GROQ_EMPTY_RESPONSE');
    }

    verificationState.groqLastVerifiedAt = new Date().toISOString();
    verificationState.groqLastError = undefined;

    return { content, model };
  }

  async function extractMeeting(transcript: string): Promise<{ extraction: ExtractionResult; model: string }> {
    const { content, model } = await chat(
      [
        {
          role: 'system',
          content:
            'You extract structured meeting intelligence from transcripts. Reply ONLY with valid JSON matching: ' +
            '{"summary":string,"topics":string[],"decisions":string[],"concerns":string[],"commitments":string[],"actionItems":[{"title":string,"owner":string,"due":string}]}. ' +
            'Format due dates as YYYY-MM-DD when explicitly stated, otherwise "". Use ONLY facts present in the transcript. Never invent details.',
        },
        { role: 'user', content: transcript },
      ],
      true
    );

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new ServiceError('Groq returned invalid JSON during extraction. Please retry.', 502, 'GROQ_INVALID_JSON');
    }

    const validated = extractionSchema.safeParse(parsed);
    if (!validated.success) {
      throw new ServiceError(
        'Groq extraction response did not match the required schema. Please retry.',
        502,
        'GROQ_SCHEMA_MISMATCH'
      );
    }

    return { extraction: validated.data, model };
  }

  async function ping(): Promise<{ ok: boolean; model: string; checkedAt: string }> {
    const { model } = await chat([{ role: 'user', content: 'Respond with OK.' }], false);
    return { ok: true, model, checkedAt: new Date().toISOString() };
  }

  return { chat, extractMeeting, ping };
}

export type GroqClient = ReturnType<typeof createGroqClient>;
