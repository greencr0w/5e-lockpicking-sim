import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

/**
 * Catches a screen that throws while drawing, so one bad save or a bug shows a
 * message and a way back instead of a blank page. Keyed by route in App, so
 * moving to another page tries again.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; backLabel: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen failed to draw', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="screen screen--library">
        <div className="library">
          <p className="banner banner--error" role="alert">
            Something went wrong drawing this page: {this.state.error.message || 'unknown error'}. Your saved work is still on this device.
          </p>
          <div className="btn-row">
            <a className="btn" href="#/">
              {this.props.backLabel}
            </a>
            <button className="btn" onClick={() => this.setState({ error: null })}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }
}
