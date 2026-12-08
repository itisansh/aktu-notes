import React, { Component } from 'react';
import type { ReactNode } from 'react';

/**
 * Catches native or render errors inside embedded viewer subtrees (PDF, WebView)
 * and renders the caller-provided fallback UI instead of crashing the app.
 */
export default class FallbackErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}
