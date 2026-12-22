import { env } from '../config/env.js';

export interface DeliveryMessage {
  channel: 'EMAIL' | 'PHONE';
  recipient: string;
  subject: string;
  purpose: 'VERIFICATION' | 'PASSWORD_RESET';
  token: string;
  actionUrl: string;
}

export interface DeliveryResult {
  delivered: boolean;
  mode: string;
  message?: string;
}

/**
 * Pluggable delivery service.
 * In development/test (`DELIVERY_MODE=dev_outbox`), messages are captured in an in-memory
 * test/dev outbox without marking accounts verified automatically.
 * In production without a configured provider, delivery fails cleanly rather than faking success.
 */
const devOutbox: DeliveryMessage[] = [];

export function getDevOutbox(): DeliveryMessage[] {
  return [...devOutbox];
}

export function clearDevOutbox(): void {
  devOutbox.length = 0;
}

export async function sendAuthDelivery(msg: DeliveryMessage): Promise<DeliveryResult> {
  if (env.deliveryMode === 'dev_outbox' && ['development', 'test'].includes(env.nodeEnv)) {
    devOutbox.push(msg);
    return {
      delivered: true,
      mode: 'dev_outbox',
      message: 'Captured in development delivery outbox (not sent via external SMTP/SMS).',
    };
  }

  // No external SMTP/SMS provider configured yet
  return {
    delivered: false,
    mode: env.deliveryMode,
    message: 'External email/SMS delivery provider is not configured.',
  };
}
