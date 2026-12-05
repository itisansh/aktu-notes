import { emailSettings, inspectEmailDomain } from '../services/email.service.js';

try {
  const settings = emailSettings();
  if (!settings.ready) throw new Error('Set RESEND_API_KEY and EMAIL_FROM in the backend .env.');
  console.log('Local email settings are complete. This does not confirm delivery or DNS verification.');
  if (process.argv.includes('--remote')) {
    const result = await inspectEmailDomain();
    console.log(`Sender domain: ${result.domain}; status: ${result.status}.`);
    console.log(`Sending enabled: ${result.sendingEnabled}; open/click tracking disabled: ${result.trackingDisabled}.`);
    if (!result.ready) throw new Error('Finish domain verification and disable authentication email tracking in Resend.');
    console.log('Resend domain checks passed. Actual delivery still needs an end-to-end sign-up check.');
  } else {
    console.log('Run npm run check:email -- --remote to check Resend domain status, or review it in the Resend dashboard.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
