import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppRouteDependencies } from './deps.js';
import { NotFoundError } from '../domain/errors.js';
import { isConversationWindowOpen } from '../domain/window.js';

const testSchema = z.object({
  conversationId: z.string().min(1),
  outboundKind: z.enum(['session_text', 'template']),
  now: z.coerce.date().optional()
});

export function registerAutomationRoutes(app: FastifyInstance, deps: Pick<AppRouteDependencies, 'store'>): void {
  app.post('/automation/rules/test', async (request) => {
    const body = testSchema.parse(request.body);
    const conversation = await deps.store.getConversationById(body.conversationId);
    if (!conversation) {
      throw new NotFoundError(`Conversation ${body.conversationId} was not found.`);
    }

    const now = body.now ?? new Date();
    const windowOpen = isConversationWindowOpen(conversation, now);
    const requiresTemplate = body.outboundKind === 'session_text' && !windowOpen;

    return {
      conversationId: conversation.id,
      outboundKind: body.outboundKind,
      windowOpen,
      requiresTemplate,
      allowed: body.outboundKind === 'template' ? true : windowOpen
    };
  });
}

