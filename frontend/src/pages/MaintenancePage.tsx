import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { getCountdownParts, subscribeCountdownClock } from '../lib/maintenance-ui';
import Logo from '../components/Logo';
import MaintenanceCountdown from '../components/maintenance/MaintenanceCountdown';
import MaintenanceIllustration from '../components/maintenance/MaintenanceIllustration';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import type { ServiceAvailability } from '../lib/maintenance';
import './MaintenancePage.css';

type ScreenAvailability = Exclude<ServiceAvailability, 'unknown' | 'available'>;

function formatEstimatedEnd(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export default function MaintenancePage({
  availability,
  message,
  enabledAt: _enabledAt,
  estimatedEndAt,
  serverClockOffsetMs,
  onRetry,
  retrying = false,
  onGoToDashboard,
  canAcknowledge = true,
}: {
  availability: ScreenAvailability;
  message: string;
  enabledAt: string | null;
  estimatedEndAt: string | null;
  serverClockOffsetMs: number;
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
  const [clientNow, setClientNow] = useState(() => Date.now());
  const contentRef = useRef<HTMLElement>(null);
  const statusUnavailable = availability === 'status-unavailable';
  const networkError = availability === 'network-error';
  const unavailable = statusUnavailable || networkError;
  const serverNow = clientNow + serverClockOffsetMs;
  const countdown = getCountdownParts(estimatedEndAt, serverNow);
  const formattedEnd = formatEstimatedEnd(estimatedEndAt);

  useEffect(() => {
    const stopClock = subscribeCountdownClock(window, document, () => setClientNow(Date.now()));
    return stopClock;
  }, []);

  useEffect(() => { contentRef.current?.focus(); }, []);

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

  const title = statusUnavailable
    ? 'Service temporarily unavailable'
    : networkError
      ? 'We can’t reach the workspace right now'
      : 'Taking a little break.';
  const displayedMessage = statusUnavailable
    ? 'The service is temporarily unable to confirm its availability. Business access is paused while we retry.'
    : networkError
      ? 'A temporary connection problem prevented us from checking service availability. Your current page data is being kept.'
      : message;

  return (
    <>
      <main className="maintenance-screen">
        <section ref={contentRef} tabIndex={-1} className="maintenance-page" aria-labelledby="maintenance-title">
          <header className="maintenance-brand">
            <Logo size={34} />
            <span>KUMARI ENTERPRISE</span>
          </header>

          <div className="maintenance-content">
            <MaintenanceIllustration />
            <h1 id="maintenance-title">{title}</h1>
            <p className="maintenance-message">{displayedMessage}</p>

            {unavailable ? (
              <div className="maintenance-retry" role="status">
                <span className="maintenance-status-dot" aria-hidden="true" />
                <span>We’re checking the service connection.</span>
                <Button type="button" variant="secondary" onClick={onRetry} disabled={retrying}>
                  {retrying ? 'Checking…' : 'Try again'}
                </Button>
              </div>
            ) : (
              <MaintenanceCountdown
                countdown={countdown}
                formattedEnd={formattedEnd}
              />
            )}

            {user?.role === 'superadmin' && availability === 'maintenance' && onGoToDashboard && (
              <div className="maintenance-admin-controls">
                <Button type="button" variant="secondary" disabled={!canAcknowledge} onClick={() => { setAcknowledgementError(''); setWarningOpen(true); }}>
                  Administrator access
                </Button>
                {!canAcknowledge && <span role="status">Dashboard access is unavailable because this period has no valid start time.</span>}
              </div>
            )}
            {acknowledgementError && <p className="maintenance-error" role="alert">{acknowledgementError}</p>}
          </div>

          <footer className="maintenance-footer">
            <span>Powered by <strong>SatHSec</strong></span>
            {user && (
              <Button type="button" variant="ghost" onClick={() => void handleLogout()} disabled={loggingOut}>
                {loggingOut ? 'Signing out…' : 'Sign out'}
              </Button>
            )}
          </footer>
        </section>
      </main>

      <Modal
        open={warningOpen}
        onClose={() => setWarningOpen(false)}
        className="maintenance-warning-modal"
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
        <p className="maintenance-modal-copy">Maintenance remains active after you continue. All business changes remain blocked.</p>
      </Modal>
    </>
  );
}
