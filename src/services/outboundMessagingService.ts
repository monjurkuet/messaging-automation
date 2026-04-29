import { NotFoundError, TemplateNotApprovedError, ValidationError } from '../domain/errors.js';
import { assertConversationWindowOpen } from '../domain/window.js';
import type { MessagingStore } from '../domain/store.js';
import type {
  ConversationRecord,
  JsonArray,
  JsonObject,
  MessageRecord,
  OutboundTemplateRequest,
  OutboundTextRequest,
  TemplateRecord,
  WhatsAppAccountRecord
} from '../domain/types.js';
import type { AppConfig } from '../config/env.js';
import type { GraphMessageResponse, WhatsAppGraphClient } from '../clients/whatsappGraphClient.js';

type ConversationBundle = Readonly<{
  conversation: ConversationRecord;
  contact: { id: string; waId: string };
  account: WhatsAppAccountRecord;
}>;

export type SendResult = Readonly<{
  conversation: ConversationRecord;
  message: MessageRecord;
  outboundIntentId: string;
  metaResponse: GraphMessageResponse;
}>;

export class OutboundMessagingService {
  constructor(
    private readonly store: MessagingStore,
    private readonly graphClient: WhatsAppGraphClient,
    private readonly config: AppConfig
  ) {}

  private async loadConversationBundle(conversationId: string): Promise<ConversationBundle> {
    const conversation = await this.store.getConversationById(conversationId);
    if (!conversation) {
      throw new NotFoundError(`Conversation ${conversationId} was not found.`);
    }

    const contact = await this.store.getContactById(conversation.contactId);
    if (!contact) {
      throw new NotFoundError(`Contact ${conversation.contactId} was not found.`);
    }

    const account = await this.store.getAccountById(conversation.whatsappAccountId);
    if (!account) {
      throw new NotFoundError(`WhatsApp account ${conversation.whatsappAccountId} was not found.`);
    }

    return { conversation, contact: { id: contact.id, waId: contact.waId }, account };
  }

  private async sendGraphText(bundle: ConversationBundle, request: OutboundTextRequest): Promise<GraphMessageResponse> {
    const payload: {
      phoneNumberId: string;
      accessToken: string;
      to: string;
      body: string;
      contextWamid?: string;
    } = {
      phoneNumberId: bundle.account.phoneNumberId,
      accessToken: this.config.whatsapp.accessToken,
      to: bundle.contact.waId,
      body: request.body
    };

    if (request.contextWamid) {
      payload.contextWamid = request.contextWamid;
    }

    return this.graphClient.sendText(payload);
  }

  private async sendGraphTemplate(bundle: ConversationBundle, request: OutboundTemplateRequest, template: TemplateRecord): Promise<GraphMessageResponse> {
    const components: JsonArray | undefined = request.components ?? (template.components.length > 0 ? template.components : undefined);
    const payload: {
      phoneNumberId: string;
      accessToken: string;
      to: string;
      name: string;
      languageCode: string;
      components?: JsonArray;
    } = {
      phoneNumberId: bundle.account.phoneNumberId,
      accessToken: this.config.whatsapp.accessToken,
      to: bundle.contact.waId,
      name: request.name,
      languageCode: request.languageCode
    };

    if (components) {
      payload.components = components;
    }

    return this.graphClient.sendTemplate(payload);
  }

  async sendText(conversationId: string, request: OutboundTextRequest): Promise<SendResult> {
    const bundle = await this.loadConversationBundle(conversationId);
    assertConversationWindowOpen(bundle.conversation);

    const outboundIntent = await this.store.createOutboundIntent({
      conversationId: bundle.conversation.id,
      contactId: bundle.contact.id,
      kind: 'session_text',
      requestPayload: {
        kind: 'session_text',
        body: request.body,
        contextWamid: request.contextWamid ?? null
      } satisfies JsonObject
    });

    const sentAt = new Date();
    try {
      const metaResponse = await this.sendGraphText(bundle, request);
      const messageId = metaResponse.messages[0]?.id;
      if (!messageId) {
        throw new ValidationError('WhatsApp Graph API response did not include a message id.');
      }

      const message = await this.store.insertOutboundMessage({
        conversationId: bundle.conversation.id,
        contactId: bundle.contact.id,
        whatsappAccountId: bundle.account.id,
        wamid: messageId,
        direction: 'outbound',
        messageType: 'text',
        textBody: request.body,
        payload: {
          kind: 'session_text',
          body: request.body,
          contextWamid: request.contextWamid ?? null,
          metaResponse: metaResponse.raw
        } satisfies JsonObject,
        rawPayload: metaResponse.raw,
        contextWamid: request.contextWamid ?? null,
        metaTimestamp: sentAt,
        status: 'accepted'
      });

      await this.store.updateOutboundIntent({
        id: outboundIntent.id,
        status: 'confirmed',
        metaResponse: metaResponse.raw
      });

      const conversation = await this.store.touchConversationAfterOutbound({
        conversationId: bundle.conversation.id,
        sentAt,
        messageId: message.record.id,
        state: 'awaiting_user'
      });

      return {
        conversation,
        message: message.record,
        outboundIntentId: outboundIntent.id,
        metaResponse
      };
    } catch (error) {
      await this.store.updateOutboundIntent({
        id: outboundIntent.id,
        status: 'failed',
        metaResponse: {
          error: error instanceof Error ? error.message : 'Unknown outbound send failure'
        } satisfies JsonObject
      });

      throw error;
    }
  }

  async sendTemplate(conversationId: string, request: OutboundTemplateRequest): Promise<SendResult> {
    const bundle = await this.loadConversationBundle(conversationId);
    const template = await this.store.getTemplateByNameAndLanguage(request.name, request.languageCode);

    if (!template || template.status !== 'approved') {
      throw new TemplateNotApprovedError(`Template ${request.name} (${request.languageCode}) is not approved or not cached locally.`);
    }

    const outboundIntent = await this.store.createOutboundIntent({
      conversationId: bundle.conversation.id,
      contactId: bundle.contact.id,
      kind: 'template',
      requestPayload: {
        kind: 'template',
        name: request.name,
        languageCode: request.languageCode,
        components: request.components ?? template.components
      } satisfies JsonObject
    });

    const sentAt = new Date();
    try {
      const metaResponse = await this.sendGraphTemplate(bundle, request, template);
      const messageId = metaResponse.messages[0]?.id;
      if (!messageId) {
        throw new ValidationError('WhatsApp Graph API response did not include a message id.');
      }

      const message = await this.store.insertOutboundMessage({
        conversationId: bundle.conversation.id,
        contactId: bundle.contact.id,
        whatsappAccountId: bundle.account.id,
        wamid: messageId,
        direction: 'outbound',
        messageType: 'template',
        textBody: null,
        payload: {
          kind: 'template',
          name: request.name,
          languageCode: request.languageCode,
          components: request.components ?? template.components,
          metaResponse: metaResponse.raw
        } satisfies JsonObject,
        rawPayload: metaResponse.raw,
        contextWamid: null,
        metaTimestamp: sentAt,
        status: 'accepted'
      });

      await this.store.updateOutboundIntent({
        id: outboundIntent.id,
        status: 'confirmed',
        metaResponse: metaResponse.raw
      });

      const conversation = await this.store.touchConversationAfterOutbound({
        conversationId: bundle.conversation.id,
        sentAt,
        messageId: message.record.id,
        state: 'awaiting_user'
      });

      return {
        conversation,
        message: message.record,
        outboundIntentId: outboundIntent.id,
        metaResponse
      };
    } catch (error) {
      await this.store.updateOutboundIntent({
        id: outboundIntent.id,
        status: 'failed',
        metaResponse: {
          error: error instanceof Error ? error.message : 'Unknown outbound send failure'
        } satisfies JsonObject
      });

      throw error;
    }
  }

  async markMessageRead(messageId: string): Promise<MessageRecord> {
    const message = await this.store.getMessageById(messageId);
    if (!message) {
      throw new NotFoundError(`Message ${messageId} was not found.`);
    }

    if (message.direction !== 'inbound') {
      throw new ValidationError('Only inbound messages can be marked as read.');
    }

    const account = await this.store.getAccountById(message.whatsappAccountId);
    if (!account) {
      throw new NotFoundError(`WhatsApp account ${message.whatsappAccountId} was not found.`);
    }

    await this.graphClient.markAsRead({
      phoneNumberId: account.phoneNumberId,
      accessToken: this.config.whatsapp.accessToken,
      messageId: message.wamid
    });

    const updated = await this.store.applyMessageStatusUpdate({
      wamid: message.wamid,
      status: 'read',
      eventTimestamp: new Date(),
      metaConversationId: message.metaConversationId,
      pricingCategory: message.pricingCategory
    });

    if (!updated) {
      throw new NotFoundError(`Message ${messageId} could not be updated.`);
    }

    return updated;
  }
}
