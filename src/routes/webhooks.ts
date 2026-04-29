import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppRouteDependencies } from './deps.js';
import { verifyWebhookSignature } from '../lib/webhookSignature.js';

const verifyQuerySchema = z.object({
  'hub.mode': z.string().optional(),
  'hub.verify_token': z.string().optional(),
  'hub.challenge': z.string().optional()
});

function getHeaderValue(header: string | string[] | undefined): string | undefined {
  if (Array.isArray(header)) {
    return header[0];
  }

  return header;
}

function extractRawBody(request: FastifyRequest): string {
  const rawBody = (request as FastifyRequest & { rawBody?: string | Buffer }).rawBody;
  if (typeof rawBody === 'string') {
    return rawBody;
  }

  if (Buffer.isBuffer(rawBody)) {
    return rawBody.toString('utf8');
  }

  return '';
}

function verifyWebhookRequest(req: FastifyRequest, config: AppRouteDependencies['config']): void {
  if (!config.whatsapp.appSecret) {
    return;
  }

  const rawBody = extractRawBody(req);
  verifyWebhookSignature(rawBody, getHeaderValue(req.headers['x-hub-signature-256']), config.whatsapp.appSecret);
}

export function registerWebhookRoutes(app: FastifyInstance, deps: AppRouteDependencies): void {
  app.get('/webhooks/whatsapp', async (request, reply) => {
    const query = verifyQuerySchema.parse(request.query);
    if (query['hub.mode'] !== 'subscribe') {
      reply.code(400);
      return {
        error: 'Webhook verification requires hub.mode=subscribe.'
      };
    }

    if (query['hub.verify_token'] !== deps.config.whatsapp.verifyToken) {
      reply.code(403);
      return {
        error: 'Webhook verification token mismatch.'
      };
    }

    reply.type('text/plain');
    return query['hub.challenge'] ?? '';
  });

  app.post('/webhooks/whatsapp', async (request) => {
    verifyWebhookRequest(request, deps.config);

    const rawBody = extractRawBody(request);
    const result = await deps.webhookIngestService.ingestWebhookEvent(rawBody, request.body);

    return {
      ok: true,
      webhookEventId: result.record.id,
      inserted: result.inserted,
      normalizedEventCount: result.normalizedEventCount
    };
  });
}

