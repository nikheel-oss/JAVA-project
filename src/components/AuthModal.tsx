import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AuthModalProps {
  isOpen: boolean;
  initialTab?: 'login' | 'register' | 'admin-claim';
  onClose: () => void;
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialTab = 'login',
  onClose,
  onSuccess,
}) => {
  const { loginWithGoogle, loginWithEmail, registerWithEmail, claimAdminAccount } = useAuth();
  const [tab, setTab] = useState<'login' | 'register' | 'forgot' | 'admin-claim'>(initialTab);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [simulatedResetCode, setSimulatedResetCode] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{ hasAdminClaimed: boolean; requiresPasscode: boolean } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setError('');
      setInfo('');
      setPassword('');
      setPasscode('');
      setResetCode('');
      setSimulatedResetCode('');
      setResetStep('request');
      fetch('/api/auth/admin-claim-status')
        .then((r) => r.json())
        .then((d) => {
          setAdminStatus(d);
          if (initialTab === 'admin-claim' && d?.hasAdminClaimed && !d?.requiresPasscode) {
            setTab('login');
            setInfo('Administrator account is already active. Please sign in with your admin email or Google account.');
          }
        })
        .catch(() => setAdminStatus(null));
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      await loginWithGoogle();
      onSuccess?.();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);

    try {
      if (tab === 'login') {
        await loginWithEmail(email, password);
        onSuccess?.();
        onClose();
      } else if (tab === 'register') {
        if (fullName.trim().length < 2) throw new Error('Please enter your full name.');
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');
        await registerWithEmail(fullName, email, phone, password);
        onSuccess?.();
        onClose();
      } else if (tab === 'admin-claim') {
        await claimAdminAccount(fullName, email, password, passcode);
        onSuccess?.();
        onClose();
      } else if (tab === 'forgot') {
        if (resetStep === 'request') {
          const res = await fetch('/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to generate reset code.');
          setSimulatedResetCode(data.simulatedResetCode || '');
          setInfo(data.message);
          setResetStep('verify');
        } else {
          const res = await fetch('/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, resetCode, newPassword: password }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to reset password.');
          setInfo(data.message);
          setResetStep('request');
          setTab('login');
          setPassword('');
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#16171A]">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          aria-label="Close modal"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <h2 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
            {tab === 'login' && 'Sign in to RailVista'}
            {tab === 'register' && 'Create Passenger Account'}
            {tab === 'forgot' && 'Reset Password'}
            {tab === 'admin-claim' && 'Admin Portal Setup'}
          </h2>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Educational Railway Reservation Simulation Account
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="mb-5 flex gap-1 rounded-full bg-neutral-100 p-1 dark:bg-[#1B1C20]">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
              setInfo('');
            }}
            className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'login'
                ? 'bg-[#FF551A] text-white shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
              setInfo('');
            }}
            className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'register'
                ? 'bg-[#FF551A] text-white shadow-xs'
                : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            Register
          </button>
          {(!adminStatus?.hasAdminClaimed || adminStatus?.requiresPasscode) && (
            <button
              type="button"
              onClick={() => {
                setTab('admin-claim');
                setError('');
                setInfo('');
              }}
              className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'admin-claim'
                  ? 'bg-[#FF551A] text-white shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-white'
              }`}
            >
              Admin Setup
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {info && (
          <div className="mb-4 rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5 text-xs text-neutral-900 dark:border-[#FF551A]/40 dark:bg-[#FF551A]/10 dark:text-orange-200">
            <p>{info}</p>
            {simulatedResetCode && (
              <p className="mt-1 font-mono font-bold text-[#FF551A]">
                Simulated Reset Code: {simulatedResetCode}
              </p>
            )}
          </div>
        )}

        {(tab === 'login' || tab === 'register') && (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogle}
              className="flex w-full items-center justify-center gap-2.5 rounded-full border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:bg-[#1B1C20] dark:text-neutral-100 dark:hover:bg-neutral-800"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Continue with Google
            </button>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
              <span className="text-xs text-neutral-400">or use email</span>
              <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {(tab === 'register' || tab === 'admin-claim') && (
            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="traveler@example.com"
              className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Mobile Number (Optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
              />
            </div>
          )}

          {tab === 'forgot' && resetStep === 'verify' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                6-Digit Reset Code
              </label>
              <input
                type="text"
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 font-mono text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
              />
            </div>
          )}

          {(tab !== 'forgot' || resetStep === 'verify') && (
            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                {tab === 'forgot' ? 'New Password' : 'Password'}
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 pr-10 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="absolute right-3 top-2.5 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {tab === 'admin-claim' && adminStatus?.requiresPasscode && (
            <div>
              <label className="mb-1 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Server Admin Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Configured ADMIN_PASSCODE"
                className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-sm text-neutral-950 focus:border-[#FF551A] focus:outline-none dark:border-neutral-800 dark:bg-[#1B1C20] dark:text-white"
              />
            </div>
          )}

          {tab === 'admin-claim' && (
            <p className="flex items-start gap-2 rounded-xl bg-neutral-50 p-3 text-xs text-neutral-600 dark:bg-[#1B1C20] dark:text-neutral-300">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#FF551A]" />
              Claims the initial administrator account for this workspace so you can manage trains, schedules, fares, and bookings.
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#FF551A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E0430D] disabled:opacity-60"
          >
            {submitting
              ? 'Please wait...'
              : tab === 'login'
                ? 'Sign In'
                : tab === 'register'
                  ? 'Create Account'
                  : tab === 'admin-claim'
                    ? 'Claim Admin Account'
                    : resetStep === 'request'
                      ? 'Generate Reset Code'
                      : 'Update Password'}
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
          {tab === 'login' ? (
            <button
              type="button"
              onClick={() => {
                setTab('forgot');
                setResetStep('request');
                setError('');
                setInfo('');
              }}
              className="flex items-center gap-1 hover:text-[#FF551A]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Forgot password?
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError('');
                setInfo('');
              }}
              className="hover:text-[#FF551A]"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
