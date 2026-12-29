import * as React from 'react';
import { ActionButton } from '@/components/elements/ActionButton';
import { copyTextSyncSafe } from '@/lib/logStorage';

interface ErrorBoundaryProps {
  readonly children: React.ReactNode;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
}

export class AppErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    const summary = `${error.name}: ${error.message}\n${error.stack ?? ''}`;
    return (
      <main
        role="alert"
        className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6 text-foreground"
      >
        <h1 className="text-display font-bold">Something went wrong</h1>
        <p className="text-body text-muted-foreground">
          Your saved state in IndexedDB is safe. Reload to recover, or copy the error details.
        </p>
        <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-3 font-mono text-label">
          {error.message}
        </pre>
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => window.location.reload()}>Reload App</ActionButton>
          <ActionButton variant="outline" onClick={() => copyTextSyncSafe(summary)}>
            Copy Error
          </ActionButton>
        </div>
      </main>
    );
  }
}
