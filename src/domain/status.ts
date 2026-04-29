import type { JsonArray, JsonObject, MessageStatus } from './types.js';

const statusPriority: Record<MessageStatus, number> = {
  received: 10,
  accepted: 20,
  sent: 30,
  delivered: 40,
  read: 50,
  failed: 60
};

export function mergeMessageStatus(current: MessageStatus, incoming: MessageStatus): MessageStatus {
  if (current === 'read') {
    return current;
  }

  if (incoming === 'failed') {
    return 'failed';
  }

  if (current === 'failed') {
    return current;
  }

  return statusPriority[incoming] >= statusPriority[current] ? incoming : current;
}

export function statusTimestampPatch(status: MessageStatus, eventTimestamp: Date): Readonly<{
  sentAt?: Date;
  deliveredAt?: Date;
  readAt?: Date;
  failedAt?: Date;
}> {
  if (status === 'sent') {
    return { sentAt: eventTimestamp };
  }

  if (status === 'delivered') {
    return { sentAt: eventTimestamp, deliveredAt: eventTimestamp };
  }

  if (status === 'read') {
    return { sentAt: eventTimestamp, deliveredAt: eventTimestamp, readAt: eventTimestamp };
  }

  if (status === 'failed') {
    return { failedAt: eventTimestamp };
  }

  return {};
}

export function asJsonObject(value: unknown): JsonObject {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }

  return {};
}

export function asJsonArray(value: unknown): JsonArray {
  if (Array.isArray(value)) {
    return value as JsonArray;
  }

  return [];
}

