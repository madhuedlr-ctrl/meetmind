import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { api } from '../lib/api';
import { listMeetings, markMeetingRetained } from '../lib/firestore';
import type { IntegrationsStatus, ServiceStatus } from '../shared/types';
import { Button, ErrorBanner, SkeletonRows, useToast } from '../components/ui';

function statusMeta(s: ServiceStatus['status']) {
  if (s === 'verified') return { label: 'Verified live', color: 'text-[#22C55E]' };
  if (s === 'configured_unverified') return { label: 'Configured — unverified', color: 'text-[#F59E0B]' };
  if (s === 'error') return { label: 'Verification failed', color: 'text-[#EF4444]' };
  return { label: 'Not configured', color: 'text-[#93ABA9]' };
}

export function IntegrationsPage() {
  const { user, workspace } = useAuth();
  const { notify } = useToast();
  const [status, setStatus] = useState<IntegrationsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setStatus(await api.getIntegrationsStatus());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load integration status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const runVerify = async (service: 'groq' | 'hindsight') => {
    setVerifying(service);
    setError('');
    try {
      if (service === 'groq') {
        const res = await api.verifyGroq();
        notify('success', `Groq verified live (${res.model}).`);
      } else {
        const res = await api.verifyHindsight();
        if (res.bankExists === false) {
          notify('info', res.message || `Hindsight reachable; bank "${res.bankId}" is not initialized yet.`);
        } else {
          notify('success', res.message || `Hindsight Cloud verified live (bank: ${res.bankId}).`);
        }
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Verification failed for ${service}.`);
      await load().catch(() => {});
    } finally {
      setVerifying('');
    }
  };

  const runSyncWorkspace = async () => {
    if (!user) return;
    setSyncing(true);
    setError('');
    let synced = 0;
    try {
      const ms = await listMeetings(user.uid, workspace);
      const completed = ms.filter((m) => m.status === 'completed' && (m.summary || m.notes));
      if (completed.length === 0) {
        notify('info', 'No completed meetings available to sync to Hindsight Cloud.');
        return;
      }
      for (const m of completed) {
        const res = await api.retainMeeting(m.id, {
          workspace,
          title: m.title,
          client: m.client,
          date: m.date,
          summary: m.summary,
          notes: m.notes,
          decisions: m.decisions,
          concerns: m.concerns,
          commitments: m.commitments,
        });
        await markMeetingRetained(user.uid, m.id, true, res.documentId);
        synced++;
      }
      notify('success', `Synced ${synced} meeting${synced === 1 ? '' : 's'} to Hindsight Cloud and initialized bank.`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Hindsight Cloud sync stopped after ${synced} meeting${synced === 1 ? '' : 's'}: ${err.message}`
          : 'Failed to sync workspace to Hindsight Cloud.'
      );
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <div className="surface-panel rounded-xl p-6">
        <SkeletonRows count={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ErrorBanner message={error} onRetry={load} />

      {status && (
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Groq */}
          <div className="surface-panel rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-[#EEF4F3]">Groq (sole LLM provider)</h3>
                <p className={`text-xs font-medium mt-1 ${statusMeta(status.groq.status).color}`}>
                  {statusMeta(status.groq.status).label}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={!status.groq.configured || verifying === 'groq'}
                onClick={() => runVerify('groq')}
              >
                {verifying === 'groq' ? 'Testing…' : 'Test live connection'}
              </Button>
            </div>
            <p className="text-sm text-[#93ABA9] leading-relaxed">{status.groq.detail}</p>
            <div className="pt-3 border-t border-[rgba(154,204,200,0.1)] text-xs font-mono text-[#688280] space-y-1">
              <p>Model: {status.groq.model}</p>
              <p>Server secrets: GROQ_API_KEY, GROQ_MODEL (optional)</p>
              {status.groq.lastVerifiedAt && <p>Last verified: {new Date(status.groq.lastVerifiedAt).toLocaleString()}</p>}
            </div>
          </div>

          {/* Hindsight */}
          <div className="surface-panel rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#EEF4F3]">Hindsight Cloud (memory)</h3>
                <p className={`text-xs font-medium mt-1 ${statusMeta(status.hindsight.status).color}`}>
                  {statusMeta(status.hindsight.status).label}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!status.hindsight.configured || verifying === 'hindsight'}
                  onClick={() => runVerify('hindsight')}
                >
                  {verifying === 'hindsight' ? 'Testing…' : 'Test live connection'}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!status.hindsight.configured || syncing}
                  onClick={runSyncWorkspace}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? 'Syncing…' : 'Sync workspace'}
                </Button>
              </div>
            </div>
            <p className="text-sm text-[#93ABA9] leading-relaxed">{status.hindsight.detail}</p>
            <div className="pt-3 border-t border-[rgba(154,204,200,0.1)] text-xs font-mono text-[#688280] space-y-1.5">
              <p>Base URL: {status.hindsight.baseUrl}</p>
              <p>Configured prefix (HINDSIGHT_BANK_ID): {status.hindsight.bankPrefix}</p>
              {status.hindsight.derivedBankId && (
                <p className="break-all">Derived user bank ID: {status.hindsight.derivedBankId}</p>
              )}
              {typeof status.hindsight.bankExists === 'boolean' && (
                <p className={status.hindsight.bankExists ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                  Bank status:{' '}
                  {status.hindsight.bankExists
                    ? 'Initialized'
                    : 'Not initialized yet (returns 404 on read until first retain write)'}
                </p>
              )}
              {typeof status.hindsight.configuredBankFound === 'boolean' && (
                <p>
                  Base bank &ldquo;{status.hindsight.bankPrefix}&rdquo; present on account:{' '}
                  {status.hindsight.configuredBankFound ? 'Yes' : 'No'}
                </p>
              )}
              <p>Isolation: Per-user SHA-256 bank ({status.hindsight.bankPrefix}-u-* / -s-*)</p>
              <p>Server secrets: HINDSIGHT_API_KEY, HINDSIGHT_BASE_URL, HINDSIGHT_BANK_ID</p>
              {status.hindsight.lastVerifiedAt && (
                <p>Last verified: {new Date(status.hindsight.lastVerifiedAt).toLocaleString()}</p>
              )}
            </div>
          </div>

          {/* Auth */}
          <div className="surface-panel rounded-xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-[#EEF4F3]">{status.auth.provider}</h3>
            <p className="text-xs font-medium text-[#22C55E]">Active</p>
            <p className="text-sm text-[#93ABA9] leading-relaxed">{status.auth.verificationMethod}.</p>
            <p className="text-xs font-mono text-[#688280]">Project: {status.auth.projectId}</p>
          </div>

          {/* Unavailable OAuth connectors */}
          <div className="surface-panel rounded-xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-[#EEF4F3]">Calendar, Email & Slack</h3>
            <p className="text-xs font-medium text-[#688280]">Not implemented</p>
            <p className="text-sm text-[#93ABA9] leading-relaxed">
              OAuth sync and outbound email sending are not yet implemented. Follow-up drafting works locally so you can copy drafts to your email client.
            </p>
          </div>
        </div>
      )}

      <div className="surface-panel rounded-xl p-6 space-y-2 text-xs text-[#93ABA9] leading-relaxed">
        <h3 className="text-sm font-semibold text-[#EEF4F3]">Google AI Studio Secrets setup</h3>
        <p>1. Open <span className="text-[#EEF4F3]">Secrets</span> in your Google AI Studio workspace settings.</p>
        <p>2. Add <span className="font-mono text-[#EEF4F3]">GROQ_API_KEY</span> (and optionally <span className="font-mono text-[#EEF4F3]">GROQ_MODEL</span>) for live extraction, briefs, and Memory on/off comparisons.</p>
        <p>3. Add <span className="font-mono text-[#EEF4F3]">HINDSIGHT_API_KEY</span>, <span className="font-mono text-[#EEF4F3]">HINDSIGHT_BASE_URL</span>, and <span className="font-mono text-[#EEF4F3]">HINDSIGHT_BANK_ID</span> for cloud-synced semantic recall. Click <span className="text-[#EEF4F3]">Sync workspace</span> after adding secrets to initialize your isolated user bank.</p>
        <p className="text-[#688280] pt-1">Keys stay strictly server-side. A service only displays &ldquo;Verified live&rdquo; after an actual HTTP 2xx API call succeeds in this server session.</p>
      </div>
    </div>
  );
}
