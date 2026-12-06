import { Resend } from 'resend';

export function emailSettings(env = process.env) {
  const from = env.EMAIL_FROM?.trim() || '';
  let address = from;
  if (from.includes('<') || from.includes('>')) {
    const match = /^[^<>\r\n]+<([^<>\r\n]+)>$/.exec(from);
    if (!match) throw new Error('EMAIL_FROM must contain a single valid sender address.');
    address = match[1];
  }
  const [local, domain] = address.split('@');
  const validDomain = domain && domain.length <= 253 && domain.includes('.') && domain.split('.').every(label => /^[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?$/i.test(label));
  if (from && (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+$/i.test(address) || !validDomain || local.startsWith('.') || local.endsWith('.') || local.includes('..') || /[\r\n]/.test(from))) {
    throw new Error('EMAIL_FROM must contain a single valid sender address.');
  }
  return { ready: Boolean(env.RESEND_API_KEY?.trim() && from), from, domain: domain?.toLowerCase() };
}

function resendClient(env, client) {
  return client || new Resend(env.RESEND_API_KEY.trim());
}

export function createEmailSender(env = process.env, client) {
  const settings = emailSettings(env);
  const mailer = settings.ready ? resendClient(env, client) : null;
  return async ({ to, subject, text }) => {
    if (!settings.ready) throw new Error('Email delivery is not configured.');
    try {
      const result = await mailer.emails.send({ from: settings.from, to, subject, text });
      if (result.error || !result.data?.id) {
        console.error('Resend email delivery rejected:', result.error?.statusCode ?? result.error?.name ?? 'unknown');
        throw new Error('Delivery rejected');
      }
    } catch (error) {
      if (error?.message !== 'Delivery rejected') {
        console.error('Resend email delivery error:', error?.name ?? 'Error');
      }
      // Provider failures can contain private request details; expose only a safe message.
      throw new Error('Email delivery failed. Please retry.');
    }
  };
}

// Read-only check: never changes DNS, verifies a domain, or sends an email.
export async function inspectEmailDomain(env = process.env, client) {
  const settings = emailSettings(env);
  if (!settings.ready) throw new Error('Set RESEND_API_KEY and EMAIL_FROM before checking email.');
  const mailer = resendClient(env, client);
  let after;
  let match;
  for (let page = 0; page < 20; page++) {
    let response;
    try { response = await mailer.domains.list({ limit: 100, ...(after ? { after } : {}) }); }
    catch { throw new Error('Cannot read Resend domains. Check network access and the API key.'); }
    if (response.error || !response.data) {
      throw new Error('Cannot read Resend domains. A sending-only key cannot run this check; use the Resend dashboard instead.');
    }
    const domains = Array.isArray(response.data.data) ? response.data.data : [];
    match = domains.find(domain => domain.name.toLowerCase() === settings.domain);
    if (match || !response.data.has_more) break;
    const cursor = domains.at(-1)?.id;
    if (!cursor || cursor === after) throw new Error('Cannot finish reading Resend domains. Check the dashboard.');
    after = cursor;
  }
  if (!match) throw new Error('The EMAIL_FROM domain was not found. Add its exact domain or subdomain in Resend.');
  let response;
  try { response = await mailer.domains.get(match.id); }
  catch { throw new Error('Cannot read the Resend domain. Check network access and the API key.'); }
  if (response.error || !response.data) throw new Error('Cannot read the Resend domain. Check its status in the dashboard.');
  const domain = response.data;
  const verified = domain.status === 'verified';
  const sendingEnabled = domain.capabilities?.sending === 'enabled';
  const trackingDisabled = domain.click_tracking === false && domain.open_tracking === false;
  return { domain: settings.domain, status: domain.status, verified, sendingEnabled, trackingDisabled, ready: verified && sendingEnabled && trackingDisabled };
}
