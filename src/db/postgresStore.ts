import type { Pool, QueryResultRow } from 'pg';
import { mergeMessageStatus, statusTimestampPatch } from '../domain/status.js';
import { openConversationWindow } from '../domain/window.js';
import type {
  ContactRecord,
  ConversationRecord,
  JsonArray,
  JsonObject,
  MessageRecord,
  MessageStatus,
  MessageStatusEventRecord,
  OutboundMessageRecord,
  RecordInsertResult,
  TemplateRecord,
  WebSyncCheckpointRecord,
  WebSyncRunRecord,
  WebhookEventRecord,
  WhatsAppAccountRecord
} from '../domain/types.js';
import type {
  AccountSeedInput,
  ContactUpsertInput,
  ConversationAfterInboundInput,
  ConversationAfterOutboundInput,
  InboundConversationUpsertInput,
  MessageInsertInput,
  MessageStatusUpdateInput,
  MessagingStore,
  OutboundIntentInsertInput,
  OutboundIntentUpdateInput,
  WebSyncCheckpointUpsertInput,
  WebSyncRunInsertInput,
  WebSyncRunUpdateInput,
  StatusEventInsertInput,
  TemplateUpsertInput,
  WebhookEventInsertInput
} from '../domain/store.js';

type AccountRow = WhatsAppAccountRecord;
type ContactRow = ContactRecord;
type ConversationRow = ConversationRecord;
type MessageRow = MessageRecord;
type MessageStatusEventRow = MessageStatusEventRecord;
type WebhookEventRow = WebhookEventRecord;
type OutboundMessageRow = OutboundMessageRecord;
type TemplateRow = TemplateRecord;

function firstRow<T>(rows: T[]): T | null {
  return rows[0] ?? null;
}

export class PostgresMessagingStore implements MessagingStore {
  constructor(private readonly pool: Pool) {}

  private async queryOne<T extends QueryResultRow>(sql: string, params: unknown[]): Promise<T | null> {
    const result = await this.pool.query<T>(sql, params);
    return (result.rows[0] ?? null) as T | null;
  }

  private async insertWithFallback<T extends QueryResultRow>(
    insertSql: string,
    insertParams: unknown[],
    fallbackSql: string,
    fallbackParams: unknown[]
  ): Promise<RecordInsertResult<T>> {
    const inserted = await this.pool.query<T>(insertSql, insertParams);
    const insertedRow = (inserted.rows[0] ?? null) as T | null;
    if (insertedRow) {
      return {
        record: insertedRow,
        inserted: true
      };
    }

    const existing = await this.queryOne<T>(fallbackSql, fallbackParams);
    if (!existing) {
      throw new Error('Expected a previously inserted row to exist.');
    }

    return {
      record: existing,
      inserted: false
    };
  }

  private async getMessageInsertBySourceExternalId(source: string, externalMessageId: string | null): Promise<MessageRecord | null> {
    if (!externalMessageId) {
      return null;
    }

    return this.queryOne<MessageRow>(
      `
        SELECT
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM messages
        WHERE source = $1 AND external_message_id = $2
      `,
      [source, externalMessageId]
    );
  }

  async getMessageBySourceExternalId(source: 'api' | 'whatsapp-web', externalMessageId: string): Promise<MessageRecord | null> {
    return this.getMessageInsertBySourceExternalId(source, externalMessageId);
  }

  async seedDefaultAccount(input: AccountSeedInput): Promise<WhatsAppAccountRecord> {
    const row = await this.queryOne<AccountRow>(
      `
        INSERT INTO whatsapp_accounts (
          waba_id,
          phone_number_id,
          display_phone_number,
          business_name,
          access_token_ref,
          webhook_verify_token_ref,
          app_id,
          status,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
        ON CONFLICT (phone_number_id) DO UPDATE SET
          waba_id = EXCLUDED.waba_id,
          display_phone_number = EXCLUDED.display_phone_number,
          business_name = EXCLUDED.business_name,
          access_token_ref = EXCLUDED.access_token_ref,
          webhook_verify_token_ref = EXCLUDED.webhook_verify_token_ref,
          app_id = EXCLUDED.app_id,
          status = EXCLUDED.status,
          updated_at = now()
        RETURNING
          id,
          waba_id as "wabaId",
          phone_number_id as "phoneNumberId",
          display_phone_number as "displayPhoneNumber",
          business_name as "businessName",
          access_token_ref as "accessTokenRef",
          webhook_verify_token_ref as "webhookVerifyTokenRef",
          app_id as "appId",
          status,
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [
        input.wabaId,
        input.phoneNumberId,
        input.displayPhoneNumber,
        input.businessName,
        input.accessTokenRef,
        input.webhookVerifyTokenRef,
        input.appId ?? null,
        input.status
      ]
    );

    if (!row) {
      throw new Error('Failed to seed the default WhatsApp account.');
    }

    return row;
  }

  async getAccountById(id: string): Promise<WhatsAppAccountRecord | null> {
    return this.queryOne<AccountRow>(
      `
        SELECT
          id,
          waba_id as "wabaId",
          phone_number_id as "phoneNumberId",
          display_phone_number as "displayPhoneNumber",
          business_name as "businessName",
          access_token_ref as "accessTokenRef",
          webhook_verify_token_ref as "webhookVerifyTokenRef",
          app_id as "appId",
          status,
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM whatsapp_accounts
        WHERE id = $1
      `,
      [id]
    );
  }

  async getAccountByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppAccountRecord | null> {
    return this.queryOne<AccountRow>(
      `
        SELECT
          id,
          waba_id as "wabaId",
          phone_number_id as "phoneNumberId",
          display_phone_number as "displayPhoneNumber",
          business_name as "businessName",
          access_token_ref as "accessTokenRef",
          webhook_verify_token_ref as "webhookVerifyTokenRef",
          app_id as "appId",
          status,
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM whatsapp_accounts
        WHERE phone_number_id = $1
      `,
      [phoneNumberId]
    );
  }

  async recordWebhookEvent(input: WebhookEventInsertInput): Promise<RecordInsertResult<WebhookEventRecord>> {
    return this.insertWithFallback<WebhookEventRow>(
      `
        INSERT INTO webhook_events (
          source,
          event_hash,
          raw_body,
          payload
        )
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (event_hash) DO NOTHING
        RETURNING
          id,
          source,
          event_hash as "eventHash",
          raw_body as "rawBody",
          payload,
          received_at as "receivedAt",
          processed_at as "processedAt",
          status,
          error
      `,
      [input.source, input.eventHash, input.rawBody, input.payload],
      `
        SELECT
          id,
          source,
          event_hash as "eventHash",
          raw_body as "rawBody",
          payload,
          received_at as "receivedAt",
          processed_at as "processedAt",
          status,
          error
        FROM webhook_events
        WHERE event_hash = $1
      `,
      [input.eventHash]
    );
  }

  async getWebhookEvent(id: string): Promise<WebhookEventRecord | null> {
    return this.queryOne<WebhookEventRow>(
      `
        SELECT
          id,
          source,
          event_hash as "eventHash",
          raw_body as "rawBody",
          payload,
          received_at as "receivedAt",
          processed_at as "processedAt",
          status,
          error
        FROM webhook_events
        WHERE id = $1
      `,
      [id]
    );
  }

  async markWebhookEventProcessed(id: string, status: WebhookEventRecord['status'], error?: string | null): Promise<void> {
    await this.pool.query(
      `
        UPDATE webhook_events
        SET status = $2,
            processed_at = now(),
            error = $3
        WHERE id = $1
      `,
      [id, status, error ?? null]
    );
  }

  async upsertContact(input: ContactUpsertInput): Promise<ContactRecord> {
    const row = await this.queryOne<ContactRow>(
      `
        INSERT INTO contacts (
          wa_id,
          source,
          external_chat_id,
          profile_name,
          first_seen_at,
          last_seen_at,
          opt_in_status,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $5, $6, $7)
        ON CONFLICT (wa_id) DO UPDATE SET
          source = COALESCE(EXCLUDED.source, contacts.source),
          external_chat_id = COALESCE(EXCLUDED.external_chat_id, contacts.external_chat_id),
          profile_name = COALESCE(EXCLUDED.profile_name, contacts.profile_name),
          last_seen_at = GREATEST(contacts.last_seen_at, EXCLUDED.last_seen_at),
          opt_in_status = COALESCE(EXCLUDED.opt_in_status, contacts.opt_in_status),
          metadata = contacts.metadata || EXCLUDED.metadata
        RETURNING
          id,
          wa_id as "waId",
          profile_name as "profileName",
          source,
          external_chat_id as "externalChatId",
          first_seen_at as "firstSeenAt",
          last_seen_at as "lastSeenAt",
          opt_in_status as "optInStatus",
          metadata
      `,
      [input.waId, input.source ?? 'api', input.externalChatId ?? null, input.profileName ?? null, input.seenAt, input.optInStatus ?? null, input.metadata ?? {}]
    );

    if (!row) {
      throw new Error('Failed to upsert contact.');
    }

    return row;
  }

  async getContactById(id: string): Promise<ContactRecord | null> {
    return this.queryOne<ContactRow>(
      `
        SELECT
          id,
          wa_id as "waId",
          profile_name as "profileName",
          source,
          external_chat_id as "externalChatId",
          first_seen_at as "firstSeenAt",
          last_seen_at as "lastSeenAt",
          opt_in_status as "optInStatus",
          metadata
        FROM contacts
        WHERE id = $1
      `,
      [id]
    );
  }

  async listContacts(input: Readonly<{ limit: number; offset: number }>): Promise<ContactRecord[]> {
    const result = await this.pool.query<ContactRow>(
      `
        SELECT
          id,
          wa_id as "waId",
          profile_name as "profileName",
          source,
          external_chat_id as "externalChatId",
          first_seen_at as "firstSeenAt",
          last_seen_at as "lastSeenAt",
          opt_in_status as "optInStatus",
          metadata
        FROM contacts
        ORDER BY last_seen_at DESC, first_seen_at DESC
        LIMIT $1 OFFSET $2
      `,
      [input.limit, input.offset]
    );

    return result.rows;
  }

  async upsertConversationForInbound(input: InboundConversationUpsertInput): Promise<ConversationRecord> {
    const window = openConversationWindow(input.inboundAt);
    const row = await this.queryOne<ConversationRow>(
      `
        INSERT INTO conversations (
          contact_id,
          whatsapp_account_id,
          current_window_opened_at,
          current_window_expires_at,
          last_inbound_message_at,
          last_message_id,
          state,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $3, $5, 'open', now())
        ON CONFLICT (contact_id, whatsapp_account_id) DO UPDATE SET
          current_window_opened_at = EXCLUDED.current_window_opened_at,
          current_window_expires_at = EXCLUDED.current_window_expires_at,
          last_inbound_message_at = EXCLUDED.last_inbound_message_at,
          last_message_id = COALESCE(EXCLUDED.last_message_id, conversations.last_message_id),
          state = 'open',
          updated_at = now()
        RETURNING
          id,
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          current_window_opened_at as "currentWindowOpenedAt",
          current_window_expires_at as "currentWindowExpiresAt",
          last_inbound_message_at as "lastInboundMessageAt",
          last_outbound_message_at as "lastOutboundMessageAt",
          last_message_id as "lastMessageId",
          state,
          last_meta_conversation_id as "lastMetaConversationId",
          last_meta_conversation_category as "lastMetaConversationCategory",
          last_meta_pricing_category as "lastMetaPricingCategory",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [input.contactId, input.whatsappAccountId, window.openedAt, window.expiresAt, input.lastMessageId ?? null]
    );

    if (!row) {
      throw new Error('Failed to upsert conversation.');
    }

    return row;
  }

  async touchConversationAfterInbound(input: ConversationAfterInboundInput): Promise<ConversationRecord> {
    const row = await this.queryOne<ConversationRow>(
      `
        UPDATE conversations
        SET last_inbound_message_at = $2,
            last_message_id = $3,
            state = $4,
            updated_at = now()
        WHERE id = $1
        RETURNING
          id,
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          current_window_opened_at as "currentWindowOpenedAt",
          current_window_expires_at as "currentWindowExpiresAt",
          last_inbound_message_at as "lastInboundMessageAt",
          last_outbound_message_at as "lastOutboundMessageAt",
          last_message_id as "lastMessageId",
          state,
          last_meta_conversation_id as "lastMetaConversationId",
          last_meta_conversation_category as "lastMetaConversationCategory",
          last_meta_pricing_category as "lastMetaPricingCategory",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [input.conversationId, input.sentAt, input.messageId, input.state ?? 'open']
    );

    if (!row) {
      throw new Error('Failed to update the conversation after inserting an inbound message.');
    }

    return row;
  }

  async touchConversationAfterOutbound(input: ConversationAfterOutboundInput): Promise<ConversationRecord> {
    const row = await this.queryOne<ConversationRow>(
      `
        UPDATE conversations
        SET last_outbound_message_at = $2,
            last_message_id = $3,
            state = $4,
            updated_at = now()
        WHERE id = $1
        RETURNING
          id,
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          current_window_opened_at as "currentWindowOpenedAt",
          current_window_expires_at as "currentWindowExpiresAt",
          last_inbound_message_at as "lastInboundMessageAt",
          last_outbound_message_at as "lastOutboundMessageAt",
          last_message_id as "lastMessageId",
          state,
          last_meta_conversation_id as "lastMetaConversationId",
          last_meta_conversation_category as "lastMetaConversationCategory",
          last_meta_pricing_category as "lastMetaPricingCategory",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [input.conversationId, input.sentAt, input.messageId, input.state ?? 'awaiting_user']
    );

    if (!row) {
      throw new Error('Failed to update the conversation after sending an outbound message.');
    }

    return row;
  }

  async getConversationById(id: string): Promise<ConversationRecord | null> {
    return this.queryOne<ConversationRow>(
      `
        SELECT
          id,
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          current_window_opened_at as "currentWindowOpenedAt",
          current_window_expires_at as "currentWindowExpiresAt",
          last_inbound_message_at as "lastInboundMessageAt",
          last_outbound_message_at as "lastOutboundMessageAt",
          last_message_id as "lastMessageId",
          state,
          last_meta_conversation_id as "lastMetaConversationId",
          last_meta_conversation_category as "lastMetaConversationCategory",
          last_meta_pricing_category as "lastMetaPricingCategory",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM conversations
        WHERE id = $1
      `,
      [id]
    );
  }

  async getConversationByContactAndAccount(contactId: string, whatsappAccountId: string): Promise<ConversationRecord | null> {
    return this.queryOne<ConversationRow>(
      `
        SELECT
          id,
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          current_window_opened_at as "currentWindowOpenedAt",
          current_window_expires_at as "currentWindowExpiresAt",
          last_inbound_message_at as "lastInboundMessageAt",
          last_outbound_message_at as "lastOutboundMessageAt",
          last_message_id as "lastMessageId",
          state,
          last_meta_conversation_id as "lastMetaConversationId",
          last_meta_conversation_category as "lastMetaConversationCategory",
          last_meta_pricing_category as "lastMetaPricingCategory",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM conversations
        WHERE contact_id = $1 AND whatsapp_account_id = $2
      `,
      [contactId, whatsappAccountId]
    );
  }

  async listConversations(input: Readonly<{ limit: number; offset: number }>): Promise<ConversationRecord[]> {
    const result = await this.pool.query<ConversationRow>(
      `
        SELECT
          id,
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          current_window_opened_at as "currentWindowOpenedAt",
          current_window_expires_at as "currentWindowExpiresAt",
          last_inbound_message_at as "lastInboundMessageAt",
          last_outbound_message_at as "lastOutboundMessageAt",
          last_message_id as "lastMessageId",
          state,
          last_meta_conversation_id as "lastMetaConversationId",
          last_meta_conversation_category as "lastMetaConversationCategory",
          last_meta_pricing_category as "lastMetaPricingCategory",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM conversations
        ORDER BY updated_at DESC, created_at DESC
        LIMIT $1 OFFSET $2
      `,
      [input.limit, input.offset]
    );

    return result.rows;
  }

  async insertInboundMessage(input: MessageInsertInput): Promise<RecordInsertResult<MessageRecord>> {
    try {
      const source = input.source ?? 'api';
      const existingBySourceExternalId = await this.getMessageInsertBySourceExternalId(source, input.externalMessageId ?? null);
      if (existingBySourceExternalId) {
        return { record: existingBySourceExternalId, inserted: false };
      }

      if (input.externalMessageId) {
        return this.insertWithFallback<MessageRow>(
        `
          INSERT INTO messages (
            conversation_id,
            contact_id,
            whatsapp_account_id,
            wamid,
            source,
            external_message_id,
            sync_run_id,
            direction,
            message_type,
            text_body,
            payload,
            raw_payload,
            ingestion_metadata,
            context_wamid,
            meta_timestamp,
            sent_at,
            delivered_at,
            read_at,
            failed_at,
            status,
            error_code,
            error_title,
            pricing_category,
            meta_conversation_id,
            updated_at
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::timestamptz,
            CASE WHEN $16::text IN ('accepted', 'sent', 'delivered', 'read') THEN $15::timestamptz ELSE NULL END,
            CASE WHEN $16::text IN ('delivered', 'read') THEN $15::timestamptz ELSE NULL END,
            CASE WHEN $16::text = 'read' THEN $15::timestamptz ELSE NULL END,
            CASE WHEN $16::text = 'failed' THEN $15::timestamptz ELSE NULL END,
            $16::text,
            $17::text,
            $18::text,
            $19::text,
            $20::text,
            now()
          )
          ON CONFLICT (source, external_message_id) WHERE external_message_id IS NOT NULL DO NOTHING
          RETURNING
            id,
            conversation_id as "conversationId",
            contact_id as "contactId",
            whatsapp_account_id as "whatsappAccountId",
            wamid,
            source,
            external_message_id as "externalMessageId",
            sync_run_id as "syncRunId",
            direction,
            message_type as "messageType",
            text_body as "textBody",
            payload,
            raw_payload as "rawPayload",
            ingestion_metadata as "ingestionMetadata",
            context_wamid as "contextWamid",
            meta_timestamp as "metaTimestamp",
            sent_at as "sentAt",
            delivered_at as "deliveredAt",
            read_at as "readAt",
            failed_at as "failedAt",
            status,
            error_code as "errorCode",
            error_title as "errorTitle",
            pricing_category as "pricingCategory",
            meta_conversation_id as "metaConversationId",
            created_at as "createdAt",
            updated_at as "updatedAt"
        `,
        [
          input.conversationId,
          input.contactId,
          input.whatsappAccountId,
          input.wamid,
          source,
          input.externalMessageId,
          input.syncRunId ?? null,
          input.direction,
          input.messageType,
          input.textBody ?? null,
          input.payload ?? {},
          input.rawPayload ?? {},
          input.ingestionMetadata ?? {},
          input.contextWamid ?? null,
          input.metaTimestamp,
          input.status,
          input.errorCode ?? null,
          input.errorTitle ?? null,
          input.pricingCategory ?? null,
          input.metaConversationId ?? null
        ],
        `
          SELECT
            id,
            conversation_id as "conversationId",
            contact_id as "contactId",
            whatsapp_account_id as "whatsappAccountId",
            wamid,
            source,
            external_message_id as "externalMessageId",
            sync_run_id as "syncRunId",
            direction,
            message_type as "messageType",
            text_body as "textBody",
            payload,
            raw_payload as "rawPayload",
            ingestion_metadata as "ingestionMetadata",
            context_wamid as "contextWamid",
            meta_timestamp as "metaTimestamp",
            sent_at as "sentAt",
            delivered_at as "deliveredAt",
            read_at as "readAt",
            failed_at as "failedAt",
            status,
            error_code as "errorCode",
            error_title as "errorTitle",
            pricing_category as "pricingCategory",
            meta_conversation_id as "metaConversationId",
            created_at as "createdAt",
            updated_at as "updatedAt"
          FROM messages
          WHERE wamid = $1
        `,
        [input.wamid]
        );
      }

      return this.insertWithFallback<MessageRow>(
      `
        INSERT INTO messages (
          conversation_id,
          contact_id,
          whatsapp_account_id,
          wamid,
          source,
          external_message_id,
          sync_run_id,
          direction,
          message_type,
          text_body,
          payload,
          raw_payload,
          ingestion_metadata,
          context_wamid,
          meta_timestamp,
          sent_at,
          delivered_at,
          read_at,
          failed_at,
          status,
          error_code,
          error_title,
          pricing_category,
          meta_conversation_id,
          updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::timestamptz,
          CASE WHEN $16::text IN ('accepted', 'sent', 'delivered', 'read') THEN $15::timestamptz ELSE NULL END,
          CASE WHEN $16::text IN ('delivered', 'read') THEN $15::timestamptz ELSE NULL END,
          CASE WHEN $16::text = 'read' THEN $15::timestamptz ELSE NULL END,
          CASE WHEN $16::text = 'failed' THEN $15::timestamptz ELSE NULL END,
          $16::text,
          $17::text,
          $18::text,
          $19::text,
          $20::text,
          now()
        )
        ON CONFLICT (wamid) DO NOTHING
        RETURNING
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [
        input.conversationId,
        input.contactId,
        input.whatsappAccountId,
        input.wamid,
        source,
        input.externalMessageId ?? null,
        input.syncRunId ?? null,
        input.direction,
        input.messageType,
        input.textBody ?? null,
        input.payload ?? {},
        input.rawPayload ?? {},
        input.ingestionMetadata ?? {},
        input.contextWamid ?? null,
        input.metaTimestamp,
        input.status,
        input.errorCode ?? null,
        input.errorTitle ?? null,
        input.pricingCategory ?? null,
        input.metaConversationId ?? null
      ],
      `
        SELECT
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM messages
        WHERE wamid = $1
      `,
      [input.wamid]
      );
    } catch (error) {
      console.error('[pg-store] insertInboundMessage failed', {
        source: input.source ?? 'api',
        wamid: input.wamid,
        externalMessageId: input.externalMessageId ?? null
      });
      throw error;
    }
  }

  async insertOutboundMessage(input: MessageInsertInput): Promise<RecordInsertResult<MessageRecord>> {
    try {
      const source = input.source ?? 'api';
      const existingBySourceExternalId = await this.getMessageInsertBySourceExternalId(source, input.externalMessageId ?? null);
      if (existingBySourceExternalId) {
        return { record: existingBySourceExternalId, inserted: false };
      }

      if (input.externalMessageId) {
        return this.insertWithFallback<MessageRow>(
        `
          INSERT INTO messages (
            conversation_id,
            contact_id,
            whatsapp_account_id,
            wamid,
            source,
            external_message_id,
            sync_run_id,
            direction,
            message_type,
            text_body,
            payload,
            raw_payload,
            ingestion_metadata,
            context_wamid,
            meta_timestamp,
            sent_at,
            delivered_at,
            read_at,
            failed_at,
            status,
            error_code,
            error_title,
            pricing_category,
            meta_conversation_id,
            updated_at
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::timestamptz,
            CASE WHEN $16::text IN ('accepted', 'sent', 'delivered', 'read') THEN $15::timestamptz ELSE NULL END,
            CASE WHEN $16::text IN ('delivered', 'read') THEN $15::timestamptz ELSE NULL END,
            CASE WHEN $16::text = 'read' THEN $15::timestamptz ELSE NULL END,
            CASE WHEN $16::text = 'failed' THEN $15::timestamptz ELSE NULL END,
            $16::text,
            $17::text,
            $18::text,
            $19::text,
            $20::text,
            now()
          )
          ON CONFLICT (source, external_message_id) WHERE external_message_id IS NOT NULL DO NOTHING
          RETURNING
            id,
            conversation_id as "conversationId",
            contact_id as "contactId",
            whatsapp_account_id as "whatsappAccountId",
            wamid,
            source,
            external_message_id as "externalMessageId",
            sync_run_id as "syncRunId",
            direction,
            message_type as "messageType",
            text_body as "textBody",
            payload,
            raw_payload as "rawPayload",
            ingestion_metadata as "ingestionMetadata",
            context_wamid as "contextWamid",
            meta_timestamp as "metaTimestamp",
            sent_at as "sentAt",
            delivered_at as "deliveredAt",
            read_at as "readAt",
            failed_at as "failedAt",
            status,
            error_code as "errorCode",
            error_title as "errorTitle",
            pricing_category as "pricingCategory",
            meta_conversation_id as "metaConversationId",
            created_at as "createdAt",
            updated_at as "updatedAt"
        `,
        [
          input.conversationId,
          input.contactId,
          input.whatsappAccountId,
          input.wamid,
          source,
          input.externalMessageId,
          input.syncRunId ?? null,
          input.direction,
          input.messageType,
          input.textBody ?? null,
          input.payload ?? {},
          input.rawPayload ?? {},
          input.ingestionMetadata ?? {},
          input.contextWamid ?? null,
          input.metaTimestamp,
          input.status,
          input.errorCode ?? null,
          input.errorTitle ?? null,
          input.pricingCategory ?? null,
          input.metaConversationId ?? null
        ],
        `
          SELECT
            id,
            conversation_id as "conversationId",
            contact_id as "contactId",
            whatsapp_account_id as "whatsappAccountId",
            wamid,
            source,
            external_message_id as "externalMessageId",
            sync_run_id as "syncRunId",
            direction,
            message_type as "messageType",
            text_body as "textBody",
            payload,
            raw_payload as "rawPayload",
            ingestion_metadata as "ingestionMetadata",
            context_wamid as "contextWamid",
            meta_timestamp as "metaTimestamp",
            sent_at as "sentAt",
            delivered_at as "deliveredAt",
            read_at as "readAt",
            failed_at as "failedAt",
            status,
            error_code as "errorCode",
            error_title as "errorTitle",
            pricing_category as "pricingCategory",
            meta_conversation_id as "metaConversationId",
            created_at as "createdAt",
            updated_at as "updatedAt"
          FROM messages
          WHERE wamid = $1
        `,
        [input.wamid]
        );
      }

      return this.insertWithFallback<MessageRow>(
      `
        INSERT INTO messages (
          conversation_id,
          contact_id,
          whatsapp_account_id,
          wamid,
          source,
          external_message_id,
          sync_run_id,
          direction,
          message_type,
          text_body,
          payload,
          raw_payload,
          ingestion_metadata,
          context_wamid,
          meta_timestamp,
          sent_at,
          delivered_at,
          read_at,
          failed_at,
          status,
          error_code,
          error_title,
          pricing_category,
          meta_conversation_id,
          updated_at
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::timestamptz,
          CASE WHEN $16::text IN ('accepted', 'sent', 'delivered', 'read') THEN $15::timestamptz ELSE NULL END,
          CASE WHEN $16::text IN ('delivered', 'read') THEN $15::timestamptz ELSE NULL END,
          CASE WHEN $16::text = 'read' THEN $15::timestamptz ELSE NULL END,
          CASE WHEN $16::text = 'failed' THEN $15::timestamptz ELSE NULL END,
          $16::text,
          $17::text,
          $18::text,
          $19::text,
          $20::text,
          now()
        )
        ON CONFLICT (wamid) DO NOTHING
        RETURNING
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [
        input.conversationId,
        input.contactId,
        input.whatsappAccountId,
        input.wamid,
        source,
        input.externalMessageId ?? null,
        input.syncRunId ?? null,
        input.direction,
        input.messageType,
        input.textBody ?? null,
        input.payload ?? {},
        input.rawPayload ?? {},
        input.ingestionMetadata ?? {},
        input.contextWamid ?? null,
        input.metaTimestamp,
        input.status,
        input.errorCode ?? null,
        input.errorTitle ?? null,
        input.pricingCategory ?? null,
        input.metaConversationId ?? null
      ],
      `
        SELECT
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM messages
        WHERE wamid = $1
      `,
      [input.wamid]
      );
    } catch (error) {
      console.error('[pg-store] insertOutboundMessage failed', {
        source: input.source ?? 'api',
        wamid: input.wamid,
        externalMessageId: input.externalMessageId ?? null
      });
      throw error;
    }
  }

  async getMessageById(id: string): Promise<MessageRecord | null> {
    return this.queryOne<MessageRow>(
      `
        SELECT
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM messages
        WHERE id = $1
      `,
      [id]
    );
  }

  async getMessageByWamid(wamid: string): Promise<MessageRecord | null> {
    return this.queryOne<MessageRow>(
      `
        SELECT
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM messages
        WHERE wamid = $1
      `,
      [wamid]
    );
  }

  async listMessagesByConversation(input: Readonly<{ conversationId: string; limit: number; offset: number }>): Promise<MessageRecord[]> {
    const result = await this.pool.query<MessageRow>(
      `
        SELECT
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM messages
        WHERE conversation_id = $1
        ORDER BY meta_timestamp ASC, created_at ASC
        LIMIT $2 OFFSET $3
      `,
      [input.conversationId, input.limit, input.offset]
    );

    return result.rows;
  }

  async createOutboundIntent(input: OutboundIntentInsertInput): Promise<OutboundMessageRecord> {
    const row = await this.queryOne<OutboundMessageRow>(
      `
        INSERT INTO outbound_messages (
          conversation_id,
          contact_id,
          kind,
          request_payload,
          status,
          updated_at
        )
        VALUES ($1, $2, $3, $4, 'queued', now())
        RETURNING
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          kind,
          request_payload as "requestPayload",
          status,
          meta_response as "metaResponse",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [input.conversationId, input.contactId, input.kind, input.requestPayload]
    );

    if (!row) {
      throw new Error('Failed to create an outbound message intent.');
    }

    return row;
  }

  async updateOutboundIntent(input: OutboundIntentUpdateInput): Promise<OutboundMessageRecord> {
    const row = await this.queryOne<OutboundMessageRow>(
      `
        UPDATE outbound_messages
        SET status = $2,
            meta_response = $3,
            updated_at = now()
        WHERE id = $1
        RETURNING
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          kind,
          request_payload as "requestPayload",
          status,
          meta_response as "metaResponse",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [input.id, input.status, input.metaResponse ?? null]
    );

    if (!row) {
      throw new Error('Failed to update the outbound message intent.');
    }

    return row;
  }

  async recordMessageStatusEvent(input: StatusEventInsertInput): Promise<RecordInsertResult<MessageStatusEventRecord>> {
    const dedupeKey = `${input.wamid}:${input.status}:${input.eventTimestamp.toISOString()}`;
    return this.insertWithFallback<MessageStatusEventRow>(
      `
        INSERT INTO message_status_events (
          message_id,
          wamid,
          status,
          event_timestamp,
          pricing,
          conversation,
          errors,
          raw_payload,
          dedupe_key
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (dedupe_key) DO NOTHING
        RETURNING
          id,
          message_id as "messageId",
          wamid,
          status,
          event_timestamp as "eventTimestamp",
          pricing,
          conversation,
          errors,
          raw_payload as "rawPayload",
          dedupe_key as "dedupeKey",
          created_at as "createdAt"
      `,
      [
        input.messageId ?? null,
        input.wamid,
        input.status,
        input.eventTimestamp,
        input.pricing ?? {},
        input.conversation ?? {},
        input.errors ?? [],
        input.rawPayload ?? {},
        dedupeKey
      ],
      `
        SELECT
          id,
          message_id as "messageId",
          wamid,
          status,
          event_timestamp as "eventTimestamp",
          pricing,
          conversation,
          errors,
          raw_payload as "rawPayload",
          dedupe_key as "dedupeKey",
          created_at as "createdAt"
        FROM message_status_events
        WHERE dedupe_key = $1
      `,
      [dedupeKey]
    );
  }

  async applyMessageStatusUpdate(input: MessageStatusUpdateInput): Promise<MessageRecord | null> {
    const message = await this.getMessageByWamid(input.wamid);
    if (!message) {
      return null;
    }

    const nextStatus = mergeMessageStatus(message.status, input.status);
    const patch = statusTimestampPatch(input.status, input.eventTimestamp);

    const row = await this.queryOne<MessageRow>(
      `
        UPDATE messages
        SET status = $2,
            sent_at = COALESCE(sent_at, $3),
            delivered_at = COALESCE(delivered_at, $4),
            read_at = COALESCE(read_at, $5),
            failed_at = COALESCE(failed_at, $6),
            error_code = COALESCE(error_code, $7),
            error_title = COALESCE(error_title, $8),
            pricing_category = COALESCE(pricing_category, $9),
            meta_conversation_id = COALESCE(meta_conversation_id, $10),
            updated_at = now()
        WHERE wamid = $1
        RETURNING
          id,
          conversation_id as "conversationId",
          contact_id as "contactId",
          whatsapp_account_id as "whatsappAccountId",
          wamid,
          source,
          external_message_id as "externalMessageId",
          sync_run_id as "syncRunId",
          direction,
          message_type as "messageType",
          text_body as "textBody",
          payload,
          raw_payload as "rawPayload",
          ingestion_metadata as "ingestionMetadata",
          context_wamid as "contextWamid",
          meta_timestamp as "metaTimestamp",
          sent_at as "sentAt",
          delivered_at as "deliveredAt",
          read_at as "readAt",
          failed_at as "failedAt",
          status,
          error_code as "errorCode",
          error_title as "errorTitle",
          pricing_category as "pricingCategory",
          meta_conversation_id as "metaConversationId",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [
        input.wamid,
        nextStatus,
        patch.sentAt ?? null,
        patch.deliveredAt ?? null,
        patch.readAt ?? null,
        patch.failedAt ?? null,
        input.errorCode ?? null,
        input.errorTitle ?? null,
        input.pricingCategory ?? null,
        input.metaConversationId ?? null
      ]
    );

    if (!row) {
      return null;
    }

    if (input.metaConversationId || input.pricingCategory || input.lastMetaConversationCategory) {
      await this.pool.query(
        `
          UPDATE conversations
          SET last_meta_conversation_id = COALESCE(last_meta_conversation_id, $2),
              last_meta_conversation_category = COALESCE(last_meta_conversation_category, $3),
              last_meta_pricing_category = COALESCE(last_meta_pricing_category, $4),
              updated_at = now()
          WHERE id = $1
        `,
        [
          message.conversationId,
          input.metaConversationId ?? null,
          input.lastMetaConversationCategory ?? input.pricingCategory ?? null,
          input.pricingCategory ?? null
        ]
      );
    }

    return row;
  }

  async getTemplateByNameAndLanguage(name: string, languageCode: string): Promise<TemplateRecord | null> {
    return this.queryOne<TemplateRow>(
      `
        SELECT
          id,
          name,
          language_code as "languageCode",
          category,
          status,
          components,
          last_synced_at as "lastSyncedAt",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM templates
        WHERE name = $1 AND language_code = $2
      `,
      [name, languageCode]
    );
  }

  async listTemplates(input: Readonly<{ limit: number; offset: number }>): Promise<TemplateRecord[]> {
    const result = await this.pool.query<TemplateRow>(
      `
        SELECT
          id,
          name,
          language_code as "languageCode",
          category,
          status,
          components,
          last_synced_at as "lastSyncedAt",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM templates
        ORDER BY updated_at DESC, created_at DESC
        LIMIT $1 OFFSET $2
      `,
      [input.limit, input.offset]
    );

    return result.rows;
  }

  async upsertTemplate(input: TemplateUpsertInput): Promise<TemplateRecord> {
    const row = await this.queryOne<TemplateRow>(
      `
        INSERT INTO templates (
          name,
          language_code,
          category,
          status,
          components,
          last_synced_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, now())
        ON CONFLICT (name, language_code) DO UPDATE SET
          category = EXCLUDED.category,
          status = EXCLUDED.status,
          components = EXCLUDED.components,
          last_synced_at = EXCLUDED.last_synced_at,
          updated_at = now()
        RETURNING
          id,
          name,
          language_code as "languageCode",
          category,
          status,
          components,
          last_synced_at as "lastSyncedAt",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [
        input.name,
        input.languageCode,
        input.category ?? null,
        input.status,
        input.components ?? [],
        input.lastSyncedAt ?? null
      ]
    );

    if (!row) {
      throw new Error('Failed to upsert template.');
    }

    return row;
  }

  async createWebSyncRun(input: WebSyncRunInsertInput): Promise<WebSyncRunRecord> {
    const row = await this.queryOne<WebSyncRunRecord>(
      `
        INSERT INTO web_sync_runs (
          source,
          diagnostics
        )
        VALUES ($1, $2)
        RETURNING
          id,
          source,
          started_at as "startedAt",
          finished_at as "finishedAt",
          status,
          diagnostics
      `,
      [input.source, input.diagnostics ?? {}]
    );

    if (!row) {
      throw new Error('Failed to create web sync run.');
    }

    return row;
  }

  async updateWebSyncRun(input: WebSyncRunUpdateInput): Promise<WebSyncRunRecord | null> {
    return this.queryOne<WebSyncRunRecord>(
      `
        UPDATE web_sync_runs
        SET status = $2,
            diagnostics = COALESCE($3, diagnostics),
            finished_at = COALESCE($4, finished_at)
        WHERE id = $1
        RETURNING
          id,
          source,
          started_at as "startedAt",
          finished_at as "finishedAt",
          status,
          diagnostics
      `,
      [input.id, input.status, input.diagnostics ?? null, input.finishedAt ?? null]
    );
  }

  async upsertWebSyncCheckpoint(input: WebSyncCheckpointUpsertInput): Promise<WebSyncCheckpointRecord> {
    const row = await this.queryOne<WebSyncCheckpointRecord>(
      `
        INSERT INTO web_sync_checkpoints (
          source,
          external_chat_id,
          last_external_message_id,
          last_synced_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, now())
        ON CONFLICT (source, external_chat_id) DO UPDATE SET
          last_external_message_id = EXCLUDED.last_external_message_id,
          last_synced_at = EXCLUDED.last_synced_at,
          updated_at = now()
        RETURNING
          id,
          source,
          external_chat_id as "externalChatId",
          last_external_message_id as "lastExternalMessageId",
          last_synced_at as "lastSyncedAt",
          created_at as "createdAt",
          updated_at as "updatedAt"
      `,
      [input.source, input.externalChatId, input.lastExternalMessageId ?? null, input.lastSyncedAt ?? new Date()]
    );

    if (!row) {
      throw new Error('Failed to upsert web sync checkpoint.');
    }

    return row;
  }

  async getWebSyncCheckpoint(source: 'whatsapp-web', externalChatId: string): Promise<WebSyncCheckpointRecord | null> {
    return this.queryOne<WebSyncCheckpointRecord>(
      `
        SELECT
          id,
          source,
          external_chat_id as "externalChatId",
          last_external_message_id as "lastExternalMessageId",
          last_synced_at as "lastSyncedAt",
          created_at as "createdAt",
          updated_at as "updatedAt"
        FROM web_sync_checkpoints
        WHERE source = $1 AND external_chat_id = $2
      `,
      [source, externalChatId]
    );
  }
}
