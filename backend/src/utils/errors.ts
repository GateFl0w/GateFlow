// Structured application error formatted as { error: { code, message } }.
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  // Create a typed HTTP error with a machine-readable code.
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = 'AppError';
  }
}

// Serialize any error into the canonical API error envelope.
export function formatErrorResponse(code: string, message: string): {
  error: { code: string; message: string };
} {
  return { error: { code, message } };
}
