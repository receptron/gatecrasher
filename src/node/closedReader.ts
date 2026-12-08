const CLOSED_READER_CODES = new Set(["EPIPE", "ERR_STREAM_DESTROYED"]);

export const isClosedReaderError = (error: unknown): boolean =>
  error instanceof Error && "code" in error && typeof error.code === "string" && CLOSED_READER_CODES.has(error.code);
