import type {
  ContactRecord,
  ConversationRecord,
  JsonObject,
  JsonArray,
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
} from './types.js';

export type AccountSeedInput = SeedDefaultAccountInput;

export type WebhookEventInsertInput = Readonly<{
  source: 'whatsapp';
  eventHash: string;
  rawBody: string;
  payload: JsonObject;
}>;

export type ContactUpsertInput = Readonly<{
  waId: string;
  profileName?: string | null;
  metadata?: JsonObject;
  seenAt: Date;
  optInStatus?: string | null;
  source?: 'api' | 'whatsapp-web';
  externalChatId?: string | null;
}>;

export type InboundConversationUpsertInput = Readonly<{
  contactId: string;
  whatsappAccountId: string;
  inboundAt: Date;
  lastMessageId?: string | null;
}>;

export type ConversationAfterInboundInput = Readonly<{
  conversationId: string;
  sentAt: Date;
  messageId: string;
  state?: ConversationRecord['state'];
}>;

export type ConversationAfterOutboundInput = Readonly<{
  conversationId: string;
  sentAt: Date;
  messageId: string;
  state?: ConversationRecord['state'];
}>;

export type MessageInsertInput = Readonly<{
  conversationId: string;
  contactId: string;
  whatsappAccountId: string;
  wamid: string;
  source?: 'api' | 'whatsapp-web';
  externalMessageId?: string | null;
  syncRunId?: string | null;
  direction: 'inbound' | 'outbound';
  messageType: string;
  textBody?: string | null;
  payload?: JsonObject;
  rawPayload?: JsonObject;
  ingestionMetadata?: JsonObject;
  contextWamid?: string | null;
  metaTimestamp: Date;
  status: MessageRecord['status'];
  errorCode?: string | null;
  errorTitle?: string | null;
  pricingCategory?: string | null;
  metaConversationId?: string | null;
}>;

export type OutboundIntentInsertInput = Readonly<{
  conversationId: string;
  contactId: string;
  kind: OutboundMessageKind;
  requestPayload: JsonObject;
}>;

export type OutboundIntentUpdateInput = Readonly<{
  id: string;
  status: OutboundMessageStatus;
  metaResponse?: JsonObject | null;
}>;

export type StatusEventInsertInput = Readonly<{
  messageId: string | null;
  wamid: string;
  status: MessageStatus;
  eventTimestamp: Date;
  pricing?: JsonObject;
  conversation?: JsonObject;
  errors?: JsonArray;
  rawPayload?: JsonObject;
}>;

export type MessageStatusUpdateInput = Readonly<{
  wamid: string;
  status: MessageStatus;
  eventTimestamp: Date;
  metaConversationId?: string | null;
  pricingCategory?: string | null;
  lastMetaConversationCategory?: string | null;
  errorCode?: string | null;
  errorTitle?: string | null;
}>;

export type TemplateUpsertInput = Readonly<{
  name: string;
  languageCode: string;
  category?: string | null;
  status: TemplateRecord['status'];
  components?: JsonArray;
  lastSyncedAt?: Date | null;
}>;

export type WebSyncRunInsertInput = Readonly<{
  source: 'whatsapp-web';
  diagnostics?: JsonObject;
}>;

export type WebSyncRunUpdateInput = Readonly<{
  id: string;
  status: WebSyncRunRecord['status'];
  diagnostics?: JsonObject;
  finishedAt?: Date | null;
}>;

export type WebSyncCheckpointUpsertInput = Readonly<{
  source: 'whatsapp-web';
  externalChatId: string;
  lastExternalMessageId?: string | null;
  lastSyncedAt?: Date;
}>;

export interface MessagingStore {
  seedDefaultAccount(input: AccountSeedInput): Promise<WhatsAppAccountRecord>;
  getAccountById(id: string): Promise<WhatsAppAccountRecord | null>;
  getAccountByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppAccountRecord | null>;

  recordWebhookEvent(input: WebhookEventInsertInput): Promise<RecordInsertResult<WebhookEventRecord>>;
  getWebhookEvent(id: string): Promise<WebhookEventRecord | null>;
  markWebhookEventProcessed(id: string, status: WebhookEventRecord['status'], error?: string | null): Promise<void>;

  upsertContact(input: ContactUpsertInput): Promise<ContactRecord>;
  getContactById(id: string): Promise<ContactRecord | null>;
  listContacts(input: Readonly<{ limit: number; offset: number }>): Promise<ContactRecord[]>;

  upsertConversationForInbound(input: InboundConversationUpsertInput): Promise<ConversationRecord>;
  touchConversationAfterInbound(input: ConversationAfterInboundInput): Promise<ConversationRecord>;
  touchConversationAfterOutbound(input: ConversationAfterOutboundInput): Promise<ConversationRecord>;
  getConversationById(id: string): Promise<ConversationRecord | null>;
  getConversationByContactAndAccount(contactId: string, whatsappAccountId: string): Promise<ConversationRecord | null>;
  listConversations(input: Readonly<{ limit: number; offset: number }>): Promise<ConversationRecord[]>;

  insertInboundMessage(input: MessageInsertInput): Promise<RecordInsertResult<MessageRecord>>;
  insertOutboundMessage(input: MessageInsertInput): Promise<RecordInsertResult<MessageRecord>>;
  getMessageById(id: string): Promise<MessageRecord | null>;
  getMessageByWamid(wamid: string): Promise<MessageRecord | null>;
  getMessageBySourceExternalId(source: 'api' | 'whatsapp-web', externalMessageId: string): Promise<MessageRecord | null>;
  listMessagesByConversation(input: Readonly<{ conversationId: string; limit: number; offset: number }>): Promise<MessageRecord[]>;

  createOutboundIntent(input: OutboundIntentInsertInput): Promise<OutboundMessageRecord>;
  updateOutboundIntent(input: OutboundIntentUpdateInput): Promise<OutboundMessageRecord>;

  recordMessageStatusEvent(input: StatusEventInsertInput): Promise<RecordInsertResult<MessageStatusEventRecord>>;
  applyMessageStatusUpdate(input: MessageStatusUpdateInput): Promise<MessageRecord | null>;

  getTemplateByNameAndLanguage(name: string, languageCode: string): Promise<TemplateRecord | null>;
  listTemplates(input: Readonly<{ limit: number; offset: number }>): Promise<TemplateRecord[]>;
  upsertTemplate(input: TemplateUpsertInput): Promise<TemplateRecord>;

  createWebSyncRun(input: WebSyncRunInsertInput): Promise<WebSyncRunRecord>;
  updateWebSyncRun(input: WebSyncRunUpdateInput): Promise<WebSyncRunRecord | null>;
  upsertWebSyncCheckpoint(input: WebSyncCheckpointUpsertInput): Promise<WebSyncCheckpointRecord>;
  getWebSyncCheckpoint(source: 'whatsapp-web', externalChatId: string): Promise<WebSyncCheckpointRecord | null>;
}
