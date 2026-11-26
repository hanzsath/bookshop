import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import Logo from '../components/Logo';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import type { ServiceAvailability } from '../lib/maintenance';
import './MaintenancePage.css';

type ScreenAvailability = Exclude<ServiceAvailability, 'unknown' | 'available'>;

export default function MaintenancePage({
  availability,
  message,
  onRetry,
  retrying = false,
  onGoToDashboard,
  canAcknowledge = true,
}: {
  availability: ScreenAvailability;
  message: string;
  onRetry: () => void;
  retrying?: boolean;
  onGoToDashboard?: () => boolean;
  canAcknowledge?: boolean;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const [acknowledgementError, setAcknowledgementError] = useState('');
  const dialogRef = useRef<HTMLElement>(null);
  const statusUnavailable = availability === 'status-unavailable';
  const networkError = availability === 'network-error';
  const unavailable = statusUnavailable || networkError;

  useEffect(() => { dialogRef.current?.focus(); }, []);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
      setLoggingOut(false);
    }
  }

  function continueToDashboard() {
    setAcknowledgementError('');
    if (onGoToDashboard?.()) return;
    setAcknowledgementError('This maintenance period could not be acknowledged in this browser tab. Dashboard access remains closed.');
  }

  return (
    <>
    <main className="maintenance-screen" role="status" aria-live="polite">
      <section ref={dialogRef} tabIndex={-1} className="maintenance-card" aria-labelledby="maintenance-title">
        <div className="maintenance-brand"><Logo size={32} /><span>Bookshop <small>Management</small></span></div>
        <div className="maintenance-icon" aria-hidden="true">
          <svg viewBox="0 0 48 48" fill="none"><path d="M24 6v5m0 26v5M6 24h5m26 0h5M11.3 11.3l3.5 3.5m18.4 18.4 3.5 3.5m0-25.4-3.5 3.5m-18.4 18.4-3.5 3.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/><circle cx="24" cy="24" r="10" stroke="currentColor" strokeWidth="2.5"/><path d="M24 18v7l4 2" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>
        </div>
        <p className="maintenance-eyebrow">{unavailable ? 'Service temporarily unavailable' : 'Temporarily unavailable'}</p>
        <h1 id="maintenance-title">{unavailable ? 'We can’t reach the workspace right now' : 'We’ll be back soon'}</h1>
        <p className="maintenance-message">
          {statusUnavailable
            ? 'The service is temporarily unable to confirm its availability. Business access is paused while we retry.'
            : networkError
              ? 'A temporary connection problem prevented us from checking service availability. Your current page data is being kept.'
              : message}
        </p>
        <p className="maintenance-help">
          {unavailable
            ? 'Your open page and unsaved entries remain in place. Retry now or wait while we check again automatically.'
            : 'Access to the workspace is temporarily restricted while we complete this work. This page will update automatically when access is restored.'}
        </p>
        {unavailable && <button type="button" className="maintenance-retry" onClick={onRetry} disabled={retrying}>{retrying ? 'Checking…' : 'Retry now'}</button>}
        {user?.role === 'superadmin' && availability === 'maintenance' && onGoToDashboard && (
          <Button
            type="button"
            className="maintenance-dashboard-access"
            disabled={!canAcknowledge}
            onClick={() => { setAcknowledgementError(''); setWarningOpen(true); }}
          >
            Go to Dashboard
          </Button>
        )}
        {!canAcknowledge && user?.role === 'superadmin' && availability === 'maintenance' && (
          <p className="maintenance-help" role="status">The current maintenance period has no valid start timestamp. Dashboard access remains closed.</p>
        )}
        {acknowledgementError && <p className="maintenance-help" role="alert">{acknowledgementError}</p>}
        {user && <button type="button" className="maintenance-logout" onClick={() => void handleLogout()} disabled={loggingOut}>{loggingOut ? 'Signing out…' : 'Sign out'}</button>}
      </section>
    </main>
    <Modal
      open={warningOpen}
      onClose={() => setWarningOpen(false)}
      title="Maintenance Warning"
      description="The system is currently under maintenance. You may inspect authorized records, but business data changes are temporarily disabled."
      size="sm"
      footer={(
        <>
          <Button type="button" variant="secondary" onClick={() => setWarningOpen(false)}>Cancel</Button>
          <Button type="button" onClick={continueToDashboard} disabled={!canAcknowledge}>I Understand, Continue</Button>
        </>
      )}
    >
      <p className="text-sm leading-6 text-slate-700">Maintenance remains active after you continue. All business changes remain blocked.</p>
    </Modal>
    </>
  );
}
