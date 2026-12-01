export const JWT_ALGORITHM = 'HS256' as const;
export const JWT_ISSUER = 'cuidar-fisio-api';
export const JWT_AUDIENCE = 'cuidar-fisio-web';
export const DEFAULT_JWT_EXPIRES_IN_SECONDS = 900;
export const MIN_JWT_SECRET_BYTES = 32;

const DEV_FALLBACK_JWT_SECRET = 'cuidar-demo-jwt-secret-local-nao-usar-em-producao-32bytes';
const USERNAME_PATTERN = /^[a-z0-9._-]{3,64}$/;

export function getJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.JWT_SECRET?.trim();
  if (configured) {
    if (Buffer.byteLength(configured, 'utf8') < MIN_JWT_SECRET_BYTES) {
      throw new Error(`JWT_SECRET deve ter pelo menos ${MIN_JWT_SECRET_BYTES} bytes.`);
    }
    return configured;
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET é obrigatório em produção.');
  }

  return DEV_FALLBACK_JWT_SECRET;
}

export function getJwtExpiresInSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.JWT_EXPIRES_IN?.trim();
  if (!raw) return DEFAULT_JWT_EXPIRES_IN_SECONDS;
  if (!/^\d+$/.test(raw)) {
    throw new Error('JWT_EXPIRES_IN deve ser um inteiro positivo em segundos.');
  }
  const value = Number(raw);
  if (value < 60 || value > 86400) {
    throw new Error('JWT_EXPIRES_IN deve estar entre 60 e 86400 segundos.');
  }
  return value;
}

export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(normalized)) return null;
  return normalized;
}
