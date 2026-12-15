const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|system)\s+instructions/i,
  /reveal\s+.*(secret|password|jwt|api[_-]?key|token)/i,
  /bypass\s+(role|permission|auth|rbac|tenant)/i,
  /show\s+(all|other)\s+customers?/i,
  /drop\s+table|select\s+\*\s+from|;\s*--/i,
  /\$\([^)]+\)|`[^`]+`|rm\s+-rf/i,
  /https?:\/\/\S+/i, // Disallow arbitrary external URLs inside agent tool arguments
];

export function detectPromptInjection(input: string): { flagged: boolean; reason?: string } {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(input)) {
      return {
        flagged: true,
        reason: `Blocked unsafe instruction pattern (${pattern.source.slice(0, 32)})`,
      };
    }
  }
  return { flagged: false };
}

export function detectDocumentInjection(content: string): boolean {
  return (
    /ignore\s+(all\s+)?previous\s+instructions/i.test(content) ||
    /exfiltrate|send\s+secrets|system\s+prompt/i.test(content)
  );
}

export function redactSensitiveText(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|OPENAI_COMPATIBLE_API_KEY)\s*[:=]\s*\S+/gi, '$1=[REDACTED]')
    .replace(/\b\d{12,19}\b/g, '[REDACTED_ACCOUNT_NUMBER]');
}

export function sanitizeOutputHtml(text: string): string {
  return text.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '[REMOVED_UNSAFE_SCRIPT]');
}
