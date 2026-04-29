import crypto from 'node:crypto';
import type { Browser, Page } from 'puppeteer-core';
import type { MessagingStore } from '../domain/store.js';
import type { JsonObject } from '../domain/types.js';

export type WhatsAppWebSyncContact = Readonly<{
  waId: string;
  profileName: string | null;
  seenAt: Date;
  metadata: JsonObject;
}>;

export type WhatsAppWebSyncMessage = Readonly<{
  contactWaId: string;
  profileName: string | null;
  messageKey: string;
  externalMessageId: string;
  messageType: string;
  textBody: string | null;
  sentAt: Date;
  direction: 'inbound' | 'outbound';
  payload: JsonObject;
}>;

export type WhatsAppWebSyncChat = Readonly<{
  contact: WhatsAppWebSyncContact;
  messages: WhatsAppWebSyncMessage[];
}>;

export type WhatsAppWebSyncResult = Readonly<{
  chatsProcessed: number;
  contactsUpserted: number;
  conversationsUpserted: number;
  messagesUpserted: number;
  diagnostics: WhatsAppWebDiagnostics;
}>;

export type WhatsAppWebDiagnostics = Readonly<{
  pageUrl: string;
  pageTitle: string;
  chatRowCount: number;
  messageContainerCount: number;
  qrVisible: boolean;
  loginPromptVisible: boolean;
  sidebarVisible: boolean;
}>;

export type WhatsAppWebSyncOptions = Readonly<{
  accountPhoneNumberId: string;
  maxChats?: number;
  maxScrollRoundsPerChat?: number;
  syncRunId?: string | null;
  includeArchivedChats?: boolean;
}>;

type ChatSummary = Readonly<{
  index: number;
  name: string;
  externalChatId: string;
  rawLabel: string;
  isArchivedContainer: boolean;
}>;

type ExtractedMessage = Readonly<{
  externalMessageId: string;
  textBody: string | null;
  direction: 'inbound' | 'outbound';
  sentAt: Date;
  payload: JsonObject;
}>;

type ExtractedMessageNode = Readonly<{
  index: number;
  dataId: string | null;
  prePlain: string | null;
  text: string | null;
  fallbackText: string;
  hasMedia: boolean;
  hasDocument: boolean;
  hasSticker: boolean;
  hasSystemTag: boolean;
  className: string;
  centerX: number;
  viewportWidth: number;
}>;

function toJsonObject(value: unknown): JsonObject {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as JsonObject;
  }

  return {};
}

function parseDate(value: string | number | null | undefined): Date {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value);
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return new Date();
}

function truncateText(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 1)}…`;
}

function sha1Hex(value: string): string {
  return crypto.createHash('sha1').update(value).digest('hex');
}

export function syntheticMessageKey(contactWaId: string, sentAt: Date, textBody: string | null, index: number): string {
  return crypto.createHash('sha256').update(`${contactWaId}:${sentAt.toISOString()}:${textBody ?? ''}:${index}`).digest('hex');
}

export function syntheticWamid(messageKey: string): string {
  return `waweb.${messageKey.slice(0, 32)}`;
}

function normalizeChatValue(value: string | null | undefined): string {
  return value?.trim() || '';
}

function cleanMessageText(value: string | null | undefined): string {
  const normalized = normalizeChatValue(value);
  if (!normalized) {
    return '';
  }

  return normalized
    .replace(/^(tail-(?:in|out)\b)+/gi, '')
    .replace(/\bmsg-dblcheck\b/gi, '')
    .replace(/\b(?:you deleted this message|recalled)\b/gi, '')
    .replace(/\b\d{1,2}:\d{2}\s?(?:AM|PM)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanProfileName(value: string): string {
  const stripped = value
    .replace(/default-contact-refreshed/gi, '')
    .replace(/status-(dblcheck|check)/gi, '')
    .replace(/wds-ic-[a-z-]+/gi, '')
    .replace(/archive-refreshed/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || 'Unknown chat';
}

function shouldSkipMessageByCheckpoint(externalMessageId: string, checkpointLastExternalMessageId: string | null): boolean {
  return checkpointLastExternalMessageId === externalMessageId;
}

function normalizeExternalChatId(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

export function isArchivedSummaryLabel(value: string): boolean {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return normalized === 'archived' || /^archived\s*\(\d+\)$/.test(normalized);
}

function deriveWaIdFromChat(externalChatId: string, profileName: string, rawLabel: string): string {
  const candidate = `${profileName} ${rawLabel}`;
  const phoneMatch = candidate.match(/\+?\d[\d\s-]{7,}\d/);
  if (phoneMatch?.[0]) {
    return phoneMatch[0].replace(/[^\d+]/g, '');
  }

  return sha1Hex(externalChatId).slice(0, 15);
}

function parsePrePlainTimestamp(prePlain: string | null): Date | null {
  if (!prePlain) {
    return null;
  }

  const match = prePlain.match(/^\[([^\]]+)\]/);
  if (!match?.[1]) {
    return null;
  }

  const parsed = new Date(match[1]);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

export function inferMessageDirection(centerX: number, viewportWidth: number): 'inbound' | 'outbound' {
  return centerX > viewportWidth / 2 ? 'outbound' : 'inbound';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isDetachedNodeError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const message = error.message.toLowerCase();
  return message.includes('node is detached') || message.includes('execution context was destroyed');
}

async function maybeWaitForWhatsAppReady(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const text = document.body?.innerText ?? '';
    const chatRows = document.querySelectorAll('div[data-testid="cell-frame-container"], div[role="row"]').length;
    const qrVisible =
      document.querySelector('[data-testid="qrcode"]') !== null ||
      Array.from(document.querySelectorAll('canvas')).some((node) => (node.getAttribute('aria-label') ?? '').toLowerCase().includes('qr'));

    return (
      chatRows > 0 ||
      qrVisible ||
      text.includes('Scan the QR code') ||
      text.includes('Use WhatsApp on your computer') ||
      text.includes('Keep your phone connected')
    );
  }, { timeout: 30_000 });
}

function deriveStableChatFallbackId(name: string, rawLabel: string): string {
  const stableSeed = `${normalizeChatValue(name).toLowerCase()}:${normalizeChatValue(rawLabel).toLowerCase()}`;
  return `chat:${sha1Hex(stableSeed).slice(0, 16)}`;
}

async function collectDiagnostics(page: Page): Promise<WhatsAppWebDiagnostics> {
  return page.evaluate(() => {
    const bodyText = document.body?.innerText ?? '';
    const chatRowCount = document.querySelectorAll('div[data-testid="cell-frame-container"], div[role="row"]').length;
    const messageContainerCount = document.querySelectorAll('div[data-testid="msg-container"]').length;

    const qrVisible =
      document.querySelector('[data-testid="qrcode"]') !== null ||
      Array.from(document.querySelectorAll('canvas')).some((node) => (node.getAttribute('aria-label') ?? '').toLowerCase().includes('qr'));

    const loginPromptVisible =
      bodyText.includes('Scan the QR code') ||
      bodyText.includes('Use WhatsApp on your computer') ||
      bodyText.includes('Keep your phone connected');

    const sidebarVisible =
      document.querySelector('#pane-side') !== null ||
      document.querySelector('div[aria-label="Chat list"]') !== null ||
      document.querySelector('[data-testid="chat-list-search"]') !== null;

    return {
      pageUrl: location.href,
      pageTitle: document.title,
      chatRowCount,
      messageContainerCount,
      qrVisible,
      loginPromptVisible,
      sidebarVisible
    };
  });
}

async function waitForConversationReady(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const hasMain = document.querySelector('#main') !== null;
    const msgCount = document.querySelectorAll('div[data-testid="msg-container"], div.message-in, div.message-out').length;
    const composerVisible =
      document.querySelector('footer [contenteditable="true"]') !== null ||
      document.querySelector('#main [contenteditable="true"]') !== null;

    return hasMain && (msgCount > 0 || composerVisible);
  }, { timeout: 8_000 });
}

async function waitForActiveChat(page: Page, expectedProfileName: string): Promise<void> {
  const expected = expectedProfileName.trim().toLowerCase();
  if (!expected) {
    return;
  }

  await page.waitForFunction((targetName) => {
    const headerText = (
      document.querySelector('#main header')?.textContent ??
      document.querySelector('#main')?.textContent ??
      ''
    )
      .replace(/\s+/g, ' ')
      .toLowerCase();

    return headerText.includes(targetName);
  }, { timeout: 6_000 }, expected).catch(() => {
    // Header matching can fail on localized/abbreviated names; continue with generic readiness checks.
  });
}

export class WhatsAppWebSyncService {
  constructor(
    private readonly store: MessagingStore,
    private readonly options: WhatsAppWebSyncOptions
  ) {}

  async sync(browser: Browser): Promise<WhatsAppWebSyncResult> {
    let page = await this.findWhatsAppPage(browser);
    if (!page) {
      page = await browser.newPage();
      await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded' });
    }

    return this.syncPage(page);
  }

  async syncPage(page: Page): Promise<WhatsAppWebSyncResult> {
    await maybeWaitForWhatsAppReady(page);
    const diagnostics = await collectDiagnostics(page);
    const syncRun = await this.store.createWebSyncRun({
      source: 'whatsapp-web',
      diagnostics
    });

    if (diagnostics.qrVisible || diagnostics.loginPromptVisible) {
      await this.store.updateWebSyncRun({
        id: syncRun.id,
        status: 'failed',
        diagnostics,
        finishedAt: new Date()
      });
      throw new Error(`WhatsApp Web is not logged in for this Chrome debugging session. Diagnostics: ${JSON.stringify(diagnostics)}`);
    }

    if (diagnostics.chatRowCount === 0 && !diagnostics.sidebarVisible) {
      await this.store.updateWebSyncRun({
        id: syncRun.id,
        status: 'failed',
        diagnostics,
        finishedAt: new Date()
      });
      throw new Error(
        `No WhatsApp chat UI detected in attached browser session (likely wrong profile/session). Diagnostics: ${JSON.stringify(diagnostics)}`
      );
    }

    const chats = await this.extractChats(page);

    let contactsUpserted = 0;
    let conversationsUpserted = 0;
    let messagesUpserted = 0;
    let chatsWithMessages = 0;
    let chatsWithoutMessages = 0;
    const chatDiagnostics: JsonObject[] = [];

    try {
      for (const chat of chats) {
        const externalChatId = normalizeExternalChatId(chat.contact.metadata.externalChatId, chat.contact.waId);
        const account = await this.getAccountForChat();
        const checkpoint = await this.store.getWebSyncCheckpoint('whatsapp-web', externalChatId);
        const contact = await this.store.upsertContact({
          waId: chat.contact.waId,
          profileName: chat.contact.profileName,
          source: 'whatsapp-web',
          externalChatId,
          metadata: {
            ...chat.contact.metadata,
            source: 'whatsapp-web'
          },
          seenAt: chat.contact.seenAt
        });
        contactsUpserted += 1;

        const conversation = await this.store.upsertConversationForInbound({
          contactId: contact.id,
          whatsappAccountId: account.id,
          inboundAt: chat.messages[chat.messages.length - 1]?.sentAt ?? chat.contact.seenAt,
          lastMessageId: null
        });
        conversationsUpserted += 1;

        if (chat.messages.length > 0) {
          chatsWithMessages += 1;
        } else {
          chatsWithoutMessages += 1;
        }

        const newestMessage = chat.messages[chat.messages.length - 1] ?? null;
        const insertedResult = await this.persistChatMessages(
          chat,
          contact,
          conversation.id,
          account.id,
          checkpoint?.lastExternalMessageId ?? null,
          syncRun.id,
          externalChatId
        );
        messagesUpserted += insertedResult.messagesUpserted;

        if (newestMessage) {
          await this.store.upsertWebSyncCheckpoint({
            source: 'whatsapp-web',
            externalChatId,
            lastExternalMessageId: newestMessage.externalMessageId,
            lastSyncedAt: new Date()
          });
        }

        if (chatDiagnostics.length < 120) {
          chatDiagnostics.push({
            externalChatId,
            profileName: chat.contact.profileName,
            extractedMessages: chat.messages.length,
            newestExternalMessageId: newestMessage?.externalMessageId ?? null
          });
        }
      }

      await this.store.updateWebSyncRun({
        id: syncRun.id,
        status: 'completed',
        diagnostics: {
          ...diagnostics,
          chatsProcessed: chats.length,
          chatsWithMessages,
          chatsWithoutMessages,
          messagesUpserted,
          chatDiagnostics
        },
        finishedAt: new Date()
      });
    } catch (error) {
      await this.store.updateWebSyncRun({
        id: syncRun.id,
        status: 'failed',
        diagnostics: {
          ...diagnostics,
          chatsProcessed: chats.length,
          chatsWithMessages,
          chatsWithoutMessages,
          messagesUpserted,
          chatDiagnostics,
          error: error instanceof Error ? error.message : String(error)
        },
        finishedAt: new Date()
      });
      throw error;
    }

    return {
      chatsProcessed: chats.length,
      contactsUpserted,
      conversationsUpserted,
      messagesUpserted,
      diagnostics
    };
  }

  private async findWhatsAppPage(browser: Browser): Promise<Page | null> {
    const pages = await browser.pages();
    return pages.find((page) => page.url().includes('web.whatsapp.com')) ?? null;
  }

  private async getAccountForChat() {
    const account = await this.store.getAccountByPhoneNumberId(this.options.accountPhoneNumberId);
    if (!account) {
      throw new Error(`No WhatsApp account is configured for phone number ID ${this.options.accountPhoneNumberId}.`);
    }

    return account;
  }

  private async extractChats(page: Page): Promise<WhatsAppWebSyncChat[]> {
    const chatSelector = 'div[data-testid="cell-frame-container"]';
    const chats: WhatsAppWebSyncChat[] = [];
    const summaries = await this.extractChatSummaries(page);
    const limit = Math.min(summaries.length, this.options.maxChats ?? summaries.length);

    for (let index = 0; index < limit; index += 1) {
      const summary = summaries[index];
      if (!summary) {
        continue;
      }

      if (!this.options.includeArchivedChats && summary.isArchivedContainer) {
        continue;
      }

      let completed = false;
      for (let attempt = 0; attempt < 2 && !completed; attempt += 1) {
        try {
          const currentHandles = await page.$$(chatSelector);
          const chatHandle = currentHandles[summary.index];
          if (!chatHandle) {
            completed = true;
            continue;
          }
          const profileName = truncateText(cleanProfileName(summary.name), 120);
          const waId = deriveWaIdFromChat(summary.externalChatId, profileName, summary.rawLabel);

          await chatHandle.click();
          await delay(750);
          await waitForActiveChat(page, profileName);
          await waitForConversationReady(page);

          const visibleMessageNodes = await page.$$eval('div[data-testid="msg-container"]', (nodes) => nodes.length);
          console.log(`[wa-sync] chat=${index + 1}/${limit} profile="${profileName}" messageNodes=${visibleMessageNodes}`);

          const messages = await this.extractConversationMessages(page, waId, profileName, summary.externalChatId);

          chats.push({
            contact: {
              waId,
              profileName,
              seenAt: new Date(),
              metadata: {
                sourceUrl: page.url(),
                externalChatId: summary.externalChatId,
                rawLabel: summary.rawLabel,
                extractionIndex: index,
                syncRunId: this.options.syncRunId ?? null
              }
            },
            messages
          });

          completed = true;
        } catch (error) {
          if (attempt === 0 && isDetachedNodeError(error)) {
            console.warn(`[wa-sync] detached chat node at index=${index}; retrying once`);
            await delay(300);
            continue;
          }

          throw error;
        }
      }
    }

    return chats;
  }

  private async extractChatSummaries(page: Page): Promise<ChatSummary[]> {
    const summaries = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('div[data-testid="cell-frame-container"]'));
      return nodes.map((node, index) => {
        const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
        const nameCandidate =
          node.querySelector('span[title]')?.textContent ??
          node.querySelector('span[dir="auto"]')?.textContent ??
          node.getAttribute('aria-label') ??
          text;

        const dataId =
          node.getAttribute('data-id') ??
          node.querySelector('[data-id]')?.getAttribute('data-id') ??
          null;

        const hasArchiveIcon =
          node.querySelector('[data-icon*="archive"], [data-testid*="archive"]') !== null;

        const normalizedText = (nameCandidate ?? text).replace(/\s+/g, ' ').trim().toLowerCase();
        const isArchivedContainer =
          hasArchiveIcon ||
          normalizedText === 'archived' ||
          /^archived\s*\(\d+\)$/.test(normalizedText);

        return {
          index,
          name: (nameCandidate ?? '').trim(),
          dataId,
          rawLabel: text,
          isArchivedContainer
        };
      });
    });

    return summaries.map((summary) => ({
      index: summary.index,
      name: cleanProfileName(summary.name),
      externalChatId: normalizeExternalChatId(summary.dataId, deriveStableChatFallbackId(summary.name, summary.rawLabel)),
      rawLabel: summary.rawLabel,
      isArchivedContainer: summary.isArchivedContainer || isArchivedSummaryLabel(summary.name) || isArchivedSummaryLabel(summary.rawLabel)
    }));
  }

  private async extractConversationMessages(page: Page, contactWaId: string, profileName: string, externalChatId: string): Promise<WhatsAppWebSyncMessage[]> {
    const seen = new Set<string>();
    const collected: ExtractedMessage[] = [];
    const maxRounds = this.options.maxScrollRoundsPerChat ?? 12;
    let lastRoundMessageCount = 0;
    const messageSelector = 'div[data-testid="msg-container"], div.message-in, div.message-out';

    for (let round = 0; round < maxRounds; round += 1) {
      const batch = await page.evaluate((): ExtractedMessageNode[] => {
        const nodes = Array.from(document.querySelectorAll('div[data-testid="msg-container"], div.message-in, div.message-out'));
        return nodes.map((node, index) => {
          const copyable = node.querySelector('.copyable-text');
          const prePlain = copyable?.getAttribute('data-pre-plain-text') ?? null;
          const text =
            node.querySelector('span.selectable-text span')?.textContent?.trim() ??
            node.querySelector('[data-testid="msg-text"]')?.textContent?.trim() ??
            null;

          const fallbackText = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
          const hasMedia = node.querySelector('img, video, audio, canvas') !== null;
          const hasDocument = node.querySelector('[data-testid*="document"], [data-icon*="document"]') !== null;
          const hasSticker = node.querySelector('[data-testid*="sticker"], [data-icon*="sticker"]') !== null;
          const hasSystemTag = node.className.includes('message-system') || fallbackText.toLowerCase().includes('you deleted this message');
          const dataId =
            node.getAttribute('data-id') ??
            node.querySelector('[data-id]')?.getAttribute('data-id') ??
            null;

          const className = node.className;
          const rect = node.getBoundingClientRect();

          return {
            index,
            dataId,
            prePlain,
            text,
            fallbackText,
            hasMedia,
            hasDocument,
            hasSticker,
            hasSystemTag,
            className,
            centerX: rect.left + rect.width / 2,
            viewportWidth: window.innerWidth
          };
        });
      });

      let batchNew = 0;
      for (const item of batch) {
        const normalizedText = cleanMessageText(item.text) || cleanMessageText(item.fallbackText) || null;
        const messageType: string = normalizedText
          ? 'text'
          : item.hasDocument
            ? 'document'
            : item.hasSticker
              ? 'sticker'
              : item.hasMedia
                ? 'media'
                : item.hasSystemTag
                  ? 'system'
                  : 'unknown';

        if (!normalizedText && messageType === 'unknown') {
          continue;
        }

        const preTs = parsePrePlainTimestamp(item.prePlain);
        const sentAt = preTs ?? new Date();

        const direction: 'inbound' | 'outbound' =
          item.className.includes('message-out')
            ? 'outbound'
            : item.className.includes('message-in')
              ? 'inbound'
              : inferMessageDirection(item.centerX, item.viewportWidth);

        const externalMessageId =
          item.dataId ??
          sha1Hex(`${externalChatId}:${item.prePlain ?? ''}:${normalizedText ?? ''}:${messageType}:${direction}:${item.index}`);

        if (seen.has(externalMessageId)) {
          continue;
        }

        seen.add(externalMessageId);
        batchNew += 1;
        collected.push({
          externalMessageId,
          textBody: normalizedText,
          direction,
          sentAt,
          payload: {
            source: 'whatsapp-web',
            externalChatId,
            externalMessageId,
            messageType,
            prePlainText: item.prePlain,
            rawClassName: item.className
          }
        });
      }

      if (batchNew === 0 && round > 0 && collected.length === lastRoundMessageCount) {
        break;
      }

      lastRoundMessageCount = collected.length;

      const scrollState = await page.evaluate(() => {
        const pane =
          document.querySelector('div[data-testid="conversation-panel-messages"]') ??
          document.querySelector('#main [role="application"]') ??
          document.querySelector('#main');

        if (!pane) {
          return { hasPane: false, atTop: true, before: 0, after: 0 };
        }

        const element = pane as HTMLElement;
        const before = element.scrollTop;
        element.scrollTop = Math.max(0, before - Math.max(element.clientHeight * 0.85, 1200));
        const after = element.scrollTop;
        return { hasPane: true, atTop: before <= 5, before, after };
      });

      if (!scrollState.hasPane || (scrollState.atTop && batchNew === 0)) {
        break;
      }

      await delay(900);

      await page.waitForFunction((selector, previousCount) => {
        const current = document.querySelectorAll(selector).length;
        return current > previousCount || current > 0;
      }, { timeout: 1500 }, messageSelector, Math.max(lastRoundMessageCount, 0)).catch(() => {
        // No additional nodes loaded in this round.
      });
    }

    return collected
      .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
      .map((message, idx) => {
        const messageKey = syntheticMessageKey(contactWaId, message.sentAt, message.textBody, idx);
        return {
          contactWaId,
          profileName,
          messageKey,
          externalMessageId: message.externalMessageId,
          messageType: typeof message.payload.messageType === 'string' ? message.payload.messageType : 'text',
          textBody: message.textBody,
          sentAt: message.sentAt,
          direction: message.direction,
          payload: {
            ...message.payload,
            syntheticMessageKey: messageKey
          }
        } satisfies WhatsAppWebSyncMessage;
      });
  }

  private async persistChatMessages(
    chat: WhatsAppWebSyncChat,
    contact: Awaited<ReturnType<MessagingStore['upsertContact']>>,
    conversationId: string,
    accountId: string,
    checkpointLastExternalMessageId: string | null,
    syncRunId: string,
    externalChatId: string
  ): Promise<{ messagesUpserted: number; lastInsertedMessageId: string | null; newestMessage: WhatsAppWebSyncMessage | null }> {
    let messagesUpserted = 0;
    let lastInsertedMessageId: string | null = null;
    const newestMessage = chat.messages[chat.messages.length - 1] ?? null;

    for (const [index, message] of chat.messages.entries()) {
      if (checkpointLastExternalMessageId && shouldSkipMessageByCheckpoint(message.externalMessageId, checkpointLastExternalMessageId)) {
        continue;
      }

      const synthesizedWamid = `waweb.${sha1Hex(`${externalChatId}:${message.externalMessageId}`)}`;
      const inserted = await this.store.insertInboundMessage({
        conversationId,
        contactId: contact.id,
        whatsappAccountId: accountId,
        wamid: synthesizedWamid,
        source: 'whatsapp-web',
        externalMessageId: message.externalMessageId,
        syncRunId,
        direction: message.direction,
        messageType: message.messageType,
        textBody: message.textBody,
        payload: {
          source: 'whatsapp-web',
          chat: chat.contact.metadata,
          message: message.payload,
          externalMessageId: message.externalMessageId,
          syntheticMessageKey: message.messageKey,
          syntheticIndex: index
        },
        rawPayload: message.payload,
        ingestionMetadata: {
          source: 'whatsapp-web',
          externalChatId,
          externalMessageId: message.externalMessageId,
          messageKey: message.messageKey,
          syncRunId
        },
        contextWamid: null,
        metaTimestamp: message.sentAt,
        status: message.direction === 'outbound' ? 'sent' : 'received'
      });

      if (inserted.inserted) {
        messagesUpserted += 1;
        lastInsertedMessageId = inserted.record.id;
      }
    }

    const lastMessageRecord =
      lastInsertedMessageId ? await this.store.getMessageById(lastInsertedMessageId) :
      newestMessage ? await this.store.getMessageBySourceExternalId('whatsapp-web', newestMessage.externalMessageId) :
      null;

    if (lastMessageRecord) {
      await this.store.touchConversationAfterInbound({
        conversationId,
        sentAt: lastMessageRecord.metaTimestamp,
        messageId: lastMessageRecord.id,
        state: 'open'
      });
    }

    return {
      messagesUpserted,
      lastInsertedMessageId,
      newestMessage
    };
  }
}
