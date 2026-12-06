import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmailSender, emailSettings, inspectEmailDomain } from '../src/services/email.service.js';

const env = { RESEND_API_KEY: 'test-only-key', EMAIL_FROM: 'noreply@aktunotes.itsansh.xyz' };

test('email stays disabled without both settings and rejects malformed senders', () => {
  assert.equal(emailSettings({ RESEND_API_KEY: 'test-only-key' }).ready, false);
  assert.equal(emailSettings({ EMAIL_FROM: env.EMAIL_FROM }).ready, false);
  for (const from of ['a@example.com, b@example.com', 'AKTU <broken>', 'a@mail..itsansh.xyz', 'a@-mail.itsansh.xyz', 'a@example.com\r\nBcc: b@example.com']) {
    assert.throws(() => emailSettings({ ...env, EMAIL_FROM: from }), /EMAIL_FROM/);
  }
});

test('mail uses the configured sender and provider errors do not expose private details', async () => {
  let sent;
  const send = createEmailSender(env, { emails: { send: async payload => { sent = payload; return { data: { id: 'test-message' } }; } } });
  await send({ to: 'student@example.invalid', subject: 'Verify email', text: 'Test link' });
  assert.deepEqual(sent, { from: env.EMAIL_FROM, to: 'student@example.invalid', subject: 'Verify email', text: 'Test link' });
  for (const send of [async () => ({ error: { message: 'private response' } }), async () => { throw Error('private network response'); }]) {
    const failing = createEmailSender(env, { emails: { send } });
    await assert.rejects(failing({ to: 'student@example.invalid', subject: 'Test', text: 'Test' }), { message: 'Email delivery failed. Please retry.' });
  }
});

test('domain check handles pagination and requires verification, sending and disabled tracking', async () => {
  let pages = 0;
  let tracking = false;
  let status = 'verified';
  const client = { domains: {
    list: async options => {
      pages++;
      return { data: { has_more: !options.after, data: options.after ? [{ id: 'sender', name: 'aktunotes.itsansh.xyz' }] : [{ id: 'other', name: 'itsansh.xyz' }] } };
    },
    get: async id => {
      assert.equal(id, 'sender');
      return { data: { status, capabilities: { sending: 'enabled' }, open_tracking: false, click_tracking: tracking } };
    }
  } };
  assert.equal((await inspectEmailDomain(env, client)).ready, true);
  assert.equal(pages, 2);
  tracking = true;
  assert.equal((await inspectEmailDomain(env, client)).ready, false);
  tracking = false; status = 'pending';
  assert.equal((await inspectEmailDomain(env, client)).ready, false);
});

test('a domain-read permission failure is distinguished from delivery readiness', async () => {
  await assert.rejects(inspectEmailDomain(env, { domains: { list: async () => ({ error: { message: 'private response' } }) } }), /sending-only key/);
});

test('inspectEmailDomain guards missing domains array cleanly', async () => {
  await assert.rejects(
    inspectEmailDomain(env, { domains: { list: async () => ({ data: { has_more: false } }) } }),
    /domain was not found/
  );
});
