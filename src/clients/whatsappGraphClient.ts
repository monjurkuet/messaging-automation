import { AppError } from '../domain/errors.js';
import type { JsonArray, JsonObject } from '../domain/types.js';

export type GraphMessageResponse = Readonly<{
  messages: Array<{
    id: string;
  }>;
  raw: JsonObject;
}>;

export type GraphSendTextInput = Readonly<{
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
  contextWamid?: string | null;
}>;

export type GraphSendTemplateInput = Readonly<{
  phoneNumberId: string;
  accessToken: string;
  to: string;
  name: string;
  languageCode: string;
  components?: JsonArray;
}>;

export type GraphMarkReadInput = Readonly<{
  phoneNumberId: string;
  accessToken: string;
  messageId: string;
}>;

export interface WhatsAppGraphClient {
  sendText(input: GraphSendTextInput): Promise<GraphMessageResponse>;
  sendTemplate(input: GraphSendTemplateInput): Promise<GraphMessageResponse>;
  markAsRead(input: GraphMarkReadInput): Promise<GraphMessageResponse>;
}

type FetchLike = typeof fetch;

function toGraphError(responseStatus: number, body: string): AppError {
  return new AppError(
    `WhatsApp Graph API request failed with status ${responseStatus}: ${body.slice(0, 500)}`,
    502
  );
}

async function parseGraphResponse(response: Response): Promise<GraphMessageResponse> {
  const text = await response.text();
  if (!response.ok) {
    throw toGraphError(response.status, text);
  }

  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    throw new AppError('WhatsApp Graph API returned invalid JSON.', 502);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AppError('WhatsApp Graph API returned an unexpected payload.', 502);
  }

  const raw = parsed as JsonObject;
  const messages = Array.isArray(raw.messages) ? raw.messages : [];
  return {
    messages: messages
      .filter((item): item is { id: string } => typeof item === 'object' && item !== null && !Array.isArray(item) && typeof (item as { id?: unknown }).id === 'string')
      .map((item) => ({ id: item.id })),
    raw
  };
}

export class FetchWhatsAppGraphClient implements WhatsAppGraphClient {
  constructor(
    private readonly options: Readonly<{
      graphApiVersion: string;
      fetchImpl?: FetchLike;
    }>
  ) {}

  private get fetchImpl(): FetchLike {
    return this.options.fetchImpl ?? fetch;
  }

  private getBaseUrl(phoneNumberId: string): string {
    return `https://graph.facebook.com/${this.options.graphApiVersion}/${phoneNumberId}/messages`;
  }

  private async postJson(phoneNumberId: string, accessToken: string, body: JsonObject): Promise<GraphMessageResponse> {
    const response = await this.fetchImpl(this.getBaseUrl(phoneNumberId), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    return parseGraphResponse(response);
  }

  async sendText(input: GraphSendTextInput): Promise<GraphMessageResponse> {
    const payload: JsonObject = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.to,
      type: 'text',
      text: {
        preview_url: false,
        body: input.body
      }
    };

    if (input.contextWamid) {
      payload.context = {
        message_id: input.contextWamid
      };
    }

    return this.postJson(input.phoneNumberId, input.accessToken, payload);
  }

  async sendTemplate(input: GraphSendTemplateInput): Promise<GraphMessageResponse> {
    const template: JsonObject = {
      name: input.name,
      language: {
        code: input.languageCode
      }
    };

    if (input.components && input.components.length > 0) {
      template.components = input.components;
    }

    return this.postJson(input.phoneNumberId, input.accessToken, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: input.to,
      type: 'template',
      template
    });
  }

  async markAsRead(input: GraphMarkReadInput): Promise<GraphMessageResponse> {
    return this.postJson(input.phoneNumberId, input.accessToken, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: input.messageId
    });
  }
}

