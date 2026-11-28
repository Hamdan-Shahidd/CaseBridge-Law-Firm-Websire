import { z } from 'zod';

/** An origin as a browser sends it: scheme, host and optional port, with no path or trailing slash. */
const originSchema = z
  .string()
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    message: 'each origin must look like https://www.example.com (no path or trailing slash)',
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  CORS_ORIGINS: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(originSchema).min(1)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /** Contact-form submissions allowed per IP each hour. */
  ENQUIRY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),

  /** Changes a visitor may make to bookings per IP every 15 minutes. */
  BOOKING_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  /** Sends reminders and expires holds every 5 minutes. */
  JOBS_ENABLED: z.stringbool().default(true),
  /** Lets an outside scheduler call POST /internal/jobs/run. Unset: the address does not exist. */
  JOBS_SECRET: z
    .union([
      z.literal('').transform(() => undefined),
      z.string().min(32, 'must be at least 32 characters'),
    ])
    .optional(),

  /** Base URL of the web app, used in email links. */
  APP_URL: originSchema.default('http://localhost:5173'),
  /** Signs access tokens. Generate with: node -e "console.log(crypto.randomBytes(48).toString('base64url'))" */
  JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
  /** bcrypt cost. 12 in production; tests use 4 to stay fast. */
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  SMTP_HOST: z.string().min(1).default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().min(3).default('CaseBridge <no-reply@casebridge.test>'),
  /** Retries unsent email every minute. Off in tests. */
  EMAIL_WORKER_ENABLED: z.stringbool().default(true),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // API_PORT wins over PORT, because tools set PORT for the web app they are previewing and that
  // must not move the API. Hosts such as Render set only PORT.
  const result = envSchema.safeParse({ ...source, PORT: source.API_PORT || source.PORT });

  if (!result.success) {
    // Name the variables but never print their values, which may be secrets.
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables (see server/.env.example):\n${problems}`);
  }

  return result.data;
}
