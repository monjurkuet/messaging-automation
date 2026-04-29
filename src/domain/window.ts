import { ConversationWindowClosedError } from './errors.js';
import type { ConversationRecord } from './types.js';

export const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type ConversationWindow = Readonly<{
  openedAt: Date;
  expiresAt: Date;
}>;

export function openConversationWindow(inboundAt: Date): ConversationWindow {
  return {
    openedAt: inboundAt,
    expiresAt: new Date(inboundAt.getTime() + CUSTOMER_SERVICE_WINDOW_MS)
  };
}

export function isConversationWindowOpen(conversation: Pick<ConversationRecord, 'currentWindowExpiresAt'>, now = new Date()): boolean {
  if (!conversation.currentWindowExpiresAt) {
    return false;
  }

  return now.getTime() < conversation.currentWindowExpiresAt.getTime();
}

export function assertConversationWindowOpen(conversation: Pick<ConversationRecord, 'currentWindowExpiresAt'>, now = new Date()): void {
  if (!isConversationWindowOpen(conversation, now)) {
    throw new ConversationWindowClosedError();
  }
}

