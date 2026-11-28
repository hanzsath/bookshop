import type { CountdownParts } from '../../lib/maintenance-ui';

function pad(value: number) {
  return String(value).padStart(2, '0');
}

export default function MaintenanceCountdown({
  countdown,
  formattedEnd,
}: {
  countdown: CountdownParts | null;
  formattedEnd: string | null;
}) {
  return (
    <section className="maintenance-estimate" aria-label="Maintenance estimate">
      <p className="maintenance-estimate-label">
        <span className="maintenance-status-dot" aria-hidden="true" />
        Estimated time remaining
      </p>
      {countdown && !countdown.expired ? (
        <div
          className="maintenance-countdown"
          role="timer"
          aria-live="off"
          aria-label={`${countdown.hours} hours, ${countdown.minutes} minutes and ${countdown.seconds} seconds remaining`}
        >
          <span>{pad(countdown.hours)}</span>
          <span className="maintenance-countdown-separator" aria-hidden="true">:</span>
          <span>{pad(countdown.minutes)}</span>
          <span className="maintenance-countdown-separator" aria-hidden="true">:</span>
          <span>{pad(countdown.seconds)}</span>
        </div>
      ) : countdown?.expired ? (
        <p className="maintenance-expired" role="status">Just a little longer...</p>
      ) : (
        <p className="maintenance-no-estimate">No completion estimate is available.</p>
      )}
      {formattedEnd && <p className="maintenance-estimate-end">Estimated completion · {formattedEnd} Sri Lanka time</p>}
    </section>
  );
}
