import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppRouteDependencies } from './deps.js';
import { NotFoundError } from '../domain/errors.js';

const markReadSchema = z.object({
  messageId: z.string().min(1)
});

export function registerMessageRoutes(app: FastifyInstance, deps: Pick<AppRouteDependencies, 'outboundMessagingService' | 'store'>): void {
  app.post('/messages/:id/mark-read', async (request) => {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const message = await deps.store.getMessageById(params.id);
    if (!message) {
      throw new NotFoundError(`Message ${params.id} was not found.`);
    }

    const updated = await deps.outboundMessagingService.markMessageRead(params.id);
    return {
      message: updated
    };
  });

  app.post('/messages/mark-read', async (request) => {
    const body = markReadSchema.parse(request.body);
    const updated = await deps.outboundMessagingService.markMessageRead(body.messageId);
    return {
      message: updated
    };
  });
}

