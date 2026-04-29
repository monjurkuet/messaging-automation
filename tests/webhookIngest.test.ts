import { describe, expect, it } from 'vitest';
import { WebhookIngestService } from '../src/services/webhookIngestService.js';
import { MemoryMessagingStore } from './support/memoryStore.js';
import { buildInboundWebhookPayload } from './support/fixtures.js';

describe('WebhookIngestService', () => {
  it('stores raw events once and normalizes inbound messages exactly once', async () => {
    const store = new MemoryMessagingStore();
    const account = await store.seedDefaultAccount({
      wabaId: 'WABA_ID',
      phoneNumberId: 'PHONE_NUMBER_ID',
      displayPhoneNumber: '+1 555 0100',
      businessName: 'Test Business',
      accessTokenRef: 'env:WHATSAPP_ACCESS_TOKEN',
      webhookVerifyTokenRef: 'env:WHATSAPP_VERIFY_TOKEN',
      appId: null,
      status: 'active'
    });

    const service = new WebhookIngestService(store);
    const payload = buildInboundWebhookPayload();
    const rawBody = JSON.stringify(payload);

    const first = await service.ingestWebhookEvent(rawBody, payload);
    const second = await service.ingestWebhookEvent(rawBody, payload);

    expect(first.inserted).toBe(true);
    expect(first.normalizedEventCount).toBe(1);
    expect(second.inserted).toBe(false);
    expect(second.normalizedEventCount).toBe(0);

    const contacts = await store.listContacts({ limit: 10, offset: 0 });
    expect(contacts).toHaveLength(1);

    const conversation = await store.getConversationByContactAndAccount(contacts[0].id, account.id);
    expect(conversation).not.toBeNull();
    expect(conversation?.state).toBe('open');

    const messages = await store.listMessagesByConversation({
      conversationId: conversation!.id,
      limit: 10,
      offset: 0
    });

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      wamid: 'wamid.inbound.1',
      direction: 'inbound',
      messageType: 'text',
      status: 'received',
      textBody: 'hello from whatsapp'
    });

    const webhookEvent = await store.getWebhookEvent(first.record.id);
    expect(webhookEvent?.status).toBe('processed');
  });
});

