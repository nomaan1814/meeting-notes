import { app, safeStorage } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { TokenStore } from './client';

const file = () => path.join(app.getPath('userData'), 'login.bin');

/** Linux without a keyring falls back to a weak scheme. Then nothing is saved and you sign in each time. */
function canEncrypt(): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  const backend = (safeStorage as { getSelectedStorageBackend?: () => string }).getSelectedStorageBackend?.();
  return backend !== 'basic_text';
}

/** Keeps the refresh token in the user's data folder, encrypted with the system keyring */
export const tokenStore: TokenStore = {
  async load() {
    if (!canEncrypt()) return null;
    try {
      return safeStorage.decryptString(await fs.readFile(file()));
    } catch {
      return null;
    }
  },
  async save(refreshToken) {
    if (!refreshToken) {
      await fs.rm(file(), { force: true });
      return;
    }
    if (!canEncrypt()) return;
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), safeStorage.encryptString(refreshToken), { mode: 0o600 });
  },
};
