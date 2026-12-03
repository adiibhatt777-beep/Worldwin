import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#E5C16C]/35 bg-[#0A1D16]/95 px-3 py-2 text-xs font-medium text-[#F2D37D] shadow-lg backdrop-blur-md">
      <WifiOff className="w-3.5 h-3.5 text-[#E5C16C]" />
      <span>Offline Mode — Cached lobby active. Reconnect for cloud sync.</span>
    </div>
  );
};
