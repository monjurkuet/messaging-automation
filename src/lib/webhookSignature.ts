import crypto from 'node:crypto';
import { WebhookSignatureError } from '../domain/errors.js';

function normalizeSignature(signature: string): string {
  return signature.trim();
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined, appSecret: string): void {
  if (!signatureHeader) {
    throw new WebhookSignatureError('Missing X-Hub-Signature-256 header.');
  }

  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex')}`;
  const received = normalizeSignature(signatureHeader);

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const receivedBuffer = Buffer.from(received, 'utf8');

  if (expectedBuffer.length !== receivedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)) {
    throw new WebhookSignatureError();
  }
}

