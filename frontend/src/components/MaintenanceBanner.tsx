import Button from './ui/Button';
import { useMaintenanceAccess } from './MaintenanceAccessContext';
import './MaintenanceBanner.css';

export default function MaintenanceBanner() {
  const { enabled, acknowledged, returnToMaintenance } = useMaintenanceAccess();
  if (!enabled || !acknowledged) return null;

  return (
    <aside className="maintenance-banner no-print" role="status" aria-live="polite">
      <div className="maintenance-banner-copy">
        <strong>Maintenance Mode Active</strong>
        <span>Business data changes are temporarily disabled.</span>
      </div>
      <Button type="button" variant="secondary" size="sm" onClick={returnToMaintenance}>
        Return to Maintenance Page
      </Button>
    </aside>
  );
}
