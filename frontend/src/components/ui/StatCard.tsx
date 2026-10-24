
import type { ReactNode } from 'react';

type StatTone = 'brand' | 'emerald' | 'amber' | 'red';

interface StatCardProps {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: StatTone;
}

const toneMap: Record<
  StatTone,
  {
    icon: string;
    accent: string;
    glow: string;
  }
> = {
  brand: {
    icon: 'bg-indigo-50 text-indigo-600 ring-indigo-100/80',
    accent: 'bg-indigo-500',
    glow: 'group-hover:bg-indigo-50/60',
  },
  emerald: {
    icon: 'bg-emerald-50 text-emerald-600 ring-emerald-100/80',
    accent: 'bg-emerald-500',
    glow: 'group-hover:bg-emerald-50/60',
  },
  amber: {
    icon: 'bg-amber-50 text-amber-600 ring-amber-100/80',
    accent: 'bg-amber-500',
    glow: 'group-hover:bg-amber-50/60',
  },
  red: {
    icon: 'bg-rose-50 text-rose-600 ring-rose-100/80',
    accent: 'bg-rose-500',
    glow: 'group-hover:bg-rose-50/60',
  },
};

export default function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
}: StatCardProps) {
  const colors = toneMap[tone];

  return (
    <section
      className="
        group relative isolate flex min-w-0 flex-col
        overflow-hidden rounded-card
        border border-slate-200/80 bg-white
        p-5 shadow-card
        transition-[border-color,box-shadow,transform]
        duration-200 ease-out
        hover:-translate-y-0.5 hover:border-slate-300
        hover:shadow-soft
        motion-reduce:transform-none
        motion-reduce:transition-none
        sm:p-6
      "
    >
      {/* Top accent */}
      <div
        aria-hidden="true"
        className={`
          absolute inset-x-0 top-0 h-[2px]
          ${colors.accent} opacity-70
          transition-opacity duration-200
          group-hover:opacity-100
          motion-reduce:transition-none
        `}
      />

      {/* Soft decorative background */}
      <div
        aria-hidden="true"
        className={`
          pointer-events-none absolute -right-8 -top-10
          h-28 w-28 rounded-full blur-2xl
          opacity-0 transition-opacity duration-300
          ${colors.glow}
          group-hover:opacity-100
          motion-reduce:transition-none
        `}
      />

      <div className="relative flex min-h-[108px] flex-1 items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col items-start pt-1">
          <p className="text-[12px] font-semibold uppercase tracking-[0.09em] text-slate-500">
            {label}
          </p>

          <div
            className="
              mt-4 max-w-full break-words
              text-[2rem] font-semibold leading-none
              tracking-[-0.045em] text-slate-900
              tabular-nums
            "
          >
            {value}
          </div>

          {hint != null && hint !== '' && (
            <div className="mt-3 text-xs leading-5 text-slate-500">
              {hint}
            </div>
          )}
        </div>

        {icon && (
          <div
            aria-hidden="true"
            className={`
              grid h-11 w-11 shrink-0 place-items-center
              rounded-xl ring-1 ring-inset
              transition-transform duration-200
              group-hover:scale-[1.04]
              motion-reduce:transition-none
              ${colors.icon}
            `}
          >
            {icon}
          </div>
        )}
      </div>
    </section>
  );
}

