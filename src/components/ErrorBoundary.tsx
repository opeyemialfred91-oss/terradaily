import React from 'react';
import { reportCrashError } from '../lib/monitoring';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    reportCrashError(error, 'errorboundary', errorInfo.componentStack ?? '');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F5EF] dark:bg-[#0D1611] p-6">
          <div className="max-w-lg w-full rounded-3xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-6 sm:p-8 space-y-4">
            <h2 className="font-[family-name:var(--font-botanical)] text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
              Something went wrong
            </h2>
            <p className="text-sm text-[#525F54] dark:text-[#A9B7AA] break-words leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
