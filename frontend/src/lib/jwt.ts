export interface JwtMetadata {
  sub?: string;
  jti?: string;
  username?: string;
  role?: string;
  iat?: number;
  exp?: number;
}

/**
 * Decodifica apenas o payload público de um token JWT para exibição de metadados
 * na interface (ex.: horário de expiração). A validação criptográfica ocorre
 * exclusivamente no servidor.
 */
export function decodeJwtMetadata(token: string): JwtMetadata | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const json = atob(padded);
    return JSON.parse(json) as JwtMetadata;
  } catch {
    return null;
  }
}

export function getJwtRemainingMs(token: string, fallbackExpiresInSeconds: number): number {
  const metadata = decodeJwtMetadata(token);
  if (
    typeof metadata?.exp === 'number'
    && typeof metadata?.iat === 'number'
    && metadata.exp > metadata.iat
  ) {
    return Math.max(0, (metadata.exp - metadata.iat) * 1000);
  }
  return Math.max(0, fallbackExpiresInSeconds * 1000);
}
