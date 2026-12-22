import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL || 'file:./dev.db',
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'agrinex_session',
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 24),
  sessionRememberTtlDays: Number(process.env.SESSION_REMEMBER_TTL_DAYS || 14),
  policyVersion: process.env.POLICY_VERSION || '2026.1',
  deliveryMode: process.env.DELIVERY_MODE || 'dev_outbox',
  openMeteoApiKey: process.env.OPEN_METEO_API_KEY || '',
  weatherCacheTtlSeconds: Number(process.env.WEATHER_CACHE_TTL_SECONDS || 1800),
};
