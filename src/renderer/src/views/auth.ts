// Sign in and create account
import { $ } from '../lib/dom';
import { errorMessage } from '../lib/errors';
import { show } from '../router';

let creating = false;
let onReady: () => void = () => {};

function render(): void {
  $('auth-title').textContent = creating ? 'Create account' : 'Sign in';
  $('auth-submit').textContent = creating ? 'Create account' : 'Sign in';
  $('auth-switch').textContent = creating ? 'Have an account? Sign in' : 'New here? Create an account';
  $<HTMLInputElement>('auth-password').autocomplete = creating ? 'new-password' : 'current-password';
  $('auth-error').textContent = '';
}

/** Shows or hides the menu depending on whether someone is signed in */
export function setSignedIn(email: string | null): void {
  $('sidebar').hidden = email === null;
  $('account-email').textContent = email ?? '';
}

export function showSignIn(): void {
  setSignedIn(null);
  $<HTMLInputElement>('auth-password').value = '';
  show('auth');
}

/** Checks for a saved login. `ready` runs after every sign in. */
export async function initAuth(ready: () => void): Promise<void> {
  onReady = ready;

  $('auth-switch').addEventListener('click', () => {
    creating = !creating;
    render();
  });

  $('auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = $<HTMLButtonElement>('auth-submit');
    submit.disabled = true;
    $('auth-error').textContent = '';
    try {
      const email = $<HTMLInputElement>('auth-email').value;
      const password = $<HTMLInputElement>('auth-password').value;
      const user = await (creating ? window.auth.signup(email, password) : window.auth.login(email, password));
      $<HTMLInputElement>('auth-password').value = '';
      setSignedIn(user.email);
      onReady();
    } catch (err) {
      $('auth-error').textContent = errorMessage(err);
    } finally {
      submit.disabled = false;
    }
  });

  $('sign-out').addEventListener('click', async () => {
    await window.auth.logout();
    showSignIn();
  });

  window.auth.onSignedOut(showSignIn);

  render();
  try {
    const user = await window.auth.current();
    if (user) {
      setSignedIn(user.email);
      onReady();
      return;
    }
  } catch {
    // The backend is not running: show the sign-in screen, which says so when you try
  }
  showSignIn();
}
