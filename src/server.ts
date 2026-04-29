import { loadConfig } from './config/env.js';
import { FetchWhatsAppGraphClient } from './clients/whatsappGraphClient.js';
import { buildApp } from './app.js';
import { createPool, closePool } from './db/postgres.js';
import { PostgresMessagingStore } from './db/postgresStore.js';
import { OutboundMessagingService } from './services/outboundMessagingService.js';
import { WebhookIngestService } from './services/webhookIngestService.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config.database.url);
  const store = new PostgresMessagingStore(pool);
  await store.seedDefaultAccount({
    wabaId: config.whatsapp.wabaId,
    phoneNumberId: config.whatsapp.phoneNumberId,
    displayPhoneNumber: config.whatsapp.displayPhoneNumber,
    businessName: config.whatsapp.businessName,
    accessTokenRef: config.whatsapp.accessTokenRef,
    webhookVerifyTokenRef: config.whatsapp.verifyTokenRef,
    appId: null,
    status: config.whatsapp.accountStatus
  });

  const graphClient = new FetchWhatsAppGraphClient({
    graphApiVersion: config.meta.graphApiVersion
  });

  const webhookIngestService = new WebhookIngestService(store);
  const outboundMessagingService = new OutboundMessagingService(store, graphClient, config);
  const app = await buildApp({
    config,
    store,
    webhookIngestService,
    outboundMessagingService
  });

  const shutdown = async (): Promise<void> => {
    await app.close();
    await closePool(pool);
  };

  process.once('SIGINT', () => {
    void shutdown().then(() => {
      process.exit(0);
    });
  });

  process.once('SIGTERM', () => {
    void shutdown().then(() => {
      process.exit(0);
    });
  });

  await app.listen({
    port: config.server.port,
    host: '0.0.0.0'
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

