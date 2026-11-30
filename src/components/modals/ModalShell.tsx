import React from 'react';
import { X } from 'lucide-react';

export const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, onClose, wide = false, children }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5">
      <div
        className={`w-full ${
          wide ? 'max-w-5xl' : 'max-w-2xl'
        } max-h-[90vh] flex flex-col rounded-2xl border border-amber-500/40 bg-gradient-to-b from-[#2A0E0C] to-[#140706] text-amber-50 shadow-[0_0_50px_rgba(0,0,0,0.9)] overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-amber-500/25 bg-black/30 shrink-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-amber-300 tracking-wide truncate">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl border border-amber-500/30 bg-black/40 flex items-center justify-center text-amber-200 hover:bg-amber-500/20 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">{children}</div>
      </div>
    </div>
  );
};
