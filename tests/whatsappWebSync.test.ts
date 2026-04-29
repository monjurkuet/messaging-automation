import { describe, expect, it } from 'vitest';
import { inferMessageDirection, isArchivedSummaryLabel, syntheticMessageKey, syntheticWamid } from '../src/services/whatsappWebSyncService.js';

describe('WhatsAppWebSyncService', () => {
  it('derives stable synthetic message identifiers', async () => {
    const sentAt = new Date('2026-04-26T08:00:00.000Z');
    const key = syntheticMessageKey('15550001111', sentAt, 'hello from whatsapp web', 0);

    expect(key).toHaveLength(64);
    expect(syntheticWamid(key)).toMatch(/^waweb\./);
  });

  it('infers inbound/outbound direction from horizontal position', async () => {
    expect(inferMessageDirection(100, 1000)).toBe('inbound');
    expect(inferMessageDirection(900, 1000)).toBe('outbound');
  });

  it('detects archived container labels', async () => {
    expect(isArchivedSummaryLabel('Archived')).toBe(true);
    expect(isArchivedSummaryLabel('Archived (23)')).toBe(true);
    expect(isArchivedSummaryLabel('Alice Johnson')).toBe(false);
  });
});
