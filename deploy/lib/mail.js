const SITE = () => (process.env.SITE_URL || 'https://eviltwin.midnightdev.dev').replace(/\/+$/, '');

async function gmailAccessToken() {
  const body = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID || '',
    client_secret: process.env.GMAIL_CLIENT_SECRET || '',
    refresh_token: process.env.GMAIL_REFRESH_TOKEN || '',
    grant_type: 'refresh_token',
  });
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) throw new Error(data.error_description || data.error || 'gmail token failed');
  return data.access_token;
}

export async function sendLicenseEmail(to, { key, plan }) {
  if (!to || !process.env.GMAIL_REFRESH_TOKEN || !process.env.GMAIL_CLIENT_ID || !process.env.GMAIL_CLIENT_SECRET) return false;
  try {
    const token = await gmailAccessToken();
    const subject = 'Your Evil Twin Pro licence key';
    const text = [
      'Your Evil Twin Pro licence key is:',
      '',
      `  ${key}`,
      '',
      `Plan: ${plan || 'Evil Twin Pro'}`,
      '',
      'Activate it on this Mac:',
      `  eviltwin license activate ${key}`,
      '',
      'Your account page (key, Vision usage, recipe packs):',
      `  ${SITE()}/account.html?key=${key}`,
      '',
      'Pro includes hosted Evil Twin Vision for image-grid captchas and the recipe packs.',
      'It starts working as soon as the key is activated — no API keys to paste.',
      '',
      'Questions? Just reply to this email.',
      '— Alex, Evil Twin',
      '',
    ].join('\r\n');
    const raw = [
      'From: Evil Twin <alex@midnightdev.dev>',
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      text,
    ].join('\r\n');
    const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: Buffer.from(raw).toString('base64url') }),
    });
    if (!r.ok) console.error('gmail send failed', r.status, await r.text().catch(() => ''));
    return r.ok;
  } catch (err) {
    console.error('sendLicenseEmail error', err && err.message);
    return false;
  }
}
