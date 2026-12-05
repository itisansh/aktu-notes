import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { connectDatabase } from '../database/db.js';
import { createAuth } from '../services/auth.service.js';

function readArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && idx + 1 < process.argv.length ? process.argv[idx + 1] : undefined;
}

const rawEmail = (readArg('--email') ?? process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const password = readArg('--password') ?? process.env.ADMIN_PASSWORD ?? '';
const name = (readArg('--name') ?? process.env.ADMIN_NAME ?? 'AKTU Notes Admin').trim();

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
  console.error('Provide a valid email via ADMIN_EMAIL or --email.');
  process.exit(1);
}
if (password.length < 12 || password.length > 128) {
  console.error('Provide a password of 12–128 characters via ADMIN_PASSWORD or --password.');
  process.exit(1);
}

const { connection } = await connectDatabase();
try {
  const db = connection.db;
  const users = db.collection('user');
  const accounts = db.collection('account');
  const existing = await users.findOne({ email: rawEmail });

  if (!existing) {
    const auth = createAuth(
      connection,
      {
        ...process.env,
        BETTER_AUTH_SECRET:
          process.env.BETTER_AUTH_SECRET && process.env.BETTER_AUTH_SECRET.length >= 32
            ? process.env.BETTER_AUTH_SECRET
            : randomUUID() + randomUUID(),
        APP_URL: process.env.APP_URL || 'http://localhost:3000'
      },
      async () => {}
    );
    await auth.api.signUpEmail({ body: { name, email: rawEmail, password } });
    await users.updateOne({ email: rawEmail }, { $set: { emailVerified: true, updatedAt: new Date() } });
    console.log(`Created verified account for ${rawEmail} in ${db.databaseName}.`);
  } else {
    const passwordHash = await hashPassword(password);
    const now = new Date();
    await users.updateOne({ _id: existing._id }, { $set: { name, emailVerified: true, updatedAt: now } });
    const credential = await accounts.findOne({ userId: existing._id, providerId: 'credential' });
    if (credential) {
      await accounts.updateOne({ _id: credential._id }, { $set: { password: passwordHash, updatedAt: now } });
    } else {
      await accounts.insertOne({
        id: randomUUID(),
        accountId: existing.id || existing._id.toString(),
        providerId: 'credential',
        userId: existing._id,
        password: passwordHash,
        createdAt: now,
        updatedAt: now
      });
    }
    console.log(`Updated verified account credentials for ${rawEmail} in ${db.databaseName}.`);
  }
} finally {
  await connection.close();
}
