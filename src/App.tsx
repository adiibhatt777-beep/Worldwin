/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { CasinoLobby } from './components/CasinoLobby';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CasinoProvider } from './context/CasinoContext';
import { installAntiCloneGuards, isAuthorizedRuntimeHost } from './utils/appIntegrity';

export default function App() {
  const authorized = isAuthorizedRuntimeHost();

  useEffect(() => {
    if (!authorized) return;
    return installAntiCloneGuards();
  }, [authorized]);

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#06130F] text-[#F5EFE0] flex items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-2xl border border-[#E5C16C]/35 bg-[#0B2019] p-6 space-y-3 shadow-2xl">
          <h1 className="font-display text-lg font-extrabold text-[#F2D37D]">Unauthorized Domain</h1>
          <p className="text-xs text-[#B4C4BA] leading-relaxed">
            This WORLDWIN application is protected and can only run on official WORLDWIN domains.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <CasinoProvider>
        <CasinoLobby />
      </CasinoProvider>
    </ErrorBoundary>
  );
}
