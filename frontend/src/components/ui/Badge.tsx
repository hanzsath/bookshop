import { ReactNode } from 'react';

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

const tones: Record<Tone, string> = {
  neutral: 'badge-neutral',
  success: 'badge-success',
  warning: 'badge-warning',
  danger: 'badge-danger',
  brand: 'badge-brand',
};

export default function Badge({
  tone = 'neutral', children, className = '',
}: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={`badge inline-flex items-center gap-1 ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
