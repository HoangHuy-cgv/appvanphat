import { Component, type ReactNode } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router";

import { reportClientError } from "./client-error.ts";

export function reloadPage(): void {
  window.location.reload();
}

export function ClientErrorFallback({
  onRetry,
}: {
  onRetry?: () => void;
}): ReactNode {
  return (
    <main
      data-testid="error-fallback"
      style={{
        margin: "0 auto",
        maxWidth: "560px",
        padding: "64px 24px",
        textAlign: "center",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <h1 style={{ fontSize: "20px", marginBottom: "12px" }}>
        Đã xảy ra sự cố
      </h1>
      <p style={{ marginBottom: "24px" }}>
        Ứng dụng gặp lỗi bất ngờ nên không hiển thị được trang này. Anh/Chị bấm
        Tải lại để tiếp tục làm việc, không mất dữ liệu đã lưu.
      </p>
      <button
        type="button"
        data-testid="error-fallback-reload"
        style={{
          minHeight: "44px",
          padding: "0 24px",
          fontSize: "16px",
          cursor: "pointer",
        }}
        onClick={() => {
          if (onRetry) {
            onRetry();
            return;
          }
          reloadPage();
        }}
      >
        Tải lại trang
      </button>
    </main>
  );
}

export class RouteErrorFallback extends Component<{ error: unknown }> {
  override componentDidMount(): void {
    const error = this.props.error;
    if (isRouteErrorResponse(error) && error.status < 500) return;
    const [message, stack] =
      error instanceof Error
        ? [error.message, error.stack]
        : [String(error), undefined];
    void reportClientError({
      message,
      ...(stack === undefined ? {} : { stack }),
      ...(typeof window === "undefined"
        ? {}
        : { path: window.location.pathname }),
    });
  }

  override render(): ReactNode {
    return <ClientErrorFallback />;
  }
}

export function RouteErrorElement(): ReactNode {
  return <RouteErrorFallback error={useRouteError()} />;
}

type ErrorBoundaryProps = {
  children: ReactNode;
  onError?: (error: unknown, componentStack: string) => void;
};

type ErrorBoundaryState = {
  hasError: boolean;
};

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(_error: Error): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(
    error: unknown,
    info: { componentStack?: string },
  ): void {
    const componentStack = info.componentStack ?? "";
    if (this.props.onError) {
      this.props.onError(error, componentStack);
      return;
    }
    const [message, stack] =
      error instanceof Error
        ? [error.message, error.stack]
        : [String(error), undefined];
    void reportClientError({
      message,
      ...(stack === undefined ? {} : { stack }),
      ...(typeof window === "undefined"
        ? {}
        : { path: window.location.pathname }),
    });
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return <ClientErrorFallback />;
    }
    return this.props.children;
  }
}
