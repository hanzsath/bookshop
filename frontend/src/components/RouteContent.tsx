import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { isRouteChunkLoadError } from '../lib/route-chunk-error';
import './RouteContent.css';

interface RouteContentProps {
  children: ReactNode;
  routeKey: string;
}

interface RouteContentState {
  error: Error | null;
}

class RouteErrorBoundary extends Component<RouteContentProps, RouteContentState> {
  state: RouteContentState = { error: null };

  static getDerivedStateFromError(error: Error): RouteContentState {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Keep implementation details out of the rendered recovery UI.
  }

  render() {
    const { error } = this.state;
    if (error) {
      const chunkFailure = isRouteChunkLoadError(error);
      return (
        <section className="route-load-error" role="alert" aria-labelledby="route-load-error-title">
          <div className="route-load-error-icon" aria-hidden="true">!</div>
          <h1 id="route-load-error-title">{chunkFailure ? 'This page could not be loaded' : 'This page could not be displayed'}</h1>
          <p>
            {chunkFailure
              ? 'The page file may have changed or the network connection was interrupted.'
              : 'An unexpected problem prevented this page from opening.'}
          </p>
          <p>Reloading may discard unsaved changes. Your current work has not been automatically reloaded.</p>
          <button type="button" className="btn-secondary btn-sm" onClick={() => window.location.reload()}>
            Reload application
          </button>
        </section>
      );
    }

    return (
      <Suspense fallback={<RouteLoadingFallback />}>
        {this.props.children}
      </Suspense>
    );
  }
}

function RouteLoadingFallback() {
  return (
    <div className="route-loading" role="status" aria-live="polite" aria-label="Loading page">
      <span className="sr-only">Loading page…</span>
      <div className="route-loading-heading" aria-hidden="true">
        <span className="route-loading-bar route-loading-title" />
        <span className="route-loading-bar route-loading-description" />
      </div>
      <div className="route-loading-metrics" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => <span className="route-loading-card" key={index} />)}
      </div>
      <div className="route-loading-panels" aria-hidden="true">
        <span className="route-loading-panel" />
        <span className="route-loading-panel" />
      </div>
    </div>
  );
}

export default function RouteContent({ children, routeKey }: RouteContentProps) {
  return <RouteErrorBoundary key={routeKey} routeKey={routeKey}>{children}</RouteErrorBoundary>;
}
