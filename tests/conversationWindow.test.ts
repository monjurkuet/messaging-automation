import { describe, expect, it } from 'vitest';
import { ConversationWindowClosedError } from '../src/domain/errors.js';
import { assertConversationWindowOpen, isConversationWindowOpen, openConversationWindow } from '../src/domain/window.js';

describe('conversation window', () => {
  it('opens for 24 hours after inbound activity', () => {
    const inboundAt = new Date('2026-04-26T00:00:00.000Z');
    const window = openConversationWindow(inboundAt);

    expect(window.openedAt.toISOString()).toBe('2026-04-26T00:00:00.000Z');
    expect(window.expiresAt.toISOString()).toBe('2026-04-27T00:00:00.000Z');
    expect(isConversationWindowOpen({ currentWindowExpiresAt: window.expiresAt }, new Date('2026-04-26T12:00:00.000Z'))).toBe(true);
  });

  it('rejects free-form sends after expiry', () => {
    const window = openConversationWindow(new Date('2026-04-26T00:00:00.000Z'));

    expect(isConversationWindowOpen({ currentWindowExpiresAt: window.expiresAt }, new Date('2026-04-27T00:00:00.001Z'))).toBe(false);
    expect(() =>
      assertConversationWindowOpen(
        {
          currentWindowExpiresAt: window.expiresAt
        },
        new Date('2026-04-27T00:00:00.001Z')
      )
    ).toThrow(ConversationWindowClosedError);
  });
});

