import { describe, expect, it } from 'vitest';
import { normalizeWebhookPayload } from '../src/domain/webhookNormalization.js';
import { buildInboundWebhookPayload, buildStatusWebhookPayload } from './support/fixtures.js';

describe('normalizeWebhookPayload', () => {
  it('extracts inbound messages and delivery statuses', () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'WABA_ID',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: {
                  display_phone_number: '+1 555 0100',
                  phone_number_id: 'PHONE_NUMBER_ID'
                },
                contacts: [
                  {
                    profile: {
                      name: 'Ada Lovelace'
                    },
                    wa_id: '15550001111'
                  }
                ],
                messages: [
                  {
                    from: '15550001111',
                    id: 'wamid.inbound.1',
                    timestamp: '1710000000',
                    type: 'text',
                    text: {
                      body: 'hello from whatsapp'
                    }
                  }
                ],
                statuses: [
                  {
                    id: 'wamid.outbound.1',
                    recipient_id: '15550001111',
                    status: 'delivered',
                    timestamp: '1710000030',
                    conversation: {
                      id: 'conversation-meta-1'
                    },
                    pricing: {
                      category: 'utility'
                    },
                    errors: []
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    const events = normalizeWebhookPayload(payload);

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      kind: 'message.received',
      phoneNumberId: 'PHONE_NUMBER_ID',
      waId: '15550001111',
      profileName: 'Ada Lovelace',
      messageWamid: 'wamid.inbound.1',
      messageType: 'text',
      textBody: 'hello from whatsapp'
    });
    expect(events[1]).toMatchObject({
      kind: 'message.status',
      phoneNumberId: 'PHONE_NUMBER_ID',
      messageWamid: 'wamid.outbound.1',
      status: 'delivered',
      recipientId: '15550001111'
    });
  });
});

