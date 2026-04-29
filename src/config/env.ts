import { z } from 'zod';

export type AppConfig = Readonly<{
  server: Readonly<{
    port: number;
    nodeEnv: 'development' | 'test' | 'production';
  }>;
  database: Readonly<{
    url: string;
  }>;
  whatsapp: Readonly<{
    verifyToken: string;
    verifyTokenRef: string;
    accessToken: string;
    accessTokenRef: string;
    phoneNumberId: string;
    wabaId: string;
    businessName: string;
    displayPhoneNumber: string | null;
    accountStatus: 'active' | 'disabled' | 'pending';
    appSecret: string | null;
  }>;
  meta: Readonly<{
    graphApiVersion: string;
  }>;
}>;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1),
  WHATSAPP_VERIFY_TOKEN_REF: z.string().min(1).default('env:WHATSAPP_VERIFY_TOKEN'),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1),
  WHATSAPP_ACCESS_TOKEN_REF: z.string().min(1).default('env:WHATSAPP_ACCESS_TOKEN'),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1),
  WHATSAPP_WABA_ID: z.string().min(1),
  WHATSAPP_BUSINESS_NAME: z.string().min(1),
  WHATSAPP_DISPLAY_PHONE_NUMBER: z.string().optional(),
  WHATSAPP_ACCOUNT_STATUS: z.enum(['active', 'disabled', 'pending']).default('active'),
  WHATSAPP_APP_SECRET: z.string().optional(),
  META_GRAPH_API_VERSION: z.string().min(1).default('v21.0')
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);

  return {
    server: {
      port: parsed.PORT,
      nodeEnv: parsed.NODE_ENV
    },
    database: {
      url: parsed.DATABASE_URL
    },
    whatsapp: {
      verifyToken: parsed.WHATSAPP_VERIFY_TOKEN,
      verifyTokenRef: parsed.WHATSAPP_VERIFY_TOKEN_REF,
      accessToken: parsed.WHATSAPP_ACCESS_TOKEN,
      accessTokenRef: parsed.WHATSAPP_ACCESS_TOKEN_REF,
      phoneNumberId: parsed.WHATSAPP_PHONE_NUMBER_ID,
      wabaId: parsed.WHATSAPP_WABA_ID,
      businessName: parsed.WHATSAPP_BUSINESS_NAME,
      displayPhoneNumber: parsed.WHATSAPP_DISPLAY_PHONE_NUMBER?.trim() ? parsed.WHATSAPP_DISPLAY_PHONE_NUMBER : null,
      accountStatus: parsed.WHATSAPP_ACCOUNT_STATUS,
      appSecret: parsed.WHATSAPP_APP_SECRET?.trim() ? parsed.WHATSAPP_APP_SECRET : null
    },
    meta: {
      graphApiVersion: parsed.META_GRAPH_API_VERSION
    }
  };
}

