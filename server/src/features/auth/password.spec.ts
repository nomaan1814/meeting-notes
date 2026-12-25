import { hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('AC-2: accepts the right password and refuses a wrong one', async () => {
    const stored = await hashPassword('correct horse battery');
    expect(await verifyPassword('correct horse battery', stored)).toBe(true);
    expect(await verifyPassword('correct horse batterz', stored)).toBe(false);
  });

  it('AC-2: does not contain the password and uses a new salt every time', async () => {
    const a = await hashPassword('same-password');
    const b = await hashPassword('same-password');
    expect(a).not.toContain('same-password');
    expect(a).not.toBe(b);
  });

  it('refuses a stored value in the wrong format', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });
});
