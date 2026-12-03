import { Component } from "react";

/** One broken page must not blank the whole app. */
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="m-auto space-y-3 p-6 text-center">
        <p>This page could not be shown.</p>
        <p className="text-faint">{this.state.error.message}</p>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
