import { Component, type ReactNode } from "react";
import { ErrorNote } from "./ui";

/** A bug in one screen shows a message instead of an empty page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorNote action={{ label: "Reload the page", run: () => location.reload() }}>Something broke on this screen. Your saved work is safe.</ErrorNote>
      </div>
    );
  }
}
