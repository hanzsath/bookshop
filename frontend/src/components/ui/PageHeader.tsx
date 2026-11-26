import { ReactNode } from 'react';
import './PageHeader.css';

export default function PageHeader({
  title, subtitle, actions,
}: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-header flex min-w-0 flex-wrap items-start justify-between gap-4">
      <div className="page-header-copy min-w-0 flex-1">
        <h1 className="page-title page-header-title">{title}</h1>
        {subtitle && <p className="page-header-subtitle mt-1 text-sm">{subtitle}</p>}
      </div>
      {actions && (
        <div className="page-header-actions flex min-w-0 max-w-full flex-wrap items-center justify-end gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}
