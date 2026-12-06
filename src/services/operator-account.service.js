import { hashPassword } from 'better-auth/crypto';

export async function resetVerifiedAccount(connection, user, { name, password }) {
  const passwordHash = await hashPassword(password);
  const now = new Date();
  await connection.transaction(async session => {
    const db = connection.db;
    const ids = [user._id, user._id.toString(), ...(user.id ? [user.id] : [])];
    await db.collection('user').updateOne({ _id: user._id }, { $set: { name, emailVerified: true, updatedAt: now } }, { session });
    await db.collection('account').updateOne({ userId: { $in: ids }, providerId: 'credential' }, {
      $set: { password: passwordHash, updatedAt: now },
      $setOnInsert: { accountId: user.id || user._id.toString(), providerId: 'credential', userId: user._id, createdAt: now }
    }, { upsert: true, session });
    await db.collection('session').deleteMany({ userId: { $in: ids } }, { session });
  });
}
