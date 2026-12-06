import { h, toast } from '../ui/dom.js';
import { nav } from '../ui/chrome.js';
import { auth } from '../data/db.js';
import { navigate } from '../router.js';

function shell(app, ...children) {
  app.append(nav(), h('div', { class: 'auth-wrap' }, h('div', { class: 'auth-card' }, ...children)));
}
const field = (label, input) => h('label', { class: 'field' }, label, input);

function form(onSubmit, fields, submitLabel) {
  const err = h('div', { class: 'error-text' });
  const btn = h('button', { class: 'btn primary lg', type: 'submit' }, submitLabel);
  const f = h('form', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, ...fields, err, btn);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = ''; btn.disabled = true;
    try { await onSubmit(); } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
  return f;
}

export function login({ app, query }) {
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', required: true });
  shell(app,
    h('h1', null, 'Welcome back'),
    h('p', { class: 'muted', style: { margin: 0 } }, 'Log in to open your workshop.'),
    form(async () => {
      await auth.signIn({ email: email.value, password: pw.value });
      navigate(query.get('redirect') || '/dashboard', { replace: true });
    }, [field('Email', email), field('Password', pw)], 'Log in'),
    h('div', { class: 'row' }, h('a', { href: '#/forgot-password' }, 'Forgot password?'), h('span', { class: 'grow' }),
      h('a', { href: `#/signup${query.get('redirect') ? `?redirect=${encodeURIComponent(query.get('redirect'))}` : ''}` }, 'Create an account')),
  );
}

export function signup({ app, query }) {
  const name = h('input', { class: 'input', autocomplete: 'name', required: true, maxLength: 80 });
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true, minLength: 8 });
  shell(app,
    h('h1', null, 'Start building'),
    h('p', { class: 'muted', style: { margin: 0 } }, 'Free. Your robots are stored in this browser.'),
    form(async () => {
      await auth.signUp({ name: name.value, email: email.value, password: pw.value });
      toast('Welcome to the workshop! 🛠');
      navigate(query.get('redirect') || '/dashboard', { replace: true });
    }, [field('Your name', name), field('Email', email), field('Password (8+ characters)', pw)], 'Create account'),
    h('div', null, 'Already have an account? ', h('a', { href: '#/login' }, 'Log in')),
  );
}

export function forgot({ app }) {
  const email = h('input', { class: 'input', type: 'email', required: true });
  const result = h('div');
  shell(app,
    h('h1', null, 'Reset password'),
    form(async () => {
      const tok = auth.requestReset(email.value);
      result.replaceChildren(h('div', { class: 'note' },
        'No email server here, so the reset link appears below instead of in your inbox. ',
        tok ? h('a', { href: `#/reset-password?token=${encodeURIComponent(tok)}` }, 'Open reset link →') : 'If that account exists on this device, a link would appear here.'));
    }, [h('p', { class: 'muted', style: { margin: 0 } }, "Enter your account's email."), field('Email', email)], 'Send reset link'),
    result,
    h('a', { href: '#/login' }, '← Back to log in'),
  );
}

export function reset({ app, query }) {
  const tok = query.get('token') || '';
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true, minLength: 8 });
  const pw2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true });
  shell(app,
    h('h1', null, 'Choose a new password'),
    form(async () => {
      if (pw.value !== pw2.value) throw new Error("Passwords don't match.");
      await auth.resetPassword(tok, pw.value);
      toast('Password updated');
      navigate('/dashboard', { replace: true });
    }, [field('New password', pw), field('Repeat it', pw2)], 'Update password'),
  );
}
