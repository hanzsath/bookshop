import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import Logo from '../components/Logo';
import { Turnstile } from '@marsidev/react-turnstile';
import { IconEye, IconEyeOff, IconLock, IconUser } from '../components/icons';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);

  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    if (!captchaToken) {
      setError('Please complete the security verification.');
      return;
    }

    setError(null);
    setBusy(true);

    try {
      await login(username.trim(), password, captchaToken);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to sign in. Please try again.';

      setError(message || 'Invalid username or password.');
      setCaptchaToken('');
      setCaptchaKey((current) => current + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10">
      {/* Decorative background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -left-32 -top-32 h-80 w-80 rounded-full bg-brand-100/50 blur-3xl" />
        <div className="absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-indigo-100/50 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(#94a3b8_0.7px,transparent_0.7px)] [background-size:24px_24px] opacity-[0.16]" />
      </div>

      <div className="relative z-10 w-full max-w-[420px]">
        {/* Brand */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 grid h-[76px] w-[76px] place-items-center rounded-[24px] border border-white/80 bg-white shadow-[0_8px_30px_rgba(30,64,175,0.10)]">
            <Logo size={48} />
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Bookshop
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Bookshop Management System
          </p>
        </div>

        {/* Login card */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_12px_40px_rgba(15,23,42,0.07)] sm:p-8">
          <div className="mb-7">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Welcome back
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">
              Sign in to continue to your workspace.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5">
            {error && (
              <div
                role="alert"
                className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-rose-100 font-semibold"
                >
                  !
                </span>
                <p className="min-w-0 leading-5">{error}</p>
              </div>
            )}

            <div>
              <label
                htmlFor="username"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Username
              </label>

              <div className="relative">
                <IconUser
                  size={18}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  required
                  maxLength={100}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter your username"
                  disabled={busy}
                  className="form-input pl-11"
                />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-slate-700"
                >
                  Password
                </label>
              </div>

              <div className="relative">
                <IconLock
                  size={18}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter your password"
                  disabled={busy}
                  className="form-input pl-11 pr-12"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  disabled={busy}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50"
                >
                  {showPassword ? (
                    <IconEyeOff size={18} />
                  ) : (
                    <IconEye size={18} />
                  )}
                </button>
              </div>
            </div>

            {turnstileSiteKey ? (
              <div className="flex justify-center">
                <Turnstile
                  key={captchaKey}
                  siteKey={turnstileSiteKey}
                  onSuccess={(token) => {
                    setCaptchaToken(token);
                    setError(null);
                  }}
                  onExpire={() => {
                    setCaptchaToken('');
                  }}
                  onError={() => {
                    setCaptchaToken('');
                    setError('Security verification could not load. Please refresh the page.');
                  }}
                />
              </div>
            ) : (
              <p role="alert" className="text-sm text-red-600">
                Security verification is not configured. Please contact the administrator.
              </p>
            )}

            <button
              type="submit"
              disabled={
                busy ||
                !username.trim() ||
                !password ||
                !captchaToken ||
                !turnstileSiteKey
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-brand-700 hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:shadow-sm"
            >
              {busy && (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                />
              )}

              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-100" />
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Secure access
            </span>
            <div className="h-px flex-1 bg-slate-100" />
          </div>
        </section>

        <footer className="mt-7 text-center">
          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} Bookshop Management
          </p>
          <p className="mt-1.5 text-[11px] text-slate-400">
            Authorized staff only
          </p>
        </footer>
      </div>
    </main>
  );
}
