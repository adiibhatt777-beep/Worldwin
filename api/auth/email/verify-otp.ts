import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyCorsAndSecurityHeaders,
  createVerificationProof,
  normalizeEmailAddress,
  readJsonBody,
  sendJson,
  verifyStatelessChallenge,
} from '../../_lib/emailOtpCore.js';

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
  const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
  const challengeToken = typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';

  if (!email || !/^\d{6}$/.test(rawCode)) {
    sendJson(res, 400, { error: 'Enter a valid email address and 6-digit code.' });
    return;
  }
  if (!challengeToken) {
    sendJson(res, 400, { error: 'Verification session expired. Please request a new code.' });
    return;
  }

  const verdict = verifyStatelessChallenge(challengeToken, email, rawCode);
  if (verdict.ok === false) {
    const message =
      verdict.reason === 'mismatch'
        ? 'Incorrect verification code. Please check your inbox and try again.'
        : 'Verification code expired or invalid. Please send a new code.';
    sendJson(res, 400, { error: message });
    return;
  }

  const verificationProof = createVerificationProof(email);
  sendJson(res, 200, { ok: true, email, verificationProof });
}
