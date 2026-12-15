export interface SandboxNotificationPayload {
  idempotencyKey: string;
  channel: 'EMAIL_SANDBOX' | 'SMS_SANDBOX';
  recipient: string;
  subject: string;
  body: string;
}

export interface SandboxNotificationResult {
  delivered: boolean;
  sandboxReceiptId: string;
  channel: string;
  timestamp: string;
}

export const deliveredNotifications: SandboxNotificationResult[] = [];

export async function sendSandboxNotification(
  payload: SandboxNotificationPayload
): Promise<SandboxNotificationResult> {
  if (!payload.recipient || !payload.body) {
    throw new Error('Recipient and body are required for sandbox notification');
  }
  const result: SandboxNotificationResult = {
    delivered: true,
    sandboxReceiptId: `sbx_${payload.channel.toLowerCase()}_${payload.idempotencyKey}`,
    channel: payload.channel,
    timestamp: new Date().toISOString(),
  };
  deliveredNotifications.push(result);
  return result;
}
