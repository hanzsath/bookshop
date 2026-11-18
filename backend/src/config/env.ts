import { z } from 'zod';

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  TURNSTILE_SECRET_KEY: z.string().min(1),
  BIND_HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  AUTOMATION_API_TOKEN: z.string().min(32).optional(),
});

export const env = EnvSchema.parse(process.env);
