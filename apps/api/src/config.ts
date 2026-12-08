import { z } from 'zod';

declare const __APP_VERSION__: string | undefined;

/** Build paytida esbuild `define` orqali (package versiyasi + git sha). */
export const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    APP_URL: z.url().default('http://localhost:5173'),
    DATABASE_URL: z
      .string()
      .regex(/^mysql:\/\//, 'DATABASE_URL mysql:// bilan boshlanishi kerak')
      .optional(),
    /** Swagger /api/docs. B04 da ADMIN roli bilan himoyalanadi; hozircha productionda o'chiq. */
    DOCS_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    /** Proxy (Passenger/Apache) ortida — X-Forwarded-For ishonchli. */
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'productionda majburiy' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Muhit o'zgaruvchilari noto'g'ri:\n${lines.join('\n')}`);
  }
  return parsed.data;
}
