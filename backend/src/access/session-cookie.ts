export const SESSION_COOKIE_NAME = 'cuidar_session';
export const SESSION_COOKIE_PATH = '/api/v1/auth';

export function buildSessionCookieHeader(
  token: string,
  maxAgeSeconds: number,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    `Path=${SESSION_COOKIE_PATH}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(env: NodeJS.ProcessEnv = process.env): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    `Path=${SESSION_COOKIE_PATH}`,
    'Max-Age=0',
  ];
  if (env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function extractSessionCookie(cookieHeader?: string): string | null {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  for (const rawPair of cookieHeader.split(';')) {
    const separatorIndex = rawPair.indexOf('=');
    if (separatorIndex === -1) continue;
    const key = rawPair.slice(0, separatorIndex).trim();
    if (key !== SESSION_COOKIE_NAME) continue;
    const value = rawPair.slice(separatorIndex + 1).trim();
    return value || null;
  }
  return null;
}
