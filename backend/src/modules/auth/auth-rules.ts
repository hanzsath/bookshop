import { z } from 'zod';

export const LoginSchema = z.object({
  username: z.string().min(1).max(80),
  password: z.string().min(1).max(200),
  turnstileToken: z.string().min(1).max(2048),
});
