import { randomBytes, timingSafeEqual } from 'node:crypto';

export const TOKEN_HEADER = 'x-coop-token';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Generates a 256-bit random per-run token (hex). */
export function generateRunToken(): string {
  return randomBytes(32).toString('hex');
}

/**
 * Checks the HTTP `Host` header against loopback addresses only (prevents DNS rebinding,
 * main plan §12). When `boundPort` is provided and positive, a port suffix must match it.
 */
export function isAllowedHost(hostHeader: string | undefined, boundPort?: number): boolean {
  if (!hostHeader) return false;
  const trimmed = hostHeader.trim().toLowerCase();
  const match = /^(\[::1\]|[^:]+)(?::(\d+))?$/.exec(trimmed);
  if (!match) return false;
  const host = match[1] as string;
  const port = match[2];
  if (!LOCAL_HOSTS.has(host)) return false;
  if (port !== undefined && boundPort && boundPort > 0 && Number(port) !== boundPort) {
    return false;
  }
  return true;
}

/**
 * Checks the `Origin` header when present: only `http://` loopback origins (matching `boundPort`
 * when known) are allowed. Requests without an `Origin` header pass (same-origin GET / CLI tools).
 */
export function isAllowedOrigin(originHeader: string | undefined, boundPort?: number): boolean {
  if (originHeader === undefined) return true;
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:') return false;
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  if (boundPort && boundPort > 0 && parsed.port !== String(boundPort)) return false;
  return true;
}

/** Whether an HTTP method mutates state and therefore requires the per-run token. */
export function isMutatingMethod(method: string): boolean {
  return MUTATING_METHODS.has(method.toUpperCase());
}

/** Extracts the token from `x-coop-token` or `Authorization: Bearer <token>`. */
export function extractToken(
  headers: Record<string, string | string[] | undefined>,
): string | null {
  const direct = headers[TOKEN_HEADER];
  if (typeof direct === 'string' && direct.trim() !== '') return direct.trim();
  const auth = headers['authorization'];
  if (typeof auth === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

/** Constant-time comparison of the request token against the server's per-run token. */
export function isValidToken(candidate: string | null | undefined, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
