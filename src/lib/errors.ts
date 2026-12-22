import { Prisma } from "@prisma/client";

type ActionErrorContext = {
  action: string;
  [key: string]: unknown;
};

function firstSafeLine(message: string) {
  const line = message
    .split("\n")
    .map((part) => part.trim())
    .find(Boolean);
  if (!line) return null;
  if (/password|secret|DATABASE_URL|postgres(ql)?:\/\//i.test(line)) return null;
  return line.slice(0, 240);
}

function serializeError(error: unknown) {
  if (error instanceof Error) {
    const code =
      "code" in error && (typeof error.code === "string" || typeof error.code === "number")
        ? error.code
        : undefined;
    return {
      name: error.name,
      message: error.message,
      code,
      stack: error.stack,
    };
  }
  return { message: String(error) };
}

/** Write the real failure to the server log so a generic screen message can be traced. */
export function logActionError(
  action: string,
  error: unknown,
  context?: Record<string, unknown>,
) {
  console.error(`[${action}]`, {
    ...context,
    error: serializeError(error),
  });
}

function publicErrorDetail(error: unknown) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientValidationError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return firstSafeLine(error.message);
  }

  if (error instanceof Error) {
    const message = error.message.trim();
    const looksInternal =
      message.includes("\n") ||
      /prisma|connector|invocation/i.test(message) ||
      message.startsWith("Invalid ");
    if (message && !looksInternal) return message;
    return firstSafeLine(message);
  }

  return null;
}

/**
 * Log the real error, then return a message the signed-in owner can use.
 * Validation errors we threw stay as-is. Driver failures keep the fallback
 * and append the first safe line so the cause is visible on the form.
 */
export function toActionError(
  error: unknown,
  fallback: string,
  context?: ActionErrorContext,
) {
  logActionError(context?.action ?? fallback, error, context);

  if (error instanceof Error) {
    const message = error.message.trim();
    const looksInternal =
      message.includes("\n") ||
      /prisma|connector|invocation/i.test(message) ||
      message.startsWith("Invalid ");
    const isPrisma =
      error instanceof Prisma.PrismaClientKnownRequestError ||
      error instanceof Prisma.PrismaClientUnknownRequestError ||
      error instanceof Prisma.PrismaClientValidationError ||
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError;
    if (message && !looksInternal && !isPrisma) return message;
  }

  const detail = publicErrorDetail(error);
  if (detail && detail !== fallback) return `${fallback} ${detail}`;
  return fallback;
}
