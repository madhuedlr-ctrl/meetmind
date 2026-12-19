import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth-context';
import { api } from '../lib/api';
import {
  clearSampleWorkspace,
  getMicrosoftWorkspaceStatus,
  markMicrosoftReset,
  resetMicrosoftWorkspace,
  syncMicrosoftWorkspace,
  type MicrosoftWorkspaceStatus,
} from '../lib/firestore';
import { MICROSOFT_WORKSPACE_LABEL } from '../lib/workspace-data';
import { Button, ConfirmDialog, ErrorBanner, Field, useToast } from '../components/ui';

export function SettingsPage() {
  const {
    user,
    profile,
    workspace,
    sampleSeeded,
    setDisplayName,
    setMemoryOn,
    setWorkspace,
    setSampleSeededState,
    logout,
  } = useAuth();
  const { notify } = useToast();
  const [name, setName] = useState(profile?.displayName || user?.displayName || '');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirmClearSample, setConfirmClearSample] = useState(false);
  const [confirmResetMicrosoft, setConfirmResetMicrosoft] = useState(false);
  const [msStatus, setMsStatus] = useState<MicrosoftWorkspaceStatus | null>(null);

  const loadStatus = async () => {
    if (!user) return;
    try {
      setMsStatus(await getMicrosoftWorkspaceStatus(user.uid, workspace));
    } catch {
      setMsStatus(null);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [user?.uid, workspace]);

  const handleSaveName = async () => {
    if (!name.trim()) return;
    setBusy('name');
    setError('');
    try {
      await setDisplayName(name.trim());
      notify('success', 'Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setBusy('');
    }
  };

  const handleSyncMicrosoft = async (mode: 'load' | 'refresh') => {
    if (!user) return;
    setBusy(mode);
    setError('');
    try {
      const res = await syncMicrosoftWorkspace(user.uid, mode, workspace);
      if (mode === 'load') {
        notify('success', `Loaded ${MICROSOFT_WORKSPACE_LABEL}: ${res.created} added, ${res.skipped} already present.`);
      } else {
        notify('success', `Refreshed ${MICROSOFT_WORKSPACE_LABEL}: ${res.created} added, ${res.updated} updated.`);
      }
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync Microsoft workspace data.');
    } finally {
      setBusy('');
    }
  };

  const handleResetMicrosoft = async () => {
    if (!user) return;
    setBusy('resetMs');
    setError('');
    try {
      const res = await resetMicrosoftWorkspace(user.uid, workspace);
      markMicrosoftReset(user.uid, true);
      notify('success', `Removed ${res.deleted} seeded ${MICROSOFT_WORKSPACE_LABEL} records. User-created records were preserved.`);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset Microsoft workspace data.');
    } finally {
      setBusy('');
      setConfirmResetMicrosoft(false);
    }
  };

  const handleClearSample = async () => {
    if (!user) return;
    setBusy('clear');
    setError('');
    try {
      try {
        await api.clearWorkspaceMemory('sample');
      } catch {
        // Proceed with Firestore cleanup even if Hindsight isn't configured
      }
      await clearSampleWorkspace(user.uid);
      setSampleSeededState(false);
      await setWorkspace('live');
      notify('success', 'Isolated secondary workspace cleared.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear secondary workspace.');
    } finally {
      setBusy('');
      setConfirmClearSample(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <ErrorBanner message={error} />

      <div className="surface-panel rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#EEF4F3]">Account profile</h3>
        <Field label="Display name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Email" value={profile?.email || user?.email || ''} disabled />
        <div className="flex items-center gap-3">
          <Button onClick={handleSaveName} disabled={busy === 'name' || !name.trim()}>
            {busy === 'name' ? 'Saving…' : 'Save profile'}
          </Button>
          <Button variant="danger" onClick={logout}>
            Sign out
          </Button>
        </div>
      </div>

      <div className="surface-panel rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-[#EEF4F3]">Default memory grounding</h3>
          <p className="text-xs text-[#93ABA9] mt-1">
            Applies to meeting preparation briefs and AI Assistant questions.
          </p>
        </div>
        <Button
          variant={profile?.memoryOn ? 'primary' : 'secondary'}
          size="sm"
          onClick={async () => {
            await setMemoryOn(!(profile?.memoryOn ?? true));
            notify('info', `Memory grounding ${!(profile?.memoryOn ?? true) ? 'enabled' : 'disabled'}.`);
          }}
        >
          Memory {(profile?.memoryOn ?? true) ? 'on' : 'off'}
        </Button>
      </div>

      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#EEF4F3]">Workspace data management</h3>
          <p className="text-xs text-[#93ABA9] mt-1 leading-relaxed">
            Manage records for <span className="text-[#EEF4F3] font-medium">{MICROSOFT_WORKSPACE_LABEL}</span>. Loading adds only missing records, refreshing updates seeded records without creating duplicates, and resetting deletes only seeded Microsoft records while keeping anything you created intact.
          </p>
        </div>

        {msStatus && (
          <div className="grid grid-cols-3 gap-px bg-[rgba(154,204,200,0.12)] border border-[rgba(154,204,200,0.12)] rounded-lg overflow-hidden">
            {[
              { label: 'Meetings', value: msStatus.seededMeetings },
              { label: 'Tasks', value: msStatus.seededTasks },
              { label: 'Conversations', value: msStatus.seededConversations },
            ].map((item) => (
              <div key={item.label} className="bg-[#081919] px-4 py-3">
                <p className="text-[11px] text-[#93ABA9]">{item.label}</p>
                <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-[#EEF4F3]">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          {!msStatus?.hasData ? (
            <Button onClick={() => handleSyncMicrosoft('load')} disabled={busy === 'load'}>
              {busy === 'load' ? 'Loading…' : 'Load workspace data'}
            </Button>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={() => handleSyncMicrosoft('refresh')} disabled={busy === 'refresh'}>
                {busy === 'refresh' ? 'Refreshing…' : 'Refresh workspace data'}
              </Button>
              <Button variant="danger" size="sm" onClick={() => setConfirmResetMicrosoft(true)} disabled={Boolean(busy)}>
                Reset seeded records
              </Button>
            </>
          )}
        </div>
      </div>

      {sampleSeeded && (
        <div className="surface-panel rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#EEF4F3]">Secondary workspace partition</h3>
            <p className="text-xs text-[#93ABA9] mt-1 leading-relaxed">
              You have data in an isolated secondary partition. Switch back to your primary workspace or remove it at any time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant={workspace === 'live' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setWorkspace('live')}
            >
              Use primary workspace
            </Button>
            <Button
              variant={workspace === 'sample' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setWorkspace('sample')}
            >
              Use secondary partition
            </Button>
            <Button variant="danger" size="sm" onClick={() => setConfirmClearSample(true)}>
              Remove secondary data
            </Button>
          </div>
        </div>
      )}

      <div className="surface-panel rounded-xl p-6 space-y-3">
        <h3 className="text-base font-semibold text-[#EEF4F3]">Privacy & security</h3>
        <div className="space-y-2 text-xs text-[#93ABA9] leading-relaxed">
          <p>• <span className="text-[#EEF4F3] font-medium">Per-user Firestore isolation:</span> Every meeting, task, brief, conversation, and recall log is scoped to your verified Firebase user ID and enforced by server-side security rules.</p>
          <p>• <span className="text-[#EEF4F3] font-medium">Server-side credentials:</span> Groq (<span className="font-mono">GROQ_API_KEY</span>, <span className="font-mono">GROQ_MODEL</span>) and Hindsight Cloud (<span className="font-mono">HINDSIGHT_API_KEY</span>, <span className="font-mono">HINDSIGHT_BASE_URL</span>, <span className="font-mono">HINDSIGHT_BANK_ID</span>) stay strictly on the server and are never sent to browser code.</p>
          <p>• <span className="text-[#EEF4F3] font-medium">Isolated memory banks:</span> Hindsight Cloud banks are derived from your verified user ID using a SHA-256 hash so client memory never leaks across accounts.</p>
          <p>• <span className="text-[#EEF4F3] font-medium">Email verification enforced:</span> All workspace writes and protected API endpoints require a verified email token.</p>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetMicrosoft}
        title={`Reset ${MICROSOFT_WORKSPACE_LABEL}?`}
        description="Deletes only seeded Microsoft meetings, tasks, briefs, conversations, and recall entries. Meetings, tasks, and conversations you created yourself remain untouched."
        confirmLabel="Reset seeded records"
        destructive
        busy={busy === 'resetMs'}
        onConfirm={handleResetMicrosoft}
        onCancel={() => setConfirmResetMicrosoft(false)}
      />

      <ConfirmDialog
        open={confirmClearSample}
        title="Remove secondary partition data?"
        description="Deletes all records in the isolated secondary partition and its Hindsight memories. Your primary workspace is untouched."
        confirmLabel="Remove data"
        destructive
        busy={busy === 'clear'}
        onConfirm={handleClearSample}
        onCancel={() => setConfirmClearSample(false)}
      />
    </div>
  );
}
