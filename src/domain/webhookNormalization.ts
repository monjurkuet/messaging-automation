import { z } from 'zod';
import { ValidationError } from './errors.js';
import { asJsonArray, asJsonObject } from './status.js';
import type {
  JsonObject,
  MessageStatus,
  NormalizedWebhookEvent
} from './types.js';

const webhookEnvelopeSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      id: z.string().min(1),
      changes: z.array(
        z.object({
          field: z.string().optional(),
          value: z.record(z.string(), z.unknown())
        })
      ).default([])
    })
  ).default([])
}).passthrough();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toStringOrNull(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value;
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  return null;
}

function requireString(value: unknown, message: string): string {
  const parsed = toStringOrNull(value);
  if (!parsed) {
    throw new ValidationError(message);
  }

  return parsed;
}

function parseMetaTimestamp(value: unknown): Date {
  const timestamp = toStringOrNull(value);
  if (!timestamp) {
    throw new ValidationError('Webhook payload is missing a valid Meta timestamp.');
  }

  const parsed = Number(timestamp);
  if (!Number.isFinite(parsed)) {
    throw new ValidationError('Webhook payload contained an invalid Meta timestamp.');
  }

  return new Date(parsed * 1000);
}

function parseStatus(value: unknown): MessageStatus {
  const parsed = toStringOrNull(value);
  if (
    parsed === 'received' ||
    parsed === 'accepted' ||
    parsed === 'sent' ||
    parsed === 'delivered' ||
    parsed === 'read' ||
    parsed === 'failed'
  ) {
    return parsed;
  }

  throw new ValidationError(`Unsupported WhatsApp message status: ${String(value)}`);
}

function extractProfileName(contacts: unknown): string | null {
  if (!Array.isArray(contacts) || contacts.length === 0) {
    return null;
  }

  const firstContact = contacts[0];
  if (!isRecord(firstContact)) {
    return null;
  }

  const profile = firstContact.profile;
  if (isRecord(profile)) {
    return toStringOrNull(profile.name);
  }

  return toStringOrNull(firstContact.profile_name);
}

function extractMessageText(value: Record<string, unknown>): string | null {
  const text = value.text;
  if (isRecord(text)) {
    return toStringOrNull(text.body);
  }

  return null;
}

function extractContextWamid(value: Record<string, unknown>): string | null {
  const context = value.context;
  if (isRecord(context)) {
    return toStringOrNull(context.id);
  }

  return null;
}

function contactMetadata(value: Record<string, unknown>): JsonObject {
  const contacts = value.contacts;
  if (!Array.isArray(contacts) || contacts.length === 0) {
    return {};
  }

  const firstContact = contacts[0];
  if (!isRecord(firstContact)) {
    return {};
  }

  return firstContact as JsonObject;
}

export function normalizeWebhookPayload(payload: unknown): NormalizedWebhookEvent[] {
  const parsed = webhookEnvelopeSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('Unsupported or malformed WhatsApp webhook payload.');
  }

  const events: NormalizedWebhookEvent[] = [];

  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      const value = change.value;
      const metadata = isRecord(value.metadata) ? value.metadata : {};
      const phoneNumberId = requireString(metadata.phone_number_id ?? value.phone_number_id, 'Webhook payload is missing metadata.phone_number_id.');

      const messages = asJsonArray(value.messages);
      for (const message of messages) {
        if (!isRecord(message)) {
          continue;
        }

        const waId = requireString(message.from, 'Inbound WhatsApp message is missing the sender wa_id.');
        const messageWamid = requireString(message.id, 'Inbound WhatsApp message is missing the wamid.');
        const messageType = requireString(message.type, 'Inbound WhatsApp message is missing the message type.');
        const metaTimestamp = parseMetaTimestamp(message.timestamp);

        events.push({
          kind: 'message.received',
          source: 'whatsapp',
          wabaId: entry.id,
          phoneNumberId,
          waId,
          profileName: extractProfileName(value.contacts),
          messageWamid,
          messageType,
          textBody: extractMessageText(message),
          contextWamid: extractContextWamid(message),
          metaTimestamp,
          contactMetadata: contactMetadata(value),
          contactProfile: contactMetadata(value),
          rawPayload: message as JsonObject
        });
      }

      const statuses = asJsonArray(value.statuses);
      for (const status of statuses) {
        if (!isRecord(status)) {
          continue;
        }

        const messageWamid = requireString(status.id, 'Status webhook payload is missing the wamid.');
        const statusValue = parseStatus(status.status);
        const metaTimestamp = parseMetaTimestamp(status.timestamp);

        events.push({
          kind: 'message.status',
          source: 'whatsapp',
          phoneNumberId,
          messageWamid,
          status: statusValue,
          metaTimestamp,
          recipientId: toStringOrNull(status.recipient_id),
          pricing: asJsonObject(status.pricing),
          conversation: asJsonObject(status.conversation),
          errors: asJsonArray(status.errors),
          rawPayload: status as JsonObject
        });
      }
    }
  }

  return events;
}
