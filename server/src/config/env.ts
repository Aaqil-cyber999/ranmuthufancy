// Fail-fast environment validation. The server should refuse to boot with
// missing or default secrets instead of crashing mid-request.
const REQUIRED = ['DATABASE_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET'];

const KNOWN_WEAK_SECRETS = [
  'pos-system-jwt-secret-key-2024-production',
  'pos-system-refresh-secret-key-2024-production',
];

// Explicit test-mode flag. Rate limits must never be weakened merely because
// NODE_ENV=test; only an explicit VITEST=true (set by the test runner) may.
export function isTest(): boolean {
  return process.env.VITEST === 'true';
}

export function validateEnv() {
  const isProduction = process.env.NODE_ENV === 'production';

  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  if (isProduction && !process.env.CORS_ORIGINS?.trim()) {
    throw new Error('CORS_ORIGINS must be set in production.');
  }

  for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    const value = process.env[key] || '';
    if (KNOWN_WEAK_SECRETS.includes(value)) {
      if (isProduction) {
        // A known-published secret must never boot a production server.
        throw new Error(
          `${key} is a known/default value. Set a new strong random secret (see server/.env.example).`
        );
      }
      // eslint-disable-next-line no-console
      console.warn(
        `[ENV] WARNING: ${key} is a known/default value published in the repository. ` +
          'Rotate it immediately (see server/.env.example).'
      );
    }
    if (value.length < 32) {
      // eslint-disable-next-line no-console
      console.warn(`[ENV] WARNING: ${key} is shorter than 32 characters. Use a long random value in production.`);
    }
  }
}

export function getAllowedOrigins(): string[] {
  const envOrigins = process.env.CORS_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) || [];
  if (envOrigins.length > 0) return envOrigins;
  if (process.env.NODE_ENV === 'production') {
    // Never default to a placeholder domain in production — fail loudly instead.
    throw new Error('CORS_ORIGINS must be set in production.');
  }
  return ['http://localhost:3000', 'http://localhost:5173'];
}
