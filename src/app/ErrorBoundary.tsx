import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, ErrorState } from '../components/ui';
import { logPageError } from '../services/error-log';

interface State {
  failed: boolean;
}

/** Catches rendering errors so the user sees a message instead of a blank window. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Renderer error', error, info.componentStack);
    logPageError(error, info.componentStack ?? '');
  }

  override render() {
    if (this.state.failed) {
      return (
        <ErrorState
          message="This page could not be displayed. Your data is safe."
          action={<Button onClick={() => this.setState({ failed: false })}>Try again</Button>}
        />
      );
    }
    return this.props.children;
  }
}
