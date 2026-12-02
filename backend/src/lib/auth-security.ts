import argon2 from 'argon2';

// A valid hash used only to make unknown-user login failures pay the normal
// password-verification cost. This is not an account credential.
export const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$4kvWmepNqZavMo+yqnIysg$E8RFG3SpMTAy4D604IEJnTw+v/K57UU8eMLbC4i/VYw';

export type PasswordVerifier = (hash: string, password: string) => Promise<boolean>;
export type PasswordHasher = (password: string) => Promise<string>;

export async function hashAccountPassword(
  password: string,
  hash: PasswordHasher = (value) => argon2.hash(value),
): Promise<string> {
  return hash(password);
}

export async function verifyLoginCredentials(
  user: { passwordHash: string; isActive: boolean } | null,
  password: string,
  verify: PasswordVerifier = argon2.verify,
): Promise<boolean> {
  const passwordMatches = await verify(user?.passwordHash ?? DUMMY_PASSWORD_HASH, password);
  return Boolean(user?.isActive && passwordMatches);
}

export interface SessionRevocationClient {
  session: {
    deleteMany(args: { where: { userId: string } }): Promise<unknown>;
  };
}

export async function revokeSessionsOnAccountStateChange(
  client: SessionRevocationClient,
  userId: string,
  wasActive: boolean,
  willBeActive: boolean,
): Promise<void> {
  if (wasActive !== willBeActive) {
    await client.session.deleteMany({ where: { userId } });
  }
}
