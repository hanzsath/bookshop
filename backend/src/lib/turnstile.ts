
import { env } from '../config/env.js';

interface TurnstileResponse {
  success: boolean;
  hostname?: string;
  'error-codes'?: string[];
}

const SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function verifyTurnstile(
  token: string,
  remoteIp?: string | null,
): Promise<boolean> {
  if (!token || token.length > 2048) {
    return false;
  }

  try {
    const body = new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
    });

    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }

    const response = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return false;
    }

    const result = await response.json() as TurnstileResponse;

    if (result.success !== true) {
      return false;
    }

    // Verify the hostname returned by Cloudflare.
    const allowedHostnames =
      env.NODE_ENV === 'production'
        ? ['ph.sath-holdings.com']
        : ['ph.sath-holdings.com', 'localhost', '127.0.0.1'];

    return allowedHostnames.includes(result.hostname ?? '');
  } catch {
    // Fail closed if Cloudflare cannot be reached.
    return false;
  }
}
