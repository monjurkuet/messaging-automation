import crypto from 'node:crypto';
import { NotFoundError } from '../domain/errors.js';
import { asJsonObject } from '../domain/status.js';
import { normalizeWebhookPayload } from '../domain/webhookNormalization.js';
import type { MessagingStore } from '../domain/store.js';
import type { JsonObject, NormalizedInboundMessageEvent, NormalizedStatusEvent, WebhookEventRecord } from '../domain/types.js';

export type WebhookIngestResult = Readonly<{
  record: WebhookEventRecord;
  inserted: boolean;
  normalizedEventCount: number;
}>;

export class WebhookIngestService {
  constructor(private readonly store: MessagingStore) {}

  async ingestWebhookEvent(rawBody: string, payload: unknown): Promise<WebhookIngestResult> {
    const payloadObject = asJsonObject(payload);
    const eventHash = crypto.createHash('sha256').update(rawBody, 'utf8').digest('hex');

    const stored = await this.store.recordWebhookEvent({
      source: 'whatsapp',
      eventHash,
      rawBody,
      payload: payloadObject
    });

    if (!stored.inserted) {
      return {
        record: stored.record,
        inserted: false,
        normalizedEventCount: 0
      };
    }

    try {
      const normalizedEvents = normalizeWebhookPayload(payloadObject);
      if (normalizedEvents.length === 0) {
        await this.store.markWebhookEventProcessed(stored.record.id, 'ignored');
        return {
          record: stored.record,
          inserted: true,
          normalizedEventCount: 0
        };
      }

      for (const event of normalizedEvents) {
        await this.processNormalizedEvent(event);
      }

      await this.store.markWebhookEventProcessed(stored.record.id, 'processed');
      return {
        record: stored.record,
        inserted: true,
        normalizedEventCount: normalizedEvents.length
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown webhook processing failure';
      await this.store.markWebhookEventProcessed(stored.record.id, 'failed', message);
      throw error;
    }
  }

  private async processNormalizedEvent(event: NormalizedInboundMessageEvent | NormalizedStatusEvent): Promise<void> {
    if (event.kind === 'message.received') {
      await this.processInboundMessage(event);
      return;
    }

    await this.processStatusUpdate(event);
  }

  private async processInboundMessage(event: NormalizedInboundMessageEvent): Promise<void> {
    const account = await this.store.getAccountByPhoneNumberId(event.phoneNumberId);
    if (!account) {
      throw new NotFoundError(`No WhatsApp account is configured for phone number ${event.phoneNumberId}.`);
    }

    const contact = await this.store.upsertContact({
      waId: event.waId,
      profileName: event.profileName,
      metadata: {
        phoneNumberId: event.phoneNumberId,
        wabaId: event.wabaId,
        contactProfile: event.contactProfile,
        contactMetadata: event.contactMetadata
      } satisfies JsonObject,
      seenAt: event.metaTimestamp
    });

    const conversation = await this.store.upsertConversationForInbound({
      contactId: contact.id,
      whatsappAccountId: account.id,
      inboundAt: event.metaTimestamp,
      lastMessageId: event.messageWamid
    });

    await this.store.insertInboundMessage({
      conversationId: conversation.id,
      contactId: contact.id,
      whatsappAccountId: account.id,
      wamid: event.messageWamid,
      direction: 'inbound',
      messageType: event.messageType,
      textBody: event.textBody,
      payload: {
        wabaId: event.wabaId,
        phoneNumberId: event.phoneNumberId,
        waId: event.waId,
        profileName: event.profileName,
        messageType: event.messageType,
        textBody: event.textBody,
        contextWamid: event.contextWamid,
        contactProfile: event.contactProfile
      },
      rawPayload: event.rawPayload,
      contextWamid: event.contextWamid,
      metaTimestamp: event.metaTimestamp,
      status: 'received'
    });
  }

  private async processStatusUpdate(event: NormalizedStatusEvent): Promise<void> {
    const message = await this.store.getMessageByWamid(event.messageWamid);
    const statusEvent = await this.store.recordMessageStatusEvent({
      messageId: message?.id ?? null,
      wamid: event.messageWamid,
      status: event.status,
      eventTimestamp: event.metaTimestamp,
      pricing: event.pricing,
      conversation: event.conversation,
      errors: event.errors,
      rawPayload: event.rawPayload
    });

    if (!statusEvent.inserted) {
      return;
    }

    const metaConversationId = typeof event.conversation.id === 'string' ? event.conversation.id : null;
    const pricingCategory =
      typeof event.pricing.category === 'string'
        ? event.pricing.category
        : typeof event.pricing.pricing_model === 'string'
          ? event.pricing.pricing_model
          : null;

    await this.store.applyMessageStatusUpdate({
      wamid: event.messageWamid,
      status: event.status,
      eventTimestamp: event.metaTimestamp,
      metaConversationId,
      pricingCategory
    });
  }
}
