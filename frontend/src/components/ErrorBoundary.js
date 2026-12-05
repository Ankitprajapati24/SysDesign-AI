import React from 'react';
import { reportCrash } from '../utils/telemetry';

// Catches crashes while drawing the page, so the user sees a friendly screen
// instead of a blank one. The crash is reported automatically.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    reportCrash(error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash-screen" role="alert">
        <h1>Something went wrong</h1>
        <p>ArcFlow hit an unexpected error. It has been reported to the team automatically.</p>
        <p>Your projects are saved. Reloading the page usually fixes this.</p>
        <button className="settings-primary-btn" onClick={() => window.location.reload()}>Reload ArcFlow</button>
      </div>
    );
  }
}
