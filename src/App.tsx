/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CasinoLobby } from './components/CasinoLobby';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CasinoProvider } from './context/CasinoContext';

export default function App() {
  return (
    <ErrorBoundary>
      <CasinoProvider>
        <CasinoLobby />
      </CasinoProvider>
    </ErrorBoundary>
  );
}
