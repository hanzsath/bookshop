import { ReactNode } from 'react';

export default function EmptyState({
  icon, title, description, action,
}: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="empty-state flex flex-col items-center justify-center py-8 text-center sm:py-10">
      {icon && <div aria-hidden="true" className="empty-state__icon mb-3">{icon}</div>}
      <div className="empty-state__title">{title}</div>
      {description && <div className="empty-state__description mt-1 max-w-sm">{description}</div>}
      {action && <div className="empty-state__action mt-4">{action}</div>}
    </div>
  );
}
