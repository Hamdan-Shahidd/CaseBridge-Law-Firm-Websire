import { z } from 'zod';

/** An origin as a browser sends it: scheme, host and optional port, with no path or trailing slash. */
const originSchema = z
  .string()
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, {
    message: 'each origin must look like https://www.example.com (no path or trailing slash)',
  });

/** A secret of at least 32 characters, or nothing at all (an empty value counts as unset). */
const secretOrUnset = z
  .union([
    z.literal('').transform(() => undefined),
    z.string().min(32, 'must be at least 32 characters'),
  ])
  .optional();

/** An optional value: empty counts as unset. */
const textOrUnset = z
  .union([z.literal('').transform(() => undefined), z.string().trim().min(1)])
  .optional();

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
  /** Messages one address (a whole office, perhaps) may send in 15 minutes. Each sends email. */
  MESSAGE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /** Contact-form submissions allowed per IP each hour. */
  ENQUIRY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),

  /** Changes a visitor may make to bookings per IP every 15 minutes. */
  BOOKING_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  /** Chat messages one address may send in 10 minutes. Each one can cost a model call. */
  CHAT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  /** Chat messages answered by the model in a day, for the whole firm. Protects a free quota. */
  CHAT_DAILY_LIMIT: z.coerce.number().int().positive().default(300),
  /** Where the AI service runs. Unset: the chat offers a booking and "Ask a person" only. */
  AI_SERVICE_URL: z
    .union([z.literal('').transform(() => undefined), z.url({ protocol: /^https?$/ })])
    .optional(),
  /** Express proves itself to the AI service with this. Generate like JWT_ACCESS_SECRET. */
  AI_SERVICE_TOKEN: secretOrUnset,
  /** The AI service proves itself to /internal/* with this. It is a different secret. */
  INTERNAL_API_TOKEN: secretOrUnset,
  /** A free host's AI service may take a minute to wake up. */
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(60_000),
  /**
   * n8n automations. Unset: nothing is sent to n8n and the built-in behaviour is unchanged.
   * The base address of n8n, for example https://n8n.example.com (no path or trailing slash).
   */
  N8N_WEBHOOK_BASE_URL: z
    .union([z.literal('').transform(() => undefined), originSchema])
    .optional(),
  /** The address n8n uses to reach this API, if not API_PUBLIC_URL (for example from Docker). */
  N8N_API_BASE_URL: z.union([z.literal('').transform(() => undefined), originSchema]).optional(),
  /** This API proves itself to n8n's webhooks with this. */
  N8N_WEBHOOK_TOKEN: secretOrUnset,
  /** n8n proves itself to /internal/automation/* with this. A different secret. */
  N8N_API_TOKEN: secretOrUnset,
  /** n8n sends the 24-hour and 2-hour reminders; the built-in 24-hour email is then switched off. */
  N8N_REMINDERS: z.stringbool().default(true),
  /** Where n8n sends new-enquiry and booking notices. Empty: the firm's email in settings. */
  AUTOMATION_NOTIFY_EMAIL: z
    .union([z.literal('').transform(() => undefined), z.email()])
    .optional(),
  /** The lawyer's WhatsApp number, with country code. Empty: no WhatsApp notices are queued. */
  AUTOMATION_WHATSAPP_TO: z
    .union([z.literal('').transform(() => undefined), z.string().regex(/^\+?[0-9]{8,15}$/)])
    .optional(),

  /**
   * The "identity validation" token of the Chatwoot website inbox (Settings, Configuration). It
   * signs who a signed-in visitor is. A secret: server only. Empty: visitors stay anonymous in the chat.
   */
  CHATWOOT_IDENTITY_KEY: z
    .union([
      z.literal('').transform(() => undefined),
      z.string().min(16, 'must be at least 16 characters'),
    ])
    .optional(),

  /**
   * WAHA, the WhatsApp HTTP API (https://waha.devlike.pro). Unset: WhatsApp is off and the page says
   * so. Its address as this API reaches it, with no path or trailing slash.
   */
  WAHA_URL: z.union([z.literal('').transform(() => undefined), originSchema]).optional(),
  /** Sent to WAHA as X-Api-Key. A secret: server only. The same value is WAHA's WAHA_API_KEY. */
  WAHA_API_KEY: secretOrUnset,
  /** The WAHA session that holds the firm's number. */
  WAHA_SESSION: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,40}$/)
    .default('default'),
  /** Where WAHA posts incoming messages, as WAHA reaches it. Empty: API_PUBLIC_URL + the webhook path. */
  WAHA_WEBHOOK_URL: z.union([z.literal('').transform(() => undefined), z.url()]).optional(),
  /** WAHA signs every webhook with it (HMAC SHA-512). A secret, different from the API key. */
  WAHA_WEBHOOK_HMAC_KEY: secretOrUnset,

  /** Safepay (online payments). Leave the keys empty to use only the demo switch in settings. */
  SAFEPAY_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),
  SAFEPAY_API_KEY: textOrUnset,
  SAFEPAY_SECRET_KEY: textOrUnset,
  SAFEPAY_WEBHOOK_SECRET: textOrUnset,
  /** Sends reminders and expires holds every 5 minutes. */
  JOBS_ENABLED: z.stringbool().default(true),
  /** Lets an outside scheduler call POST /internal/jobs/run. Unset: the address does not exist. */
  JOBS_SECRET: z
    .union([
      z.literal('').transform(() => undefined),
      z.string().min(32, 'must be at least 32 characters'),
    ])
    .optional(),

  /** Where uploaded documents are kept: this disk (development) or an S3-compatible store. */
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  /** Folder for the local store, relative to server/. */
  STORAGE_DIR: z.string().min(1).default('.storage'),
  /** The API's own public address, used in local download links. */
  API_PUBLIC_URL: z.union([z.literal('').transform(() => undefined), originSchema]).optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  /** Base URL of the web app, used in email links. */
  APP_URL: originSchema.default('http://localhost:5173'),
  /** Signs access tokens. Generate with: node -e "console.log(crypto.randomBytes(48).toString('base64url'))" */
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'must be at least 32 characters')
    // The value in .env.example is public, so anyone could sign tokens with it.
    .refine((value) => !/change-me/i.test(value), 'replace the example value with a random one'),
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

const S3_SETTINGS = [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

const SAFEPAY_KEYS = ['SAFEPAY_API_KEY', 'SAFEPAY_SECRET_KEY', 'SAFEPAY_WEBHOOK_SECRET'] as const;

const checkedSchema = envSchema.superRefine((env, context) => {
  // Half a set would take money without being able to hear that it arrived.
  if (SAFEPAY_KEYS.some((name) => env[name])) {
    for (const name of SAFEPAY_KEYS) {
      if (!env[name]) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'set all three Safepay values or none',
        });
      }
    }
  }
  if (env.AI_SERVICE_URL) {
    for (const name of ['AI_SERVICE_TOKEN', 'INTERNAL_API_TOKEN'] as const) {
      if (!env[name]) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'needed when AI_SERVICE_URL is set',
        });
      }
    }
    if (env.AI_SERVICE_TOKEN && env.AI_SERVICE_TOKEN === env.INTERNAL_API_TOKEN) {
      context.addIssue({
        code: 'custom',
        path: ['INTERNAL_API_TOKEN'],
        message: 'must differ from AI_SERVICE_TOKEN',
      });
    }
  }
  if (env.WAHA_URL) {
    for (const name of ['WAHA_API_KEY', 'WAHA_WEBHOOK_HMAC_KEY'] as const) {
      if (!env[name]) {
        context.addIssue({ code: 'custom', path: [name], message: 'needed when WAHA_URL is set' });
      }
    }
    if (env.WAHA_API_KEY && env.WAHA_API_KEY === env.WAHA_WEBHOOK_HMAC_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['WAHA_WEBHOOK_HMAC_KEY'],
        message: 'must differ from WAHA_API_KEY',
      });
    }
  }
  if (env.N8N_WEBHOOK_BASE_URL) {
    for (const name of ['N8N_WEBHOOK_TOKEN', 'N8N_API_TOKEN'] as const) {
      if (!env[name]) {
        context.addIssue({
          code: 'custom',
          path: [name],
          message: 'needed when N8N_WEBHOOK_BASE_URL is set',
        });
      }
    }
    if (env.N8N_WEBHOOK_TOKEN && env.N8N_WEBHOOK_TOKEN === env.N8N_API_TOKEN) {
      context.addIssue({
        code: 'custom',
        path: ['N8N_API_TOKEN'],
        message: 'must differ from N8N_WEBHOOK_TOKEN',
      });
    }
  }
  if (env.STORAGE_DRIVER !== 's3') return;
  for (const name of S3_SETTINGS) {
    if (!env[name]) {
      context.addIssue({ code: 'custom', path: [name], message: 'needed when STORAGE_DRIVER=s3' });
    }
  }
});

export type Env = Omit<z.infer<typeof envSchema>, 'API_PUBLIC_URL'> & { API_PUBLIC_URL: string };

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  // API_PORT wins over PORT, because tools set PORT for the web app they are previewing and that
  // must not move the API. Hosts such as Render set only PORT.
  const result = checkedSchema.safeParse({ ...source, PORT: source.API_PORT || source.PORT });

  if (!result.success) {
    // Name the variables but never print their values, which may be secrets.
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment variables (see server/.env.example):\n${problems}`);
  }

  const { data } = result;
  return { ...data, API_PUBLIC_URL: data.API_PUBLIC_URL ?? `http://localhost:${data.PORT}` };
}
