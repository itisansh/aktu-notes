import { betterAuth } from 'better-auth';
import { emailOTP } from 'better-auth/plugins';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { expo } from '@better-auth/expo';
import { createEmailSender, emailSettings } from './email.service.js';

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
    trustedOrigins: [settings.baseURL, 'aktunotes://'],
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
        '/sign-up/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 60, max: 3 },
        '/send-verification-email': { window: 60, max: 3 },
        '/email-otp/send-verification-otp': { window: 60, max: 5 },
        '/email-otp/verify-email': { window: 60, max: 5 },
        '/email-otp/request-password-reset': { window: 60, max: 3 },
        '/email-otp/reset-password': { window: 60, max: 5 }
      }
    },
    logger: { level: 'error' }
  });
}
