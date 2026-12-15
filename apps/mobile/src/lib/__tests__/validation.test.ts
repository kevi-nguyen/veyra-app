import {
  bioSchema,
  capsuleTitleSchema,
  displayNameSchema,
  emailSchema,
  firstError,
  passwordSchema,
  usernameSchema,
} from '@/lib/validation';

describe('emailSchema', () => {
  it('trims and lowercases valid addresses', () => {
    const result = emailSchema.safeParse('  Kevin@Example.COM ');
    expect(result.success).toBe(true);
    expect(result.success && result.data).toBe('kevin@example.com');
  });

  it('rejects non-addresses with the user-facing message', () => {
    expect(firstError(emailSchema.safeParse('not-an-email'))).toBe('Enter a valid email address.');
  });
});

describe('passwordSchema', () => {
  it('mirrors the Supabase minimum of 6 characters', () => {
    expect(firstError(passwordSchema.safeParse('12345'))).toBe('Use at least 6 characters.');
    expect(passwordSchema.safeParse('123456').success).toBe(true);
  });

  it('caps at the bcrypt-safe 72 characters', () => {
    expect(passwordSchema.safeParse('x'.repeat(72)).success).toBe(true);
    expect(passwordSchema.safeParse('x'.repeat(73)).success).toBe(false);
  });
});

describe('usernameSchema', () => {
  it.each(['kevin', 'kevin.nguyen_99', '0abc'])('accepts %s', (username) => {
    expect(usernameSchema.safeParse(username).success).toBe(true);
  });

  it('lowercases before validating, so mixed case passes normalized', () => {
    const result = usernameSchema.safeParse('Kevin');
    expect(result.success).toBe(true);
    expect(result.success && result.data).toBe('kevin');
  });

  it.each([
    ['ab', 'too short'],
    ['a'.repeat(31), 'too long'],
    ['.kevin', 'must start alphanumeric'],
    ['_kevin', 'must start alphanumeric'],
    ['kevin!', 'illegal character'],
    ['kevin nguyen', 'no spaces'],
  ])('rejects %s (%s)', (username) => {
    expect(usernameSchema.safeParse(username).success).toBe(false);
  });
});

describe('profile field limits (mirror DB check constraints)', () => {
  it('display name caps at 50', () => {
    expect(displayNameSchema.safeParse('x'.repeat(50)).success).toBe(true);
    expect(firstError(displayNameSchema.safeParse('x'.repeat(51)))).toBe('Keep your name under 50 characters.');
  });

  it('bio caps at 160 (§8.5.6)', () => {
    expect(bioSchema.safeParse('x'.repeat(160)).success).toBe(true);
    expect(bioSchema.safeParse('x'.repeat(161)).success).toBe(false);
  });
});

describe('capsuleTitleSchema', () => {
  it('requires a title after trimming', () => {
    expect(firstError(capsuleTitleSchema.safeParse('   '))).toBe('Give your capsule a title.');
  });

  it('caps at 120', () => {
    expect(capsuleTitleSchema.safeParse('x'.repeat(120)).success).toBe(true);
    expect(capsuleTitleSchema.safeParse('x'.repeat(121)).success).toBe(false);
  });
});

describe('firstError', () => {
  it('is undefined for a valid parse', () => {
    expect(firstError(emailSchema.safeParse('kevin@example.com'))).toBeUndefined();
  });
});
