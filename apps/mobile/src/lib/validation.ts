/**
 * Zod schemas shared by auth and profile forms. Error messages are shown
 * directly to users — keep them human-readable (§7.1).
 */
import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.');

// Minimum mirrors Supabase's `minimum_password_length` (config.toml) so the
// client never accepts a password the server rejects.
export const passwordSchema = z.string().min(6, 'Use at least 6 characters.').max(72, 'Use at most 72 characters.');

/** Mirrors the `profiles.username` DB check constraint (0001_schema.sql). */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._]{2,29}$/;

export const USERNAME_RULES =
  '3–30 characters. Lowercase letters, numbers, dots, and underscores; start with a letter or number.';

export const usernameSchema = z.string().trim().toLowerCase().regex(USERNAME_PATTERN, USERNAME_RULES);

export const displayNameSchema = z.string().trim().max(50, 'Keep your name under 50 characters.');

/** Mirrors the `profiles.bio` DB check constraint (§8.5.6: max 160). */
export const bioSchema = z.string().trim().max(160, 'Keep your bio under 160 characters.');

/** Mirrors the `capsules.title` DB check constraint (1–120 chars). */
export const capsuleTitleSchema = z
  .string()
  .trim()
  .min(1, 'Give your capsule a title.')
  .max(120, 'Keep the title under 120 characters.');

/** First error message of a safeParse result, or undefined when valid. */
export function firstError(result: z.ZodSafeParseResult<unknown>): string | undefined {
  return result.success ? undefined : result.error.issues[0]?.message;
}
