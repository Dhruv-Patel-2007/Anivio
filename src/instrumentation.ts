import type { Instrumentation } from "next";
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.NEXT_PHASE !== "phase-production-build"
    ) {
      const { check } = await import("../scripts/environment.mjs");
      check(process.env);
    }
    if (process.env.SENTRY_DSN) {
      const Sentry = await import("@sentry/node");
      Sentry.init({
        dsn: process.env.SENTRY_DSN,
        defaultIntegrations: false,
        beforeSend(event) {
          delete event.user;
          delete event.request;
          delete event.extra;
          delete event.breadcrumbs;
          delete event.contexts;
          return event;
        },
      });
    }
  }
}
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _,
  context,
) => {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.SENTRY_DSN) {
    const Sentry = await import("@sentry/node");
    Sentry.captureMessage("Unhandled Anivio request error", {
      level: "error",
      tags: {
        route: context.routePath,
        kind: context.routeType,
        digest: (error as { digest?: string })?.digest || "unknown",
      },
    });
    await Sentry.flush(1500);
  }
};
