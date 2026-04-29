import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppRouteDependencies } from './deps.js';
import type { JsonArray } from '../domain/types.js';

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

const templateUpsertSchema = z.object({
  name: z.string().min(1),
  languageCode: z.string().min(1),
  category: z.string().min(1).optional().nullable(),
  status: z.enum(['approved', 'rejected', 'pending', 'disabled']).default('approved'),
  components: z.array(z.unknown()).default([]),
  lastSyncedAt: z.coerce.date().optional().nullable()
});

export function registerTemplateRoutes(app: FastifyInstance, deps: Pick<AppRouteDependencies, 'store'>): void {
  app.get('/templates', async (request) => {
    const query = paginationSchema.parse(request.query);
    const templates = await deps.store.listTemplates(query);
    return {
      data: templates,
      pagination: query
    };
  });

  app.post('/templates', async (request) => {
    const body = templateUpsertSchema.parse(request.body);
    const template = await deps.store.upsertTemplate({
      name: body.name,
      languageCode: body.languageCode,
      category: body.category ?? null,
      status: body.status,
      components: body.components as JsonArray,
      lastSyncedAt: body.lastSyncedAt ?? null
    });
    return {
      template
    };
  });
}
