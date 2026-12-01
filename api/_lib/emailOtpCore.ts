import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import nodemailer from 'nodemailer';

export const PUBLIC_APP_URL = 'https://worldwin447.com';
export const PUBLIC_APP_URLS = [
  'https://worldwin447.com',
  'https://worldwin447.pk',
  'https://worldwin447.vercel.app',
];
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_COOLDOWN_MS = 45 * 1000;

const ALLOWED_EXACT_ORIGINS = new Set<string>([
  'https://worldwin447.com',
  'https://www.worldwin447.com',
  'https://worldwin447.pk',
  'https://www.worldwin447.pk',
  'https://worldwin447.vercel.app',
  'https://www.worldwin447.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

if (process.env.APP_URL?.trim()) {
  try {
    ALLOWED_EXACT_ORIGINS.add(new URL(process.env.APP_URL.trim()).origin);
  } catch {
    // Ignore malformed APP_URL
  }
}

export function isAllowedOrigin(origin: string | undefined): origin is string {
  if (!origin) return false;
  if (ALLOWED_EXACT_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname.endsWith('.asia-northeast1.run.app') || parsed.hostname.endsWith('.ai.studio'))
    ) {
      return true;
    }
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'worldwin447.vercel.app' ||
        parsed.hostname === 'worldwin447.com' ||
        parsed.hostname === 'www.worldwin447.com' ||
        parsed.hostname === 'worldwin447.pk' ||
        parsed.hostname === 'www.worldwin447.pk')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function applyCorsAndSecurityHeaders(req: IncomingMessage, res: ServerResponse): boolean {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store');

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  if (isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }
  return false;
}

export function sendJson(res: ServerResponse, statusCode: number, data: Record<string, unknown>): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed && typeof preParsed === 'object' && !Array.isArray(preParsed)) {
    return preParsed as Record<string, unknown>;
  }
  if (typeof preParsed === 'string' && preParsed.trim()) {
    try {
      const parsed = JSON.parse(preParsed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 64 * 1024) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

export function normalizeEmailAddress(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 120) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;
  return trimmed;
}

export type EmailProviderConfig =
  | { provider: 'resend'; apiKey: string; from: string }
  | { provider: 'smtp'; host: string; port: number; user: string; pass: string; from: string }
  | { provider: 'none' };

export function getEmailProviderConfigs(): {
  resend: { provider: 'resend'; apiKey: string; from: string } | null;
  smtp: { provider: 'smtp'; host: string; port: number; user: string; pass: string; from: string } | null;
} {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resend = resendKey
    ? {
        provider: 'resend' as const,
        apiKey: resendKey,
        from: process.env.SMTP_FROM?.trim() || 'WORLDWIN <onboarding@resend.dev>',
      }
    : null;

  const user = (
    process.env.SMTP_USER ||
    process.env.SMTP_USERNAME ||
    process.env.SMTP_EMAIL ||
    process.env.GMAIL_USER ||
    process.env.EMAIL_USER ||
    process.env.MAIL_USER ||
    ''
  ).trim();
  const rawPass = (
    process.env.SMTP_PASS ||
    process.env.SMTP_PASSWORD ||
    process.env.GMAIL_APP_PASSWORD ||
    process.env.GMAIL_PASS ||
    process.env.GMAIL_PASSWORD ||
    process.env.EMAIL_PASS ||
    process.env.EMAIL_PASSWORD ||
    process.env.MAIL_PASS ||
    process.env.MAIL_PASSWORD ||
    ''
  ).trim();
  const explicitHost = (
    process.env.SMTP_HOST ||
    process.env.EMAIL_HOST ||
    process.env.MAIL_HOST ||
    ''
  ).trim();
  const inferredGmailHost = /@(gmail|googlemail)\.com$/i.test(user) ? 'smtp.gmail.com' : '';
  const host = explicitHost || inferredGmailHost;
  const isGmailHost = /gmail\.com$/i.test(host);
  const pass =
    isGmailHost && /^([a-z0-9]{4}\s+){3}[a-z0-9]{4}$/i.test(rawPass)
      ? rawPass.replace(/\s+/g, '')
      : rawPass;
  const port = Number(process.env.SMTP_PORT || process.env.EMAIL_PORT || process.env.MAIL_PORT || 465);
  const rawFrom = process.env.SMTP_FROM?.trim();
  const smtpFrom = rawFrom && !/onboarding@resend\.dev/i.test(rawFrom) ? rawFrom : `WORLDWIN <${user}>`;
  const smtp =
    host && user && pass
      ? {
          provider: 'smtp' as const,
          host,
          port: Number.isFinite(port) && port > 0 ? port : 465,
          user,
          pass,
          from: smtpFrom,
        }
      : null;

  return { resend, smtp };
}

export function getEmailProviderConfig(): EmailProviderConfig {
  const { resend, smtp } = getEmailProviderConfigs();
  if (smtp) return smtp;
  if (resend) return resend;
  return { provider: 'none' };
}

function getOtpHmacSecret(): string | null {
  const explicit = process.env.OTP_HMAC_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const { resend, smtp } = getEmailProviderConfigs();
  if (smtp) {
    return crypto
      .createHmac('sha256', 'worldwin-otp-stateless-v1')
      .update(`${smtp.host}:${smtp.user}:${smtp.pass}`)
      .digest('hex');
  }
  if (resend) {
    return crypto.createHmac('sha256', 'worldwin-otp-stateless-v1').update(resend.apiKey).digest('hex');
  }
  return null;
}

export function createStatelessChallenge(email: string, code: string): string | null {
  const secret = getOtpHmacSecret();
  if (!secret) return null;
  const nonce = crypto.randomUUID();
  const codeHash = crypto
    .createHmac('sha256', secret)
    .update(`otp:${nonce}:${email}:${code}`)
    .digest('hex');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      email,
      nonce,
      codeHash,
      exp: Date.now() + OTP_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`token:${payloadB64}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

const consumedChallengeNonces = new Map<string, number>();

export function verifyStatelessChallenge(
  challengeToken: string,
  email: string,
  code: string
): { ok: true } | { ok: false; reason: 'expired' | 'mismatch' | 'invalid' } {
  const secret = getOtpHmacSecret();
  if (!secret) return { ok: false, reason: 'invalid' };
  const parts = challengeToken.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'invalid' };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { ok: false, reason: 'invalid' };

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`token:${payloadB64}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: 'invalid' };
  }

  let parsed: { email?: string; nonce?: string; codeHash?: string; exp?: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  if (
    typeof parsed.email !== 'string' ||
    typeof parsed.nonce !== 'string' ||
    typeof parsed.codeHash !== 'string' ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, reason: 'invalid' };
  }

  const now = Date.now();
  for (const [k, expAt] of consumedChallengeNonces.entries()) {
    if (expAt <= now) consumedChallengeNonces.delete(k);
  }

  if (parsed.exp <= now) {
    return { ok: false, reason: 'expired' };
  }
  if (parsed.email !== email) {
    return { ok: false, reason: 'invalid' };
  }
  if (consumedChallengeNonces.has(parsed.nonce)) {
    return { ok: false, reason: 'expired' };
  }

  const candidateHash = crypto
    .createHmac('sha256', secret)
    .update(`otp:${parsed.nonce}:${email}:${code}`)
    .digest('hex');

  const candBuf = Buffer.from(candidateHash, 'hex');
  const savedBuf = Buffer.from(parsed.codeHash, 'hex');
  if (candBuf.length !== savedBuf.length || !crypto.timingSafeEqual(candBuf, savedBuf)) {
    return { ok: false, reason: 'mismatch' };
  }

  consumedChallengeNonces.set(parsed.nonce, parsed.exp);
  return { ok: true };
}

export function createVerificationProof(email: string): string | null {
  const secret = getOtpHmacSecret();
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({
      email,
      exp: Date.now() + 15 * 60 * 1000,
      jti: crypto.randomUUID(),
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class EmailDeliveryError extends Error {
  public readonly sandboxRestricted: boolean;
  public readonly needsConfig: boolean;
  constructor(message: string, opts?: { sandboxRestricted?: boolean; needsConfig?: boolean }) {
    super(message);
    this.sandboxRestricted = Boolean(opts?.sandboxRestricted);
    this.needsConfig = Boolean(opts?.needsConfig);
  }
}

export async function deliverVerificationEmail(toEmail: string, code: string): Promise<void> {
  const { resend, smtp } = getEmailProviderConfigs();
  if (!resend && !smtp) {
    throw new EmailDeliveryError('Email delivery is not configured yet on the server.', { needsConfig: true });
  }

  const safeCode = escapeHtml(code);
  const safeRecipient = escapeHtml(toEmail);
  const subject = `${code} — WORLDWIN Verification Code`;
  const text = `Your WORLDWIN (worldwin447.com / worldwin447.pk / worldwin447.vercel.app) verification code is ${code}. Enter this code inside the game within 10 minutes to verify your email, create your Game ID, and claim your 10 Coin Welcome Bonus.`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#1A0706;color:#FEF3C7;border:2px solid #D97706;border-radius:16px;padding:24px;">
      <h2 style="margin:0 0 8px;color:#FBBF24;font-size:22px;">WORLDWIN</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#FDE68A;">Use the 6-digit verification code below for <strong>${safeRecipient}</strong> to verify your email on <a href="https://worldwin447.com" style="color:#FCD34D;">worldwin447.com</a> · <a href="https://worldwin447.pk" style="color:#FCD34D;">worldwin447.pk</a> · <a href="https://worldwin447.vercel.app" style="color:#FCD34D;">worldwin447.vercel.app</a>, create your Game ID, and unlock your <strong>+10 Welcome Bonus Coins</strong>:</p>
      <div style="background:#0B0202;border:1px solid #F59E0B;border-radius:12px;padding:16px;text-align:center;margin:16px 0;">
        <span style="font-size:32px;font-weight:800;letter-spacing:10px;color:#FCD34D;font-family:monospace;">${safeCode}</span>
      </div>
      <p style="margin:0;font-size:12px;color:#FDE68A;opacity:0.8;">This code expires in 10 minutes. Never share it with anyone.</p>
    </div>
  `;

  let lastError: EmailDeliveryError | null = null;

  if (smtp) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });

      await transporter.sendMail({
        from: smtp.from,
        to: toEmail,
        subject,
        text,
        html,
      });
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const isAuthErr = /535|EAUTH|Invalid login|Username and Password not accepted/i.test(msg);
      lastError = new EmailDeliveryError(
        isAuthErr
          ? 'SMTP login rejected. Set a valid Gmail App Password in SMTP_PASS.'
          : 'Could not send verification email via SMTP.',
        { needsConfig: isAuthErr }
      );
    }
  }

  if (resend) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [toEmail],
          subject,
          text,
          html,
        }),
      });
      if (resp.ok) {
        return;
      }
      const errBody = await resp.text().catch(() => '');
      const isSandbox =
        resp.status === 403 ||
        /testing emails|verify a domain|onboarding@resend\.dev/i.test(errBody);
      lastError = new EmailDeliveryError(
        isSandbox
          ? 'Email 6-digit sender is in Resend testing mode (only sends to owner email until a domain or Gmail SMTP is verified).'
          : `Could not send 6-digit email code (Resend ${resp.status}).`,
        { sandboxRestricted: isSandbox, needsConfig: true }
      );
    } catch {
      lastError = new EmailDeliveryError('Network error reaching Resend email service.');
    }
  }

  throw lastError || new EmailDeliveryError('Could not send verification email.');
}
