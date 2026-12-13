type ErrorCode = 'auth-failed' | 'replayed' | 'expired' | 'malformed' | 'version' | 'unknown-type';

export class AfarError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
    this.name = 'AfarError';
  }
}

export function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new AfarError('malformed');
}
