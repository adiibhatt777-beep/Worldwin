import type { IncomingMessage, ServerResponse } from 'node:http';
import { applyCorsAndSecurityHeaders, getEmailProviderConfig, sendJson } from '../../_lib/emailOtpCore.js';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (applyCorsAndSecurityHeaders(req, res)) return;
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }
  const cfg = getEmailProviderConfig();
  sendJson(res, 200, {
    configured: cfg.provider !== 'none',
    provider: cfg.provider,
  });
}
