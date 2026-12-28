import { z } from 'zod';
import { emailSchema } from '../lib/validation.js';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    WEB_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:5173'),
    JWT_SECRET: z.string().min(32),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    DEMO_DATA: z.stringbool().default(false),
    /** Create the first admin of an empty installation. See the README. */
    INITIAL_ADMIN_EMAIL: z.union([z.literal(''), emailSchema]).default(''),
    INITIAL_ADMIN_PASSWORD: z.union([z.literal(''), z.string().min(12)]).default(''),
    EMAIL_MODE: z.enum(['simulated', 'brevo']).default('simulated'),
    BREVO_API_KEY: z.string().default(''),
    EMAIL_FROM: z.string().default(''),
  })
  .refine((env) => env.EMAIL_MODE !== 'brevo' || (env.BREVO_API_KEY && env.EMAIL_FROM), {
    path: ['EMAIL_MODE'],
    message: 'The brevo mode needs BREVO_API_KEY and EMAIL_FROM',
  });

export type Env = z.infer<typeof envSchema>;

/** Stops the server at startup when a setting is missing. Names the setting, never its value. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Invalid environment settings:\n- ${problems.join('\n- ')}`);
}
