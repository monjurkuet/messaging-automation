export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;
export type JsonArray = JsonValue[];
export type JsonObject = { [key: string]: JsonValue };

export type MessageDirection = 'inbound' | 'outbound';
export type MessageStatus = 'received' | 'accepted' | 'sent' | 'delivered' | 'read' | 'failed';
export type ConversationState = 'open' | 'closed' | 'awaiting_user' | 'awaiting_agent';
export type OutboundMessageKind = 'session_text' | 'template' | 'media' | 'interactive';
export type OutboundMessageStatus = 'queued' | 'sent_to_meta' | 'confirmed' | 'failed' | 'cancelled';
export type TemplateStatus = 'approved' | 'rejected' | 'pending' | 'disabled';

export type SeedDefaultAccountInput = Readonly<{
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  businessName: string;
  accessTokenRef: string;
  webhookVerifyTokenRef: string;
  appId?: string | null;
  status: 'active' | 'disabled' | 'pending';
}>;

export type WhatsAppAccountRecord = Readonly<{
  id: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  businessName: string;
  accessTokenRef: string;
  webhookVerifyTokenRef: string;
  appId: string | null;
  status: 'active' | 'disabled' | 'pending';
  createdAt: Date;
  updatedAt: Date;
}>;

export type ContactRecord = Readonly<{
  id: string;
  waId: string;
  profileName: string | null;
  source: 'api' | 'whatsapp-web';
  externalChatId: string | null;
  firstSeenAt: Date;
  lastSeenAt: Date;
  optInStatus: string | null;
  metadata: JsonObject;
}>;

export type ConversationRecord = Readonly<{
  id: string;
  contactId: string;
  whatsappAccountId: string;
  currentWindowOpenedAt: Date | null;
  currentWindowExpiresAt: Date | null;
  lastInboundMessageAt: Date | null;
  lastOutboundMessageAt: Date | null;
  lastMessageId: string | null;
  state: ConversationState;
  lastMetaConversationId: string | null;
  lastMetaConversationCategory: string | null;
  lastMetaPricingCategory: string | null;
  createdAt: Date;
  updatedAt: Date;
}>;

export type MessageRecord = Readonly<{
  id: string;
  conversationId: string;
  contactId: string;
  whatsappAccountId: string;
  wamid: string;
  source: 'api' | 'whatsapp-web';
  externalMessageId: string | null;
  syncRunId: string | null;
  direction: MessageDirection;
  messageType: string;
  textBody: string | null;
  payload: JsonObject;
  rawPayload: JsonObject;
  ingestionMetadata: JsonObject;
  contextWamid: string | null;
  metaTimestamp: Date;
  sentAt: Date | null;
  deliveredAt: Date | null;
  readAt: Date | null;
  failedAt: Date | null;
  status: MessageStatus;
  errorCode: string | null;
  errorTitle: string | null;
  pricingCategory: string | null;
  metaConversationId: string | null;
  createdAt: Date;
  updatedAt: Date;
}>;

export type MessageStatusEventRecord = Readonly<{
  id: string;
  messageId: string | null;
  wamid: string;
  status: MessageStatus;
  eventTimestamp: Date;
  pricing: JsonObject;
  conversation: JsonObject;
  errors: JsonArray;
  rawPayload: JsonObject;
  dedupeKey: string;
  createdAt: Date;
}>;

export type WebhookEventStatus = 'pending' | 'processed' | 'failed' | 'ignored';

export type WebhookEventRecord = Readonly<{
  id: string;
  source: 'whatsapp';
  eventHash: string;
  rawBody: string;
  payload: JsonObject;
  receivedAt: Date;
  processedAt: Date | null;
  status: WebhookEventStatus;
  error: string | null;
}>;

export type OutboundMessageRecord = Readonly<{
  id: string;
  conversationId: string;
  contactId: string;
  kind: OutboundMessageKind;
  requestPayload: JsonObject;
  status: OutboundMessageStatus;
  metaResponse: JsonObject | null;
  createdAt: Date;
  updatedAt: Date;
}>;

export type TemplateRecord = Readonly<{
  id: string;
  name: string;
  languageCode: string;
  category: string | null;
  status: TemplateStatus;
  components: JsonArray;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}>;

export type WebSyncRunStatus = 'running' | 'completed' | 'failed';

export type WebSyncRunRecord = Readonly<{
  id: string;
  source: 'whatsapp-web';
  startedAt: Date;
  finishedAt: Date | null;
  status: WebSyncRunStatus;
  diagnostics: JsonObject;
}>;

export type WebSyncCheckpointRecord = Readonly<{
  id: string;
  source: 'whatsapp-web';
  externalChatId: string;
  lastExternalMessageId: string | null;
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}>;

export type NormalizedInboundMessageEvent = Readonly<{
  kind: 'message.received';
  source: 'whatsapp';
  wabaId: string;
  phoneNumberId: string;
  waId: string;
  profileName: string | null;
  messageWamid: string;
  messageType: string;
  textBody: string | null;
  contextWamid: string | null;
  metaTimestamp: Date;
  contactMetadata: JsonObject;
  rawPayload: JsonObject;
  contactProfile: JsonObject;
}>;

export type NormalizedStatusEvent = Readonly<{
  kind: 'message.status';
  source: 'whatsapp';
  phoneNumberId: string;
  messageWamid: string;
  status: MessageStatus;
  metaTimestamp: Date;
  recipientId: string | null;
  pricing: JsonObject;
  conversation: JsonObject;
  errors: JsonArray;
  rawPayload: JsonObject;
}>;

export type NormalizedWebhookEvent = NormalizedInboundMessageEvent | NormalizedStatusEvent;

export type OutboundTextRequest = Readonly<{
  body: string;
  contextWamid?: string | null;
}>;

export type OutboundTemplateRequest = Readonly<{
  name: string;
  languageCode: string;
  components?: JsonArray;
}>;

export type MarkReadRequest = Readonly<{
  messageId: string;
}>;

export type WebhookRecordInsert = Readonly<{
  source: 'whatsapp';
  eventHash: string;
  rawBody: string;
  payload: JsonObject;
}>;

export type RecordInsertResult<T> = Readonly<{
  record: T;
  inserted: boolean;
}>;
