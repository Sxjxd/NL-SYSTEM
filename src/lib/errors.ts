import { Prisma } from "@prisma/client";

/** Show validation errors we threw. Hide driver and query failures. */
export function toActionError(error: unknown, fallback: string) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Prisma.PrismaClientValidationError ||
    error instanceof Prisma.PrismaClientInitializationError ||
    error instanceof Prisma.PrismaClientRustPanicError
  ) {
    return fallback;
  }

  if (error instanceof Error) {
    const message = error.message.trim();
    const looksInternal =
      message.includes("\n") ||
      /prisma|connector|invocation/i.test(message) ||
      message.startsWith("Invalid ");
    if (message && !looksInternal) return message;
  }

  return fallback;
}
