import React, { Component } from 'react';
import type { ReactNode } from 'react';

/**
 * Catches native/JS errors inside PDF viewer subtrees and renders the provided fallback UI.
 */
export default class PdfErrorBoundary extends Component<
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
