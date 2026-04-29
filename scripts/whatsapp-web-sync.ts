import 'dotenv/config';
import { connect } from 'puppeteer-core';
import { readFileSync } from 'node:fs';
import toml from 'toml';
import { createPool, closePool } from '../src/db/postgres.js';
import { PostgresMessagingStore } from '../src/db/postgresStore.js';
import { WhatsAppWebSyncService } from '../src/services/whatsappWebSyncService.js';

type SyncTomlConfig = Readonly<{
  whatsappWebSync?: Readonly<{
    includeArchivedChats?: boolean;
  }>;
}>;

function loadSyncTomlConfig(): SyncTomlConfig {
  const configPath = process.env.WHATSAPP_SYNC_CONFIG_TOML ?? 'config/whatsapp-sync.toml';

  try {
    const content = readFileSync(configPath, 'utf8');
    const parsed = toml.parse(content) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as SyncTomlConfig;
    }

    return {};
  } catch {
    return {};
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required.');
  }

  const browserUrl = process.env.CHROME_REMOTE_DEBUGGING_URL ?? 'http://127.0.0.1:9222';
  const accountPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? 'whatsapp-web-browser';
  const businessName = process.env.WHATSAPP_BUSINESS_NAME ?? 'WhatsApp Web Browser Sync';
  const syncTomlConfig = loadSyncTomlConfig();
  const includeArchivedChats = syncTomlConfig.whatsappWebSync?.includeArchivedChats ?? false;

  const pool = createPool(databaseUrl);
  try {
    const store = new PostgresMessagingStore(pool);
    await store.seedDefaultAccount({
      wabaId: process.env.WHATSAPP_WABA_ID ?? 'browser-sync-waba',
      phoneNumberId: accountPhoneNumberId,
      displayPhoneNumber: process.env.WHATSAPP_DISPLAY_PHONE_NUMBER ?? null,
      businessName,
      accessTokenRef: process.env.WHATSAPP_ACCESS_TOKEN_REF ?? 'browser-sync:access-token',
      webhookVerifyTokenRef: process.env.WHATSAPP_VERIFY_TOKEN_REF ?? 'browser-sync:verify-token',
      appId: process.env.WHATSAPP_APP_ID ?? null,
      status: 'active'
    });

    const syncService = new WhatsAppWebSyncService(store, {
      accountPhoneNumberId,
      includeArchivedChats
    });

    const browser = await connect({
      browserURL: browserUrl,
      defaultViewport: null
    });

    try {
      const pages = await browser.pages();
      const pageSummaries = await Promise.all(pages.map(async (page) => ({ url: page.url(), title: await page.title() })));
      console.log(JSON.stringify({ browserUrl, pages: pageSummaries }, null, 2));
      if (!pageSummaries.some((page) => page.url.includes('web.whatsapp.com'))) {
        console.log('No existing WhatsApp Web tab found; the sync worker will open one in the attached Chrome session.');
      }
      const result = await syncService.sync(browser);
      console.log(JSON.stringify({ ok: true, browserUrl, result }, null, 2));
    } finally {
      await browser.disconnect();
    }
  } finally {
    await closePool(pool);
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        ok: false,
        error: error instanceof Error ? error.message : String(error)
      },
      null,
      2
    )
  );
  process.exitCode = 1;
});
