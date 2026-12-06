import fs from 'node:fs';
import { betterAuth } from 'better-auth';
import { emailOTP } from 'better-auth/plugins';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { expo } from '@better-auth/expo';
import { createEmailSender, emailSettings } from './email.service.js';

const DEFAULT_WEB_ORIGIN = 'https://aktunotes.itsansh.xyz';
const DEFAULT_EXPO_SCHEME = 'aktunotes';

/**
 * Reads the Expo URL scheme from mobile/app.json (or root app.json), falling back to 'aktunotes'.
 */
export function readExpoScheme() {
  const candidates = [
    new URL('../../mobile/app.json', import.meta.url),
    new URL('../../app.json', import.meta.url)
  ];
  for (const fileUrl of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(fileUrl, 'utf8'));
      const raw = parsed?.expo?.scheme ?? parsed?.scheme;
      const value = Array.isArray(raw) ? raw[0] : raw;
      if (typeof value === 'string') {
        const clean = value.trim().replace(/:\/\/.*$/, '');
        if (clean) return clean;
      }
    } catch {
      // Ignore missing/unreadable candidate and try next.
    }
  }
  return DEFAULT_EXPO_SCHEME;
}

function parseOrigin(rawValue, label) {
  if (!rawValue) return null;
  const url = new URL(rawValue);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error(`${label} must be an origin.`);
  }
  return url;
}

function tryParseOrigin(rawValue) {
  const trimmed = rawValue?.trim();
  if (!trimmed) return null;
  try {
    return parseOrigin(trimmed, 'origin')?.origin ?? null;
  } catch {
    return null;
  }
}

function parseCsvList(value) {
  if (!value || typeof value !== 'string') return [];
  return value.split(',').map(item => item.trim()).filter(Boolean);
}

/**
 * Resolves the trusted origins list for web, API, and Expo clients.
 */
export function resolveTrustedOrigins(baseURL, env = process.env) {
  const scheme = readExpoScheme();
  const webUrl = env.WEB_URL?.trim() || env.FRONTEND_URL?.trim() || DEFAULT_WEB_ORIGIN;
  const origins = [
    baseURL,
    `${scheme}://`,
    `${scheme}://*`,
    tryParseOrigin(env.APP_URL),
    tryParseOrigin(webUrl) || webUrl
  ];

  if (env.NODE_ENV !== 'production') {
    origins.push('exp://', 'exp://*');
  }

  origins.push(...parseCsvList(env.BETTER_AUTH_TRUSTED_ORIGINS));
  return Array.from(new Set(origins.filter(Boolean)));
}

/**
 * Validates authentication environment variables and returns active provider flags.
 */
export function authSettings(env = process.env) {
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error('Set BETTER_AUTH_SECRET (at least 32 characters).');
  }
  const configuredUrl = (env.BETTER_AUTH_URL || env.APP_URL || '').trim();
  if (env.NODE_ENV === 'production' && !configuredUrl) {
    throw new Error('Set BETTER_AUTH_URL (or APP_URL) in production.');
  }
  const baseURL = configuredUrl || 'http://localhost:3000';
  const url = parseOrigin(baseURL, env.BETTER_AUTH_URL ? 'BETTER_AUTH_URL' : 'APP_URL');
  if (env.NODE_ENV === 'production' && url.protocol !== 'https:') {
    throw new Error('Production authentication requires HTTPS.');
  }
  const emailReady = emailSettings(env).ready;
  const googleReady = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (env.NODE_ENV === 'production' && (!emailReady || !googleReady)) {
    throw new Error('Configure Resend and Google before production.');
  }
  return { baseURL: url.origin, emailReady, googleReady };
}

/**
 * Creates and configures the Better Auth instance backed by MongoDB and Resend.
 */
export function createAuth(connection, env = process.env, sendMail) {
  const settings = authSettings(env);
  const trustedOrigins = resolveTrustedOrigins(settings.baseURL, env);
  const trustedProxies = parseCsvList(env.TRUSTED_PROXIES);
  const send = sendMail || createEmailSender(env);
  const email = (subject) => async ({ user, url }) =>
    send({
      to: user.email,
      subject,
      text: `${subject}\n\n${url}\n\nIf you did not request this, ignore this email.`
    });

  const sendOtpMail = async ({ email: recipient, otp, type }) => {
    const subject =
      type === 'forget-password'
        ? 'Your AKTU Notes password reset code'
        : 'Your AKTU Notes verification code';
    const action =
      type === 'forget-password'
        ? 'reset your password'
        : 'verify your email address';
    await send({
      to: recipient,
      subject,
      text: `${subject}\n\nYour 6-digit code to ${action} is:\n\n${otp}\n\nThis code expires in 10 minutes. If you did not request this, ignore this email.`
    });
  };

  return betterAuth({
    appName: 'AKTU Notes',
    baseURL: settings.baseURL,
    secret: env.BETTER_AUTH_SECRET,
    // Better Auth manages its login records through its official adapter,
    // sharing the connection opened by Mongoose.
    database: mongodbAdapter(connection.db, { client: connection.getClient() }),
    trustedOrigins,
    plugins: [
      expo(),
      emailOTP({
        overrideDefaultEmailVerification: true,
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        sendVerificationOTP: sendOtpMail
      })
    ],
    emailAndPassword: {
      enabled: settings.emailReady || Boolean(sendMail),
      requireEmailVerification: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 1800,
      sendResetPassword: email('Reset your AKTU Notes password')
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 3600
    },
    socialProviders: settings.googleReady
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {},
    account: { accountLinking: { enabled: false } },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    advanced: {
      ipAddress: {
        ipAddressHeaders: [
          'cf-connecting-ip',
          'true-client-ip',
          'x-real-ip',
          'x-forwarded-for',
          'x-resolved-client-ip'
        ],
        ...(trustedProxies.length > 0 ? { trustedProxies } : {})
      }
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 120,
      customRules: {
        '/sign-in/*': { window: 60, max: 20 },
        '/sign-up/*': { window: 60, max: 20 },
        '/request-password-reset': { window: 60, max: 10 },
        '/send-verification-email': { window: 60, max: 10 },
        '/reset-password': { window: 60, max: 15 },
        '/email-otp/send-verification-otp': { window: 60, max: 10 },
        '/email-otp/verify-email': { window: 60, max: 20 },
        '/email-otp/request-password-reset': { window: 60, max: 10 },
        '/email-otp/reset-password': { window: 60, max: 15 }
      }
    },
    logger: { level: 'error' }
  });
}
