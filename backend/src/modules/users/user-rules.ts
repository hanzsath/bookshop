import { z } from 'zod';

const usernameSchema = z.string().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dot, underscore, dash only');
const displayNameSchema = z.string().min(1).max(150);
const emailSchema = z.string().email().max(254).optional().nullable().or(z.literal(''));

export const UserIdentitySchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  email: emailSchema,
});

export const CreateUserSchema = z.object({
  // Keep the existing POST /users field order and validation contract.
  username: usernameSchema,
  password: z.string().min(8).max(200),
  displayName: displayNameSchema,
  email: emailSchema,
  roleName: z.enum(['superadmin', 'admin', 'user', 'viewer']),
});

export const FirstSuperadminInputSchema = UserIdentitySchema.extend({
  password: z.string().min(8).max(200),
});

export type FirstSuperadminInput = z.infer<typeof FirstSuperadminInputSchema>;

export function normalizeUserIdentity(input: Pick<FirstSuperadminInput, 'username' | 'displayName' | 'email'>) {
  // The existing application stores and matches username/displayName verbatim.
  // Its create endpoint maps an empty email string to SQL NULL.
  return { ...input, email: input.email || null };
}
