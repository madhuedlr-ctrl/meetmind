import React, { useState } from 'react';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { Button, ErrorBanner, Field } from '../components/ui';

export function AuthPage({
  initialMode = 'login',
  onBack,
}: {
  initialMode?: 'login' | 'register';
  onBack: () => void;
}) {
  const { signInGoogle, signInEmail, registerEmail } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await signInGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && name.trim().length < 2) {
      setError('Enter your name (at least 2 characters).');
      return;
    }
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInEmail(email, password);
      } else {
        await registerEmail(name, email, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#061313] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs text-[#93ABA9] hover:text-[#EEF4F3] mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to MEETMIND
        </button>

        <div className="surface-panel rounded-xl p-7">
          <div className="text-sm font-bold tracking-[0.04em] text-[#EEF4F3]">MEETMIND</div>
          <h1 className="mt-3 text-2xl font-semibold text-[#EEF4F3]">
            {mode === 'login' ? 'Sign in to your workspace' : 'Create your account'}
          </h1>
          <p className="mt-1.5 text-sm text-[#93ABA9]">
            {mode === 'login'
              ? 'Access your isolated meetings, tasks, briefs, and memory.'
              : 'New accounts start clean with an empty workspace.'}
          </p>

          <div className="mt-6">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={handleGoogle}
              disabled={busy}
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continue with Google
            </Button>
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-[#688280]">
            <span className="h-px flex-1 bg-[rgba(154,204,200,0.12)]" />
            <span>or email and password</span>
            <span className="h-px flex-1 bg-[rgba(154,204,200,0.12)]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <Field
                label="Full name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Taylor"
              />
            )}
            <Field
              label="Work email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
            />
            <Field
              label="Password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 6 characters"
            />

            <ErrorBanner message={error} />

            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? 'Working…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <p className="mt-5 text-xs text-[#93ABA9] text-center">
            {mode === 'login' ? (
              <>
                New to MEETMIND?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className="text-[#14D6BA] hover:underline font-medium"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="text-[#14D6BA] hover:underline font-medium"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

export function EmailVerificationGate() {
  const { user, resendVerification, refreshUser, logout } = useAuth();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const handleResend = async () => {
    setBusy(true);
    setStatus('');
    try {
      await resendVerification();
      setStatus('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Could not resend email.');
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setStatus('');
    try {
      await refreshUser();
      setStatus('If you have clicked the link, your workspace will unlock automatically.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#061313] flex items-center justify-center p-6">
      <div className="max-w-md w-full surface-panel rounded-xl p-7 text-center">
        <div className="mx-auto w-11 h-11 rounded-full bg-[#102828] flex items-center justify-center text-[#14D6BA] mb-4">
          <MailCheck className="w-5 h-5" />
        </div>
        <h1 className="text-xl font-semibold text-[#EEF4F3]">Verify your email address</h1>
        <p className="mt-2 text-sm text-[#93ABA9] leading-relaxed">
          To protect tenant data isolation, MEETMIND requires a verified email address before reading or writing workspace records. We sent a link to{' '}
          <strong className="text-[#EEF4F3]">{user?.email}</strong>.
        </p>
        {status && <p className="mt-4 text-xs text-[#14D6BA]">{status}</p>}
        <div className="mt-6 flex flex-col gap-2.5">
          <Button onClick={handleRefresh} disabled={busy}>
            I verified my email
          </Button>
          <Button variant="secondary" onClick={handleResend} disabled={busy}>
            Resend verification email
          </Button>
          <Button variant="ghost" onClick={logout} disabled={busy}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
