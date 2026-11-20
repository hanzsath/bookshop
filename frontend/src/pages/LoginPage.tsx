import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import Logo from '../components/Logo';
import { Turnstile } from '@marsidev/react-turnstile';
import { IconEye, IconEyeOff, IconLock, IconUser } from '../components/icons';
import './LoginPage.css';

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
    <main className="login-page">
      <section className="login-visual" aria-label="Bookshop management workspace">
        <div className="login-visual-pattern" aria-hidden="true" />
        <div className="login-visual-content">
          <div className="login-visual-brand">
            <span className="login-logo-mark" aria-hidden="true"><Logo size={34} /></span>
            <span>Bookshop <small>Management</small></span>
          </div>

          <div className="login-visual-copy">
            <p className="login-eyebrow">A clearer view of your business</p>
            <h2>Manage your business with confidence.</h2>
            <p>One workspace for sales, inventory, students, and everyday operations.</p>
          </div>

          <div className="login-illustration" aria-hidden="true">
            <div className="login-orbit login-orbit-one" />
            <div className="login-orbit login-orbit-two" />
            <div className="login-illustration-card login-illustration-stock">
              <span className="login-illustration-icon">▤</span>
              <span><b>Inventory</b><small>Stock at a glance</small></span>
              <span className="login-stock-bars"><i /><i /><i /><i /></span>
            </div>
            <div className="login-illustration-card login-illustration-sales">
              <span className="login-sales-icon">↗</span>
              <span><b>Sales overview</b><small>Today’s activity</small></span>
              <svg viewBox="0 0 180 58" role="presentation">
                <path d="M2 47 C24 42 27 45 43 32 S68 40 84 25 S110 31 126 18 S149 23 178 4" />
                <path className="login-chart-area" d="M2 47 C24 42 27 45 43 32 S68 40 84 25 S110 31 126 18 S149 23 178 4 V58 H2 Z" />
              </svg>
            </div>
            <div className="login-book-stack">
              <div className="login-book login-book-back"><span>LEARN</span></div>
              <div className="login-book login-book-middle"><span>GROW</span></div>
              <div className="login-book login-book-front"><span>YOUR<br />BOOKSHOP</span></div>
              <div className="login-book-base" />
            </div>
            <div className="login-illustration-note"><span>✓</span> Everything in its place</div>
          </div>
          <p className="login-visual-footer">Thoughtful tools for the work you do every day.</p>
        </div>
      </section>

      <section className="login-form-side" aria-labelledby="login-title">
        <div className="login-form-wrap">
          <div className="login-mobile-brand">
            <span className="login-logo-mark" aria-hidden="true"><Logo size={30} /></span>
            <span>Bookshop <small>Management</small></span>
          </div>

          <div className="login-form-heading">
            <p className="login-form-kicker">Your workspace awaits</p>
            <h1 id="login-title">Welcome back</h1>
            <p>Sign in to continue to your workspace.</p>
          </div>

          <form onSubmit={submit} className="login-form">
            {error && (
              <div
                role="alert"
                className="login-error"
              >
                <span aria-hidden="true" className="login-error-icon">!</span>
                <p>{error}</p>
              </div>
            )}

            <div className="login-field">
              <label htmlFor="username">Username</label>
              <div className="login-input-wrap">
                <IconUser size={18} aria-hidden="true" />

                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  maxLength={100}
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Enter your username"
                  disabled={busy}
                  className="login-input"
                />
              </div>
            </div>

            <div className="login-field">
              <label htmlFor="password">Password</label>
              <div className="login-input-wrap">
                <IconLock size={18} aria-hidden="true" />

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
                  className="login-input login-input-password"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  disabled={busy}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="login-password-toggle"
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
              <section className="login-captcha" aria-label="Cloudflare security verification">
                <div className="login-captcha-copy">
                  <span className="login-captcha-icon" aria-hidden="true"><IconLock size={16} /></span>
                  <span>
                    <strong>Security check</strong>
                    <small>Verify to continue signing in</small>
                  </span>
                </div>
                <Turnstile
                  key={captchaKey}
                  siteKey={turnstileSiteKey}
                  options={{ size: 'normal', theme: 'auto' }}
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
              </section>
            ) : (
              <p role="alert" className="login-config-error">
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
              aria-busy={busy}
              className="login-submit"
            >
              {busy && (
                <span
                  aria-hidden="true"
                  className="login-spinner"
                />
              )}

              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="login-secure-note">
            <span />
            <span>Secure access</span>
            <span />
          </div>

          <footer className="login-footer">
            <p>© {new Date().getFullYear()} Bookshop Management</p>
            <p className="login-footer-note">Authorized staff only</p>
          </footer>
        </div>
      </section>
    </main>
  );
}
