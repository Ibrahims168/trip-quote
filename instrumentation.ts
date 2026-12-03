import type { Instrumentation } from "next";

/**
 * Central capture for every unhandled server error (pages, server actions,
 * route handlers, middleware). Logged as redacted structured JSON so a log
 * drain or monitoring tool (e.g. Sentry, Better Stack, Datadog) can alert
 * on it. Users see a friendly error page with a reference code (digest).
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const { log } = await import("@/lib/logger");
  const e = err as Error & { digest?: string };
  log.error("request failed", {
    error: e,
    digest: e.digest,
    method: request.method,
    path: request.path,
    route: context.routePath,
    kind: context.routeType,
    render: context.renderSource,
  });
};
