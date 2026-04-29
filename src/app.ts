import Fastify, { type FastifyInstance } from 'fastify';
import rawBody from 'fastify-raw-body';
import { ZodError } from 'zod';
import { AppError } from './domain/errors.js';
import type { AppConfig } from './config/env.js';
import type { MessagingStore } from './domain/store.js';
import type { OutboundMessagingService } from './services/outboundMessagingService.js';
import type { WebhookIngestService } from './services/webhookIngestService.js';
import { registerAutomationRoutes } from './routes/automation.js';
import { registerConversationRoutes } from './routes/conversations.js';
import { registerContactsRoutes } from './routes/contacts.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerMessageRoutes } from './routes/messages.js';
import { registerTemplateRoutes } from './routes/templates.js';
import { registerWebhookRoutes } from './routes/webhooks.js';

export type AppDependencies = Readonly<{
  config: AppConfig;
  store: MessagingStore;
  webhookIngestService: WebhookIngestService;
  outboundMessagingService: OutboundMessagingService;
}>;

export async function buildApp(deps: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: true
  });

  await app.register(rawBody, {
    field: 'rawBody',
    global: true,
    encoding: 'utf8',
    runFirst: true
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      reply.code(400).send({
        error: error.issues[0]?.message ?? 'Invalid request.',
        issues: error.issues
      });
      return;
    }

    if (error instanceof AppError) {
      reply.code(error.statusCode).send({
        error: error.message
      });
      return;
    }

    const statusCode = typeof (error as { statusCode?: unknown }).statusCode === 'number' ? (error as { statusCode: number }).statusCode : 500;
    reply.code(statusCode).send({
      error: error instanceof Error ? error.message : 'Unexpected server error.'
    });
  });

  registerHealthRoutes(app);
  registerWebhookRoutes(app, deps);
  registerContactsRoutes(app, deps);
  registerConversationRoutes(app, deps);
  registerMessageRoutes(app, deps);
  registerTemplateRoutes(app, deps);
  registerAutomationRoutes(app, deps);

  return app;
}

