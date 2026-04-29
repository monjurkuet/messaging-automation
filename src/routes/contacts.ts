import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppRouteDependencies } from './deps.js';
import { NotFoundError } from '../domain/errors.js';

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export function registerContactsRoutes(app: FastifyInstance, deps: Pick<AppRouteDependencies, 'store'>): void {
  app.get('/contacts', async (request) => {
    const query = paginationSchema.parse(request.query);
    const contacts = await deps.store.listContacts(query);
    return {
      data: contacts,
      pagination: query
    };
  });

  app.get('/contacts/:id', async (request) => {
    const params = z.object({ id: z.string().min(1) }).parse(request.params);
    const contact = await deps.store.getContactById(params.id);
    if (!contact) {
      throw new NotFoundError(`Contact ${params.id} was not found.`);
    }

    return contact;
  });
}

