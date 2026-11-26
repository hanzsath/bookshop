import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  getCountdownParts,
  getMaintenanceProgress,
  subscribeCountdownClock,
} from '../lib/maintenance-ui';
import Logo from '../components/Logo';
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

function pad(value: number) {
  return String(value).padStart(2, '0');
}

export default function MaintenancePage({
  availability,
  message,
  enabledAt,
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
  const cardRef = useRef<HTMLElement>(null);
  const statusUnavailable = availability === 'status-unavailable';
  const networkError = availability === 'network-error';
  const unavailable = statusUnavailable || networkError;
  const serverNow = clientNow + serverClockOffsetMs;
  const countdown = getCountdownParts(estimatedEndAt, serverNow);
  const progress = getMaintenanceProgress(enabledAt, estimatedEndAt, serverNow);
  const formattedEnd = formatEstimatedEnd(estimatedEndAt);

  useEffect(() => {
    const stopClock = subscribeCountdownClock(window, document, () => setClientNow(Date.now()));
    return stopClock;
  }, []);

  useEffect(() => { cardRef.current?.focus(); }, []);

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
      <main className="maintenance-screen">
        <section ref={cardRef} tabIndex={-1} className="maintenance-card" aria-labelledby="maintenance-title">
          <header className="maintenance-header">
            <div className="maintenance-brand">
              <Logo size={38} />
              <span>KUMARI <small>ENTERPRISE</small></span>
            </div>
            <div className={`maintenance-status ${unavailable ? 'maintenance-status-unavailable' : ''}`}>
              <span className="maintenance-status-dot" aria-hidden="true" />
              {unavailable ? 'Checking service status' : 'Scheduled maintenance'}
            </div>
          </header>

          <div className="maintenance-content">
            <div className="maintenance-illustration" aria-hidden="true">
              <svg viewBox="0 0 120 96" fill="none" focusable="false">
                <rect x="12" y="28" width="96" height="56" rx="12" />
                <path d="M36 28v-7a8 8 0 0 1 8-8h32a8 8 0 0 1 8 8v7" />
                <path d="M12 49h96M51 49v9h18v-9" />
                <circle cx="91" cy="19" r="12" />
                <path d="m87 19 3 3 5-6" />
              </svg>
              <span className="maintenance-illustration-spark maintenance-spark-one" />
              <span className="maintenance-illustration-spark maintenance-spark-two" />
            </div>

            <p className="maintenance-eyebrow">{unavailable ? 'Service temporarily unavailable' : 'We’re making improvements'}</p>
            <h1 id="maintenance-title">{unavailable ? 'We can’t reach the workspace right now' : "We'll be back shortly."}</h1>
            <p className="maintenance-message">
              {statusUnavailable
                ? 'The service is temporarily unable to confirm its availability. Business access is paused while we retry.'
                : networkError
                  ? 'A temporary connection problem prevented us from checking service availability. Your current page data is being kept.'
                  : message}
            </p>

            <section className="maintenance-estimate" aria-label="Maintenance time estimate">
              <div className="maintenance-estimate-heading">
                <span className="maintenance-estimate-label">Estimated time remaining</span>
                {formattedEnd && <span className="maintenance-estimate-end">Until {formattedEnd} (Sri Lanka time)</span>}
              </div>
              {countdown ? (
                countdown.expired ? (
                  <div className="maintenance-overtime" role="status">
                    <strong>Maintenance is taking a little longer than expected.</strong>
                    <span>Thank you for your patience.</span>
                  </div>
                ) : (
                  <div className="maintenance-countdown" role="timer" aria-live="off" aria-label={`${countdown.hours} hours, ${countdown.minutes} minutes and ${countdown.seconds} seconds remaining`}>
                    <div className="maintenance-countdown-unit"><strong>{pad(countdown.hours)}</strong><span>Hours</span></div>
                    <span className="maintenance-countdown-separator" aria-hidden="true">:</span>
                    <div className="maintenance-countdown-unit"><strong>{pad(countdown.minutes)}</strong><span>Minutes</span></div>
                    <span className="maintenance-countdown-separator" aria-hidden="true">:</span>
                    <div className="maintenance-countdown-unit"><strong>{pad(countdown.seconds)}</strong><span>Seconds</span></div>
                  </div>
                )
              ) : (
                <p className="maintenance-no-estimate">Estimated completion time is currently unavailable.</p>
              )}
              {progress !== null && (
                <div className="maintenance-progress-wrap">
                  <div
                    className="maintenance-progress"
                    role="progressbar"
                    aria-label="Estimated maintenance progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(progress)}
                  >
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <p>Progress is based on the original start time and current estimate; extending the estimate can move it backward.</p>
                </div>
              )}
            </section>

            <p className="maintenance-help">
              {unavailable
                ? 'Retry now or wait while we check service availability automatically.'
                : 'The service remains unavailable until an authorized administrator completes maintenance.'}
            </p>

            <div className="maintenance-actions">
              {unavailable && <Button type="button" variant="secondary" onClick={onRetry} disabled={retrying}>{retrying ? 'Checking…' : 'Retry now'}</Button>}
              {user?.role === 'superadmin' && availability === 'maintenance' && onGoToDashboard && (
                <Button type="button" disabled={!canAcknowledge} onClick={() => { setAcknowledgementError(''); setWarningOpen(true); }}>
                  Go to Dashboard
                </Button>
              )}
              {user && <Button type="button" variant="secondary" onClick={() => void handleLogout()} disabled={loggingOut}>{loggingOut ? 'Signing out…' : 'Sign out'}</Button>}
            </div>
            {!canAcknowledge && user?.role === 'superadmin' && availability === 'maintenance' && (
              <p className="maintenance-help" role="status">The current maintenance period has no valid start timestamp. Dashboard access remains closed.</p>
            )}
            {acknowledgementError && <p className="maintenance-error" role="alert">{acknowledgementError}</p>}
          </div>
          <footer className="maintenance-footer">Kumari Enterprise · Bookshop Management</footer>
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
