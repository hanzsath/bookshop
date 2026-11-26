export const MAINTENANCE_DURATION_PRESETS = [15, 30, 60, 120] as const;
export const MIN_MAINTENANCE_DURATION_MINUTES = 5;
export const MAX_MAINTENANCE_DURATION_MINUTES = 1440;

export interface CountdownParts {
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
  expired: boolean;
}

function timestamp(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function serverClockOffset(serverTime: string | null | undefined, clientReceivedAt: number): number {
  const serverTimestamp = timestamp(serverTime);
  return serverTimestamp === null || !Number.isFinite(clientReceivedAt)
    ? 0
    : serverTimestamp - clientReceivedAt;
}

export function getCountdownParts(estimatedEndAt: string | null | undefined, now: number): CountdownParts | null {
  const end = timestamp(estimatedEndAt);
  if (end === null || !Number.isFinite(now)) return null;

  const remainingMs = Math.max(0, end - now);
  const totalSeconds = Math.ceil(remainingMs / 1000);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalSeconds,
    expired: remainingMs === 0,
  };
}

/**
 * Progress uses the original activation time and current ETA. Extending ETA
 * therefore recalculates the fraction and can move the displayed percentage
 * backward; it never changes maintenance state.
 */
export function getMaintenanceProgress(
  enabledAt: string | null | undefined,
  estimatedEndAt: string | null | undefined,
  now: number,
): number | null {
  const start = timestamp(enabledAt);
  const end = timestamp(estimatedEndAt);
  if (start === null || end === null || !Number.isFinite(now) || end <= start) return null;
  return Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
}

export type DurationValidation =
  | { valid: true; minutes: number | null }
  | { valid: false; message: string };

export function validateMaintenanceDurationInput(value: string): DurationValidation {
  const trimmed = value.trim();
  if (!trimmed) return { valid: true, minutes: null };
  const minutes = Number(trimmed);
  if (!Number.isFinite(minutes) || !Number.isInteger(minutes) ||
      minutes < MIN_MAINTENANCE_DURATION_MINUTES || minutes > MAX_MAINTENANCE_DURATION_MINUTES) {
    return {
      valid: false,
      message: `Enter a whole number from ${MIN_MAINTENANCE_DURATION_MINUTES} to ${MAX_MAINTENANCE_DURATION_MINUTES} minutes.`,
    };
  }
  return { valid: true, minutes };
}

export interface CountdownIntervalScheduler {
  setInterval(callback: () => void, delay: number): number;
  clearInterval(id: number): void;
}

export interface VisibilityEventSource {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export function subscribeCountdownClock(
  scheduler: CountdownIntervalScheduler,
  visibility: VisibilityEventSource,
  onTick: () => void,
): () => void {
  const timer = scheduler.setInterval(onTick, 1000);
  const onVisibilityChange = () => {
    if (visibility.visibilityState === 'visible') onTick();
  };
  visibility.addEventListener('visibilitychange', onVisibilityChange);
  onTick();

  return () => {
    scheduler.clearInterval(timer);
    visibility.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
