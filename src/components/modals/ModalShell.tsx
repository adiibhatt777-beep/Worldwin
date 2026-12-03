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
        } max-h-[90vh] flex flex-col rounded-2xl border border-[#E5C16C]/35 bg-gradient-to-b from-[#0E241C] to-[#06140F] text-[#F5EFE0] shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden`}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E5C16C]/20 bg-[#05100C]/65 shrink-0">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#F2D37D] tracking-wide truncate">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl border border-[#E5C16C]/25 bg-[#081913] flex items-center justify-center text-[#F2D37D] hover:bg-[#133529] hover:border-[#E5C16C]/55 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">{children}</div>
      </div>
    </div>
  );
};
