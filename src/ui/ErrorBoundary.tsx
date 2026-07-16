/**
 * Last-resort error boundary: a render error must show a message, never a
 * blank page. Autosaved data stays safe in IndexedDB.
 */
import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error): void {
    console.error('RoomSketcher crashed:', error);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, color: '#ff9d9d', fontFamily: 'sans-serif' }}>
          <h2>Something went wrong</h2>
          <p style={{ margin: '12px 0', color: '#d5dbe7' }}>
            Your work is autosaved locally. Reload the page to continue.
          </p>
          <pre style={{ fontSize: 12, color: '#8a93a6', whiteSpace: 'pre-wrap' }}>
            {this.state.error.message}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 12, padding: '6px 14px' }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
