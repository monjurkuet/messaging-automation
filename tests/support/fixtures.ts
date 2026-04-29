export function buildInboundWebhookPayload(overrides: {
  phoneNumberId?: string;
  waId?: string;
  profileName?: string;
  messageWamid?: string;
  body?: string;
  timestamp?: string;
} = {}) {
  const phoneNumberId = overrides.phoneNumberId ?? 'PHONE_NUMBER_ID';
  const waId = overrides.waId ?? '15550001111';
  const profileName = overrides.profileName ?? 'Ada Lovelace';
  const messageWamid = overrides.messageWamid ?? 'wamid.inbound.1';
  const body = overrides.body ?? 'hello from whatsapp';
  const timestamp = overrides.timestamp ?? '1710000000';

  return {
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
                phone_number_id: phoneNumberId
              },
              contacts: [
                {
                  profile: {
                    name: profileName
                  },
                  wa_id: waId
                }
              ],
              messages: [
                {
                  from: waId,
                  id: messageWamid,
                  timestamp,
                  type: 'text',
                  text: {
                    body
                  }
                }
              ]
            }
          }
        ]
      }
    ]
  } as const;
}

export function buildStatusWebhookPayload(overrides: {
  phoneNumberId?: string;
  messageWamid?: string;
  recipientId?: string;
  timestamp?: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed';
  conversationId?: string;
  pricingCategory?: string;
} = {}) {
  const phoneNumberId = overrides.phoneNumberId ?? 'PHONE_NUMBER_ID';
  const messageWamid = overrides.messageWamid ?? 'wamid.outbound.1';
  const recipientId = overrides.recipientId ?? '15550001111';
  const timestamp = overrides.timestamp ?? '1710000030';
  const status = overrides.status ?? 'delivered';
  const conversationId = overrides.conversationId ?? 'conversation-meta-1';
  const pricingCategory = overrides.pricingCategory ?? 'utility';

  return {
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
                phone_number_id: phoneNumberId
              },
              statuses: [
                {
                  id: messageWamid,
                  recipient_id: recipientId,
                  status,
                  timestamp,
                  conversation: {
                    id: conversationId
                  },
                  pricing: {
                    category: pricingCategory
                  },
                  errors: []
                }
              ]
            }
          }
        ]
      }
    ]
  } as const;
}

