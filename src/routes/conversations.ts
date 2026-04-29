import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppRouteDependencies } from './deps.js';
import { NotFoundError } from '../domain/errors.js';

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export function registerConversationRoutes(app: FastifyInstance, deps: Pick<AppRouteDependencies, 'store'>): void {
  app.get('/conversations', async (request) => {
    const query = paginationSchema.parse(request.query);
    const conversations = await deps.store.listConversations(query);
    return {
      data: conversations,
      pagination: query
    };
  });

  app.get('/conversations/:id', async (request) => {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const conversation = await deps.store.getConversationById(params.id);
    if (!conversation) {
      throw new NotFoundError(`Conversation ${params.id} was not found.`);
    }

    return conversation;
  });

  app.get('/conversations/:id/messages', async (request) => {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const query = paginationSchema.parse(request.query);
    const conversation = await deps.store.getConversationById(params.id);
    if (!conversation) {
      throw new NotFoundError(`Conversation ${params.id} was not found.`);
    }

    const messages = await deps.store.listMessagesByConversation({
      conversationId: conversation.id,
      limit: query.limit,
      offset: query.offset
    });

    return {
      conversationId: conversation.id,
      data: messages,
      pagination: query
    };
  });
}

