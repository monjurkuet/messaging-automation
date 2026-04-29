import type { AppConfig } from '../config/env.js';
import type { MessagingStore } from '../domain/store.js';
import type { OutboundMessagingService } from '../services/outboundMessagingService.js';
import type { WebhookIngestService } from '../services/webhookIngestService.js';

export type AppRouteDependencies = Readonly<{
  config: AppConfig;
  store: MessagingStore;
  webhookIngestService: WebhookIngestService;
  outboundMessagingService: OutboundMessagingService;
}>;

