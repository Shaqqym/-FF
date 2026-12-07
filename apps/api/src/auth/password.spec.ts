import { hashPassword, verifyPassword } from './password.js';

describe('şifre özeti', () => {
  it('doğru şifreyi kabul eder, yanlışı reddeder', async () => {
    const stored = await hashPassword('gizli-sifre-1');
    expect(stored).not.toContain('gizli');
    expect(await verifyPassword('gizli-sifre-1', stored)).toBe(true);
    expect(await verifyPassword('gizli-sifre-2', stored)).toBe(false);
    expect(await verifyPassword('x', 'bozuk')).toBe(false);
  });
});
