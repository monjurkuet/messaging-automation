import type { AppConfig } from '../../src/config/env.js';

export function createTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const base: AppConfig = {
    server: {
      port: 3000,
      nodeEnv: 'test'
    },
    database: {
      url: 'postgres://localhost/test'
    },
    whatsapp: {
      verifyToken: 'verify-token',
      verifyTokenRef: 'env:WHATSAPP_VERIFY_TOKEN',
      accessToken: 'access-token',
      accessTokenRef: 'env:WHATSAPP_ACCESS_TOKEN',
      phoneNumberId: 'PHONE_NUMBER_ID',
      wabaId: 'WABA_ID',
      businessName: 'Test Business',
      displayPhoneNumber: '+1 555 0100',
      accountStatus: 'active',
      appSecret: null
    },
    meta: {
      graphApiVersion: 'v21.0'
    }
  };

  return {
    ...base,
    ...overrides,
    server: {
      ...base.server,
      ...overrides.server
    },
    database: {
      ...base.database,
      ...overrides.database
    },
    whatsapp: {
      ...base.whatsapp,
      ...overrides.whatsapp
    },
    meta: {
      ...base.meta,
      ...overrides.meta
    }
  };
}

