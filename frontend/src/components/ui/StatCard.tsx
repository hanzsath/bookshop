
import type { ReactNode } from 'react';

type StatTone = 'brand' | 'emerald' | 'amber' | 'red';

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
}

const toneClasses: Record<StatTone, string> = {
  brand: 'stat-card--brand',
  emerald: 'stat-card--success',
  amber: 'stat-card--warning',
  red: 'stat-card--danger',
};

export default function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
}: StatCardProps) {
  return (
    <section className={`stat-card ${toneClasses[tone]}`}>
      <div aria-hidden="true" className="stat-card__accent" />

      <div className="relative flex min-w-0 flex-1 items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col items-start pt-1">
          <p className="stat-card__label">
            {label}
          </p>

          <div className="stat-card__value">
            {value}
          </div>

          {hint != null && hint !== '' && (
            <div className="stat-card__hint">
              {hint}
            </div>
          )}
        </div>

        {icon && (
          <div
            aria-hidden="true"
            className="stat-card__icon"
          >
            {icon}
          </div>
        )}
      </div>
    </section>
  );
}

