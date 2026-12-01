import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyCorsAndSecurityHeaders,
  createStatelessChallenge,
  deliverVerificationEmail,
  EmailDeliveryError,
  getEmailProviderConfig,
  normalizeEmailAddress,
  OTP_COOLDOWN_MS,
  OTP_TTL_MS,
  readJsonBody,
  sendJson,
} from '../../_lib/emailOtpCore.js';

const warmEmailCooldowns = new Map<string, number>();

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (applyCorsAndSecurityHeaders(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 413, { error: 'Request payload too large.' });
    return;
  }

  const email = normalizeEmailAddress(body.email);
  if (!email) {
    sendJson(res, 400, { error: 'Please enter a valid email address.' });
    return;
  }

  const cfg = getEmailProviderConfig();
  if (cfg.provider === 'none') {
    sendJson(res, 503, {
      error: 'Email delivery is not configured yet on the server.',
      needsEmailConfig: true,
    });
    return;
  }

  const now = Date.now();
  const lastSentAt = warmEmailCooldowns.get(email) || 0;
  if (now - lastSentAt < OTP_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - lastSentAt)) / 1000);
    sendJson(res, 429, { error: `Please wait ${waitSec}s before requesting another code.` });
    return;
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const challengeToken = createStatelessChallenge(email, code);
  if (!challengeToken) {
    sendJson(res, 503, {
      error: 'Email OTP signing secret is not configured yet.',
      needsEmailConfig: true,
    });
    return;
  }

  warmEmailCooldowns.set(email, now);
  try {
    await deliverVerificationEmail(email, code);
    sendJson(res, 200, {
      ok: true,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      challengeToken,
    });
  } catch (err) {
    warmEmailCooldowns.delete(email);
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Vercel Email OTP send error:', msg);
    const deliveryErr = err instanceof EmailDeliveryError ? err : null;
    sendJson(res, 502, {
      error: deliveryErr
        ? deliveryErr.message
        : 'Could not send verification email. Check SMTP/Resend settings and try again.',
      needsEmailConfig: deliveryErr ? deliveryErr.needsConfig : true,
      resendSandboxRestricted: deliveryErr ? deliveryErr.sandboxRestricted : false,
    });
  }
}
