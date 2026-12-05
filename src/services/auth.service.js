import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { expo } from '@better-auth/expo';
import { Resend } from 'resend';

/**
 * Validates authentication environment variables and returns active provider flags.
 */
export function authSettings(env = process.env) {
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error('Set BETTER_AUTH_SECRET (at least 32 characters).');
  }
  const baseURL = env.APP_URL || 'http://localhost:3000';
  const url = new URL(baseURL);
  if (env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    throw new Error('Production authentication requires HTTPS.');
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('APP_URL must be an origin.');
  }
  const emailReady = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
  const googleReady = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (env.NODE_ENV === 'production' && (!emailReady || !googleReady)) {
    throw new Error('Configure Resend and Google before production.');
  }
  return { baseURL: url.origin, emailReady, googleReady };
}

/**
 * Creates and configures the Better Auth instance backed by MongoDB and Resend.
 */
export function createAuth(db, client, env = process.env, sendMail) {
  const settings = authSettings(env);
  const mailer = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
  const send = sendMail || (async ({ to, subject, text }) => {
    if (!mailer) throw new Error('Email delivery is not configured.');
    const result = await mailer.emails.send({ from: env.EMAIL_FROM, to, subject, text });
    if (result.error) throw new Error('Email delivery failed. Please retry.');
  });
  const email = (subject) => async ({ user, url }) =>
    send({
      to: user.email,
      subject,
      text: `${subject}\n\n${url}\n\nIf you did not request this, ignore this email.`
    });

  return betterAuth({
    appName: 'AKTU Notes',
    baseURL: settings.baseURL,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(db, { client }),
    trustedOrigins: [settings.baseURL, 'aktunotes://'],
    plugins: [expo()],
    emailAndPassword: {
      enabled: settings.emailReady || Boolean(sendMail),
      requireEmailVerification: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 1800,
      sendResetPassword: email('Reset your AKTU Notes password')
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      sendVerificationEmail: email('Verify your AKTU Notes email')
    },
    socialProviders: settings.googleReady
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {},
    account: { accountLinking: { enabled: false } },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 3 },
        '/request-password-reset': { window: 60, max: 3 },
        '/send-verification-email': { window: 60, max: 3 }
      }
    },
    logger: { disabled: true }
  });
}
