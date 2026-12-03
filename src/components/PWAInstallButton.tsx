import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getPublicAppUrl } from '../utils/appUrls';

interface Props {
  label?: string;
  compact?: boolean;
  alwaysShow?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<Props> = ({
  label = 'Install App',
  compact = false,
  alwaysShow = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS && !alwaysShow) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard?.writeText(getPublicAppUrl());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] border border-[#F6DF98]/40 text-[#140E04] font-bold shadow-[0_4px_14px_rgba(0,0,0,0.35)] hover:brightness-105 active:scale-95 transition whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2.5 text-sm min-h-[44px]'
        } ${className}`}
      >
        {isIOS ? <Smartphone className="w-4 h-4 shrink-0" /> : <Download className="w-4 h-4 shrink-0" />}
        <span>{label}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[#E5C16C]/35 bg-gradient-to-b from-[#0E241C] to-[#06140F] p-6 text-[#F5EFE0] shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Download className="w-5 h-5 text-[#F2D37D]" />
                <h3 className="font-display text-base font-extrabold text-[#F2D37D]">
                  {isIOS ? 'Install on iPhone / iPad' : 'Download & Install App'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-lg border border-[#E5C16C]/25 bg-[#081913] flex items-center justify-center text-[#F2D37D] hover:border-[#E5C16C]/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-xl border border-[#E5C16C]/20 bg-[#05100C]/70 p-3.5 text-xs text-[#DCE7E0] space-y-2 leading-relaxed">
                <p>
                  1. Tap the <strong className="text-[#F2D37D]">Share</strong> button in your Safari browser bar.
                </p>
                <p>
                  2. Scroll down and tap <strong className="text-[#F2D37D]">Add to Home Screen</strong>.
                </p>
                <p>3. Launch <strong className="text-[#F2D37D]">WORLDWIN</strong> directly from your home screen.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E5C16C]/20 bg-[#05100C]/70 p-3.5 text-xs text-[#DCE7E0] space-y-2 leading-relaxed">
                <p>
                  <strong className="text-[#F2D37D]">Android Chrome:</strong> Tap the <strong className="text-[#FFF7DF]">⋮</strong> menu in the top-right corner and select <strong className="text-emerald-400">Install app</strong> or <strong className="text-emerald-400">Add to Home screen</strong>.
                </p>
                <p>
                  <strong className="text-[#F2D37D]">Desktop Chrome / Edge:</strong> Click the <strong className="text-emerald-400">Install icon</strong> on the right side of the address bar.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyUrl}
              className="w-full py-2.5 rounded-xl border border-[#E5C16C]/30 bg-[#081913] text-xs font-bold text-[#F5EFE0] hover:border-[#E5C16C]/60 flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-[#F2D37D]" />}
              <span>{copied ? 'App Link Copied!' : 'Copy Website App Link'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-gradient-to-b from-[#F6DF98] via-[#D9A744] to-[#AA7418] py-2.5 text-sm font-extrabold text-[#140E04] hover:brightness-105 transition cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
