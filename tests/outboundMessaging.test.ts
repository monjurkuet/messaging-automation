import { describe, expect, it, vi } from 'vitest';
import type { WhatsAppGraphClient } from '../src/clients/whatsappGraphClient.js';
import { ConversationWindowClosedError } from '../src/domain/errors.js';
import { OutboundMessagingService } from '../src/services/outboundMessagingService.js';
import { MemoryMessagingStore } from './support/memoryStore.js';
import { createTestConfig } from './support/testConfig.js';

function createGraphClient() {
  return {
    sendText: vi.fn().mockResolvedValue({
      messages: [{ id: 'wamid.outbound.text.1' }],
      raw: {
        messages: [{ id: 'wamid.outbound.text.1' }]
      }
    }),
    sendTemplate: vi.fn().mockResolvedValue({
      messages: [{ id: 'wamid.outbound.template.1' }],
      raw: {
        messages: [{ id: 'wamid.outbound.template.1' }]
      }
    }),
    markAsRead: vi.fn().mockResolvedValue({
      messages: [{ id: 'wamid.read.1' }],
      raw: {
        messages: [{ id: 'wamid.read.1' }]
      }
    })
  };
}

async function buildFixture(windowOpenedAt: Date) {
  const store = new MemoryMessagingStore();
  const config = createTestConfig();
  const graphClient = createGraphClient() as WhatsAppGraphClient;

  await store.seedDefaultAccount({
    wabaId: config.whatsapp.wabaId,
    phoneNumberId: config.whatsapp.phoneNumberId,
    displayPhoneNumber: config.whatsapp.displayPhoneNumber,
    businessName: config.whatsapp.businessName,
    accessTokenRef: config.whatsapp.accessTokenRef,
    webhookVerifyTokenRef: config.whatsapp.verifyTokenRef,
    appId: null,
    status: 'active'
  });

  const contact = await store.upsertContact({
    waId: '15550001111',
    profileName: 'Ada Lovelace',
    seenAt: windowOpenedAt,
    metadata: {
      source: 'test'
    }
  });

  const account = await store.getAccountByPhoneNumberId(config.whatsapp.phoneNumberId);
  if (!account) {
    throw new Error('Account seed failed.');
  }

  const conversation = await store.upsertConversationForInbound({
    contactId: contact.id,
    whatsappAccountId: account.id,
    inboundAt: windowOpenedAt
  });

  const service = new OutboundMessagingService(store, graphClient, config);
  return { store, config, graphClient, conversation, contact, service };
}

describe('OutboundMessagingService', () => {
  it('sends free-form text while the conversation window is open', async () => {
    const windowOpenedAt = new Date(Date.now() - 60 * 60 * 1000);
    const { service, graphClient, store, conversation } = await buildFixture(windowOpenedAt);

    const result = await service.sendText(conversation.id, {
      body: 'Hello back!'
    });

    expect(graphClient.sendText).toHaveBeenCalledTimes(1);
    expect(result.message).toMatchObject({
      wamid: 'wamid.outbound.text.1',
      direction: 'outbound',
      messageType: 'text',
      status: 'accepted',
      textBody: 'Hello back!'
    });

    const storedMessage = await store.getMessageByWamid('wamid.outbound.text.1');
    expect(storedMessage).not.toBeNull();
    expect(result.conversation.lastOutboundMessageAt).not.toBeNull();
  });

  it('rejects free-form text outside the 24-hour window', async () => {
    const windowOpenedAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const { service, conversation } = await buildFixture(windowOpenedAt);

    await expect(
      service.sendText(conversation.id, {
        body: 'This should require a template'
      })
    ).rejects.toBeInstanceOf(ConversationWindowClosedError);
  });

  it('sends approved templates outside the window', async () => {
    const windowOpenedAt = new Date(Date.now() - 25 * 60 * 60 * 1000);
    const { service, graphClient, store, conversation } = await buildFixture(windowOpenedAt);

    await store.upsertTemplate({
      name: 'welcome_back',
      languageCode: 'en_US',
      category: 'utility',
      status: 'approved',
      components: []
    });

    const result = await service.sendTemplate(conversation.id, {
      name: 'welcome_back',
      languageCode: 'en_US'
    });

    expect(graphClient.sendTemplate).toHaveBeenCalledTimes(1);
    expect(result.message).toMatchObject({
      wamid: 'wamid.outbound.template.1',
      direction: 'outbound',
      messageType: 'template',
      status: 'accepted'
    });

    const storedMessage = await store.getMessageByWamid('wamid.outbound.template.1');
    expect(storedMessage).not.toBeNull();
  });
});
