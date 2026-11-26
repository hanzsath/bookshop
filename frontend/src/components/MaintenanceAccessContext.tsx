import { createContext, useContext } from 'react';

interface MaintenanceAccessValue {
  enabled: boolean;
  acknowledged: boolean;
  returnToMaintenance: () => void;
}

export const MaintenanceAccessContext = createContext<MaintenanceAccessValue>({
  enabled: false,
  acknowledged: false,
  returnToMaintenance: () => {},
});

export function useMaintenanceAccess() {
  return useContext(MaintenanceAccessContext);
}
