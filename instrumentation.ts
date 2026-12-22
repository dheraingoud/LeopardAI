// Reports server errors that no route caught.
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError } = await import("./lib/errors/report.ts");
  await reportError(`server ${context.routePath}`, error);
};
