import crypto from 'node:crypto';
import { mergeMessageStatus, statusTimestampPatch } from '../../src/domain/status.js';
import { openConversationWindow } from '../../src/domain/window.js';
import type { MessagingStore } from '../../src/domain/store.js';
import type {
  ContactRecord,
  ConversationRecord,
  JsonArray,
  JsonObject,
  MessageRecord,
  MessageStatus,
  MessageStatusEventRecord,
  OutboundMessageKind,
  OutboundMessageRecord,
  OutboundMessageStatus,
  RecordInsertResult,
  SeedDefaultAccountInput,
  TemplateRecord,
  WebSyncCheckpointRecord,
  WebSyncRunRecord,
  WebhookEventRecord,
  WhatsAppAccountRecord
} from '../../src/domain/types.js';
import type {
  AccountSeedInput,
  ContactUpsertInput,
  ConversationAfterOutboundInput,
  InboundConversationUpsertInput,
  MessageInsertInput,
  MessageStatusUpdateInput,
  StatusEventInsertInput,
  TemplateUpsertInput,
  WebSyncCheckpointUpsertInput,
  WebSyncRunInsertInput,
  WebSyncRunUpdateInput,
  WebhookEventInsertInput
} from '../../src/domain/store.js';

function now(): Date {
  return new Date();
}

function cloneDate(date: Date | null): Date | null {
  return date ? new Date(date.getTime()) : null;
}

function cloneJson(value: JsonObject | JsonArray): JsonObject | JsonArray {
  return JSON.parse(JSON.stringify(value)) as JsonObject | JsonArray;
}

function coalesceDate(existing: Date | null, incoming: Date | null | undefined): Date | null {
  if (!incoming) {
    return existing;
  }

  if (!existing) {
    return incoming;
  }

  return existing.getTime() >= incoming.getTime() ? existing : incoming;
}

export class MemoryMessagingStore implements MessagingStore {
  private accountsById = new Map<string, WhatsAppAccountRecord>();
  private accountIdByPhoneNumberId = new Map<string, string>();
  private contactsById = new Map<string, ContactRecord>();
  private contactIdByWaId = new Map<string, string>();
  private conversationsById = new Map<string, ConversationRecord>();
  private conversationIdByKey = new Map<string, string>();
  private messagesById = new Map<string, MessageRecord>();
  private messageIdByWamid = new Map<string, string>();
  private messageIdBySourceExternalId = new Map<string, string>();
  private webhookEventsById = new Map<string, WebhookEventRecord>();
  private webhookEventIdByHash = new Map<string, string>();
  private messageStatusEventsById = new Map<string, MessageStatusEventRecord>();
  private messageStatusEventIdByDedupe = new Map<string, string>();
  private outboundIntentsById = new Map<string, OutboundMessageRecord>();
  private templatesByKey = new Map<string, TemplateRecord>();
  private webSyncRunsById = new Map<string, WebSyncRunRecord>();
  private webSyncCheckpointsByKey = new Map<string, WebSyncCheckpointRecord>();

  async seedDefaultAccount(input: AccountSeedInput): Promise<WhatsAppAccountRecord> {
    const existingId = this.accountIdByPhoneNumberId.get(input.phoneNumberId);
    if (existingId) {
      const existing = this.accountsById.get(existingId);
      if (!existing) {
        throw new Error('In-memory account index is corrupt.');
      }

      const updated: WhatsAppAccountRecord = {
        ...existing,
        wabaId: input.wabaId,
        displayPhoneNumber: input.displayPhoneNumber,
        businessName: input.businessName,
        accessTokenRef: input.accessTokenRef,
        webhookVerifyTokenRef: input.webhookVerifyTokenRef,
        appId: input.appId ?? null,
        status: input.status,
        updatedAt: now()
      };

      this.accountsById.set(updated.id, updated);
      return updated;
    }

    const record: WhatsAppAccountRecord = {
      id: crypto.randomUUID(),
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      displayPhoneNumber: input.displayPhoneNumber,
      businessName: input.businessName,
      accessTokenRef: input.accessTokenRef,
      webhookVerifyTokenRef: input.webhookVerifyTokenRef,
      appId: input.appId ?? null,
      status: input.status,
      createdAt: now(),
      updatedAt: now()
    };

    this.accountsById.set(record.id, record);
    this.accountIdByPhoneNumberId.set(record.phoneNumberId, record.id);
    return record;
  }

  async getAccountById(id: string): Promise<WhatsAppAccountRecord | null> {
    return this.accountsById.get(id) ?? null;
  }

  async getAccountByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppAccountRecord | null> {
    const accountId = this.accountIdByPhoneNumberId.get(phoneNumberId);
    return accountId ? this.accountsById.get(accountId) ?? null : null;
  }

  async recordWebhookEvent(input: WebhookEventInsertInput): Promise<RecordInsertResult<WebhookEventRecord>> {
    const existingId = this.webhookEventIdByHash.get(input.eventHash);
    if (existingId) {
      const existing = this.webhookEventsById.get(existingId);
      if (!existing) {
        throw new Error('In-memory webhook index is corrupt.');
      }

      return { record: existing, inserted: false };
    }

    const record: WebhookEventRecord = {
      id: crypto.randomUUID(),
      source: input.source,
      eventHash: input.eventHash,
      rawBody: input.rawBody,
      payload: input.payload,
      receivedAt: now(),
      processedAt: null,
      status: 'pending',
      error: null
    };

    this.webhookEventsById.set(record.id, record);
    this.webhookEventIdByHash.set(record.eventHash, record.id);
    return { record, inserted: true };
  }

  async getWebhookEvent(id: string): Promise<WebhookEventRecord | null> {
    return this.webhookEventsById.get(id) ?? null;
  }

  async markWebhookEventProcessed(id: string, status: WebhookEventRecord['status'], error?: string | null): Promise<void> {
    const existing = this.webhookEventsById.get(id);
    if (!existing) {
      return;
    }

    this.webhookEventsById.set(id, {
      ...existing,
      status,
      processedAt: now(),
      error: error ?? null
    });
  }

  async upsertContact(input: ContactUpsertInput): Promise<ContactRecord> {
    const existingId = this.contactIdByWaId.get(input.waId);
    if (existingId) {
      const existing = this.contactsById.get(existingId);
      if (!existing) {
        throw new Error('In-memory contact index is corrupt.');
      }

      const updated: ContactRecord = {
        ...existing,
        source: input.source ?? existing.source,
        externalChatId: input.externalChatId ?? existing.externalChatId,
        profileName: input.profileName ?? existing.profileName,
        lastSeenAt: coalesceDate(existing.lastSeenAt, input.seenAt) ?? input.seenAt,
        optInStatus: input.optInStatus ?? existing.optInStatus,
        metadata: {
          ...existing.metadata,
          ...(input.metadata ?? {})
        }
      };

      this.contactsById.set(updated.id, updated);
      return updated;
    }

    const record: ContactRecord = {
      id: crypto.randomUUID(),
      waId: input.waId,
      profileName: input.profileName ?? null,
      source: input.source ?? 'api',
      externalChatId: input.externalChatId ?? null,
      firstSeenAt: input.seenAt,
      lastSeenAt: input.seenAt,
      optInStatus: input.optInStatus ?? null,
      metadata: input.metadata ?? {}
    };

    this.contactsById.set(record.id, record);
    this.contactIdByWaId.set(record.waId, record.id);
    return record;
  }

  async getContactById(id: string): Promise<ContactRecord | null> {
    return this.contactsById.get(id) ?? null;
  }

  async listContacts(input: Readonly<{ limit: number; offset: number }>): Promise<ContactRecord[]> {
    return [...this.contactsById.values()]
      .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
      .slice(input.offset, input.offset + input.limit);
  }

  async upsertConversationForInbound(input: InboundConversationUpsertInput): Promise<ConversationRecord> {
    const key = `${input.contactId}:${input.whatsappAccountId}`;
    const window = openConversationWindow(input.inboundAt);
    const existingId = this.conversationIdByKey.get(key);
    if (existingId) {
      const existing = this.conversationsById.get(existingId);
      if (!existing) {
        throw new Error('In-memory conversation index is corrupt.');
      }

      const updated: ConversationRecord = {
        ...existing,
        currentWindowOpenedAt: window.openedAt,
        currentWindowExpiresAt: window.expiresAt,
        lastInboundMessageAt: input.inboundAt,
        lastMessageId: input.lastMessageId ?? existing.lastMessageId,
        state: 'open',
        updatedAt: now()
      };

      this.conversationsById.set(updated.id, updated);
      return updated;
    }

    const record: ConversationRecord = {
      id: crypto.randomUUID(),
      contactId: input.contactId,
      whatsappAccountId: input.whatsappAccountId,
      currentWindowOpenedAt: window.openedAt,
      currentWindowExpiresAt: window.expiresAt,
      lastInboundMessageAt: input.inboundAt,
      lastOutboundMessageAt: null,
      lastMessageId: input.lastMessageId ?? null,
      state: 'open',
      lastMetaConversationId: null,
      lastMetaConversationCategory: null,
      lastMetaPricingCategory: null,
      createdAt: now(),
      updatedAt: now()
    };

    this.conversationsById.set(record.id, record);
    this.conversationIdByKey.set(key, record.id);
    return record;
  }

  async touchConversationAfterOutbound(input: ConversationAfterOutboundInput): Promise<ConversationRecord> {
    const existing = this.conversationsById.get(input.conversationId);
    if (!existing) {
      throw new Error('Conversation not found.');
    }

    const updated: ConversationRecord = {
      ...existing,
      lastOutboundMessageAt: input.sentAt,
      lastMessageId: input.messageId,
      state: input.state ?? 'awaiting_user',
      updatedAt: now()
    };

    this.conversationsById.set(updated.id, updated);
    return updated;
  }

  async getConversationById(id: string): Promise<ConversationRecord | null> {
    return this.conversationsById.get(id) ?? null;
  }

  async getConversationByContactAndAccount(contactId: string, whatsappAccountId: string): Promise<ConversationRecord | null> {
    const key = `${contactId}:${whatsappAccountId}`;
    const id = this.conversationIdByKey.get(key);
    return id ? this.conversationsById.get(id) ?? null : null;
  }

  async listConversations(input: Readonly<{ limit: number; offset: number }>): Promise<ConversationRecord[]> {
    return [...this.conversationsById.values()]
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(input.offset, input.offset + input.limit);
  }

  private insertMessage(input: MessageInsertInput): RecordInsertResult<MessageRecord> {
    const dedupeKey = `${input.source ?? 'api'}:${input.externalMessageId ?? input.wamid}`;
    const existingId = this.messageIdBySourceExternalId.get(dedupeKey) ?? this.messageIdByWamid.get(input.wamid);
    if (existingId) {
      const existing = this.messagesById.get(existingId);
      if (!existing) {
        throw new Error('In-memory message index is corrupt.');
      }

      return { record: existing, inserted: false };
    }

    const patch = statusTimestampPatch(input.status, input.metaTimestamp);
    const record: MessageRecord = {
      id: crypto.randomUUID(),
      conversationId: input.conversationId,
      contactId: input.contactId,
      whatsappAccountId: input.whatsappAccountId,
      wamid: input.wamid,
      source: input.source ?? 'api',
      externalMessageId: input.externalMessageId ?? null,
      syncRunId: input.syncRunId ?? null,
      direction: input.direction,
      messageType: input.messageType,
      textBody: input.textBody ?? null,
      payload: input.payload ?? {},
      rawPayload: input.rawPayload ?? {},
      ingestionMetadata: input.ingestionMetadata ?? {},
      contextWamid: input.contextWamid ?? null,
      metaTimestamp: input.metaTimestamp,
      sentAt: patch.sentAt ?? null,
      deliveredAt: patch.deliveredAt ?? null,
      readAt: patch.readAt ?? null,
      failedAt: patch.failedAt ?? null,
      status: input.status,
      errorCode: input.errorCode ?? null,
      errorTitle: input.errorTitle ?? null,
      pricingCategory: input.pricingCategory ?? null,
      metaConversationId: input.metaConversationId ?? null,
      createdAt: now(),
      updatedAt: now()
    };

    this.messagesById.set(record.id, record);
    this.messageIdByWamid.set(record.wamid, record.id);
    this.messageIdBySourceExternalId.set(dedupeKey, record.id);
    return { record, inserted: true };
  }

  async insertInboundMessage(input: MessageInsertInput): Promise<RecordInsertResult<MessageRecord>> {
    return this.insertMessage(input);
  }

  async insertOutboundMessage(input: MessageInsertInput): Promise<RecordInsertResult<MessageRecord>> {
    return this.insertMessage(input);
  }

  async getMessageById(id: string): Promise<MessageRecord | null> {
    return this.messagesById.get(id) ?? null;
  }

  async getMessageByWamid(wamid: string): Promise<MessageRecord | null> {
    const id = this.messageIdByWamid.get(wamid);
    return id ? this.messagesById.get(id) ?? null : null;
  }

  async listMessagesByConversation(input: Readonly<{ conversationId: string; limit: number; offset: number }>): Promise<MessageRecord[]> {
    return [...this.messagesById.values()]
      .filter((message) => message.conversationId === input.conversationId)
      .sort((a, b) => a.metaTimestamp.getTime() - b.metaTimestamp.getTime() || a.createdAt.getTime() - b.createdAt.getTime())
      .slice(input.offset, input.offset + input.limit);
  }

  async createOutboundIntent(input: { conversationId: string; contactId: string; kind: OutboundMessageKind; requestPayload: JsonObject; }): Promise<OutboundMessageRecord> {
    const record: OutboundMessageRecord = {
      id: crypto.randomUUID(),
      conversationId: input.conversationId,
      contactId: input.contactId,
      kind: input.kind,
      requestPayload: input.requestPayload,
      status: 'queued',
      metaResponse: null,
      createdAt: now(),
      updatedAt: now()
    };

    this.outboundIntentsById.set(record.id, record);
    return record;
  }

  async updateOutboundIntent(input: { id: string; status: OutboundMessageStatus; metaResponse?: JsonObject | null; }): Promise<OutboundMessageRecord> {
    const existing = this.outboundIntentsById.get(input.id);
    if (!existing) {
      throw new Error('Outbound intent not found.');
    }

    const updated: OutboundMessageRecord = {
      ...existing,
      status: input.status,
      metaResponse: input.metaResponse ?? existing.metaResponse,
      updatedAt: now()
    };

    this.outboundIntentsById.set(updated.id, updated);
    return updated;
  }

  async recordMessageStatusEvent(input: StatusEventInsertInput): Promise<RecordInsertResult<MessageStatusEventRecord>> {
    const dedupeKey = `${input.wamid}:${input.status}:${input.eventTimestamp.toISOString()}`;
    const existingId = this.messageStatusEventIdByDedupe.get(dedupeKey);
    if (existingId) {
      const existing = this.messageStatusEventsById.get(existingId);
      if (!existing) {
        throw new Error('In-memory status event index is corrupt.');
      }

      return { record: existing, inserted: false };
    }

    const record: MessageStatusEventRecord = {
      id: crypto.randomUUID(),
      messageId: input.messageId ?? null,
      wamid: input.wamid,
      status: input.status,
      eventTimestamp: input.eventTimestamp,
      pricing: input.pricing ?? {},
      conversation: input.conversation ?? {},
      errors: input.errors ?? [],
      rawPayload: input.rawPayload ?? {},
      dedupeKey,
      createdAt: now()
    };

    this.messageStatusEventsById.set(record.id, record);
    this.messageStatusEventIdByDedupe.set(record.dedupeKey, record.id);
    return { record, inserted: true };
  }

  async applyMessageStatusUpdate(input: MessageStatusUpdateInput): Promise<MessageRecord | null> {
    const message = await this.getMessageByWamid(input.wamid);
    if (!message) {
      return null;
    }

    const nextStatus = mergeMessageStatus(message.status, input.status);
    const patch = statusTimestampPatch(input.status, input.eventTimestamp);
      const updated: MessageRecord = {
        ...message,
        source: message.source,
        externalMessageId: message.externalMessageId,
        syncRunId: message.syncRunId,
        status: nextStatus,
        sentAt: message.sentAt ?? patch.sentAt ?? null,
        deliveredAt: message.deliveredAt ?? patch.deliveredAt ?? null,
        readAt: message.readAt ?? patch.readAt ?? null,
        failedAt: message.failedAt ?? patch.failedAt ?? null,
      errorCode: message.errorCode ?? input.errorCode ?? null,
      errorTitle: message.errorTitle ?? input.errorTitle ?? null,
      pricingCategory: message.pricingCategory ?? input.pricingCategory ?? null,
      metaConversationId: message.metaConversationId ?? input.metaConversationId ?? null,
      updatedAt: now()
    };

    this.messagesById.set(updated.id, updated);

    const conversation = this.conversationsById.get(updated.conversationId);
    if (conversation) {
      this.conversationsById.set(conversation.id, {
        ...conversation,
        lastMetaConversationId: conversation.lastMetaConversationId ?? input.metaConversationId ?? null,
        lastMetaConversationCategory: conversation.lastMetaConversationCategory ?? input.lastMetaConversationCategory ?? input.pricingCategory ?? null,
        lastMetaPricingCategory: conversation.lastMetaPricingCategory ?? input.pricingCategory ?? null,
        updatedAt: now()
      });
    }

    return updated;
  }

  async getTemplateByNameAndLanguage(name: string, languageCode: string): Promise<TemplateRecord | null> {
    return this.templatesByKey.get(`${name}:${languageCode}`) ?? null;
  }

  async listTemplates(input: Readonly<{ limit: number; offset: number }>): Promise<TemplateRecord[]> {
    return [...this.templatesByKey.values()]
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(input.offset, input.offset + input.limit);
  }

  async upsertTemplate(input: TemplateUpsertInput): Promise<TemplateRecord> {
    const key = `${input.name}:${input.languageCode}`;
    const existing = this.templatesByKey.get(key);
    if (existing) {
      const updated: TemplateRecord = {
        ...existing,
        category: input.category ?? existing.category,
        status: input.status,
        components: (input.components ?? existing.components) as JsonArray,
        lastSyncedAt: input.lastSyncedAt ?? existing.lastSyncedAt,
        updatedAt: now()
      };

      this.templatesByKey.set(key, updated);
      return updated;
    }

    const record: TemplateRecord = {
      id: crypto.randomUUID(),
      name: input.name,
      languageCode: input.languageCode,
      category: input.category ?? null,
      status: input.status,
      components: (input.components ?? []) as JsonArray,
      lastSyncedAt: input.lastSyncedAt ?? null,
      createdAt: now(),
      updatedAt: now()
    };

    this.templatesByKey.set(key, record);
    return record;
  }

  async createWebSyncRun(input: WebSyncRunInsertInput): Promise<WebSyncRunRecord> {
    const record: WebSyncRunRecord = {
      id: crypto.randomUUID(),
      source: input.source,
      startedAt: now(),
      finishedAt: null,
      status: 'running',
      diagnostics: input.diagnostics ?? {}
    };

    this.webSyncRunsById.set(record.id, record);
    return record;
  }

  async updateWebSyncRun(input: WebSyncRunUpdateInput): Promise<WebSyncRunRecord | null> {
    const existing = this.webSyncRunsById.get(input.id);
    if (!existing) {
      return null;
    }

    const updated: WebSyncRunRecord = {
      ...existing,
      status: input.status,
      diagnostics: input.diagnostics ?? existing.diagnostics,
      finishedAt: input.finishedAt ?? existing.finishedAt
    };

    this.webSyncRunsById.set(updated.id, updated);
    return updated;
  }

  async upsertWebSyncCheckpoint(input: WebSyncCheckpointUpsertInput): Promise<WebSyncCheckpointRecord> {
    const key = `${input.source}:${input.externalChatId}`;
    const existing = this.webSyncCheckpointsByKey.get(key);
    if (existing) {
      const updated: WebSyncCheckpointRecord = {
        ...existing,
        lastExternalMessageId: input.lastExternalMessageId ?? existing.lastExternalMessageId,
        lastSyncedAt: input.lastSyncedAt ?? now(),
        updatedAt: now()
      };

      this.webSyncCheckpointsByKey.set(key, updated);
      return updated;
    }

    const record: WebSyncCheckpointRecord = {
      id: crypto.randomUUID(),
      source: input.source,
      externalChatId: input.externalChatId,
      lastExternalMessageId: input.lastExternalMessageId ?? null,
      lastSyncedAt: input.lastSyncedAt ?? now(),
      createdAt: now(),
      updatedAt: now()
    };

    this.webSyncCheckpointsByKey.set(key, record);
    return record;
  }

  async getWebSyncCheckpoint(source: 'whatsapp-web', externalChatId: string): Promise<WebSyncCheckpointRecord | null> {
    return this.webSyncCheckpointsByKey.get(`${source}:${externalChatId}`) ?? null;
  }
}
