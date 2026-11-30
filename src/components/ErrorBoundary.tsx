import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected application error.' };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#120605] text-amber-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-amber-500/30 bg-[#1D0B0A] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-bold text-amber-300">Session Interrupted</h2>
            <p className="mt-2 text-sm text-amber-100/75 break-words">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 text-stone-950 font-semibold text-sm hover:brightness-110 transition cursor-pointer"
            >
              Reload Casino Lobby
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
