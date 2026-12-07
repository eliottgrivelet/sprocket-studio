import { h, toast } from '../ui/dom.js';
import { nav } from '../ui/chrome.js';
import { auth } from '../data/db.js';
import { navigate } from '../router.js';

function shell(app, ...children) {
  app.append(nav(), h('main', { class: 'auth-wrap' }, h('div', { class: 'auth-card' }, ...children)));
}
const field = (label, input) => h('label', { class: 'field' }, label, input);

function form(onSubmit, fields, submitLabel) {
  const err = h('div', { class: 'error-text', role: 'alert' });
  const btn = h('button', { class: 'btn primary lg', type: 'submit' }, submitLabel);
  const f = h('form', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, ...fields, err, btn);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = ''; btn.disabled = true;
    try { await onSubmit(); } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
  return f;
}

const PROVIDERS = { google: 'Continue with Google', github: 'Continue with GitHub' };
const ICONS = {
  google: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>',
  github: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 .5a11.5 11.5 0 0 0-3.6 22.4c.6.1.8-.3.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.2c0 .3.2.7.8.6A11.5 11.5 0 0 0 12 .5z"/></svg>',
};

// Google / GitHub buttons + "or" divider (cloud only).
function socialButtons(next) {
  if (!auth.cloud || !auth.providers.length) return null;
  const err = h('div', { class: 'error-text', role: 'alert' });
  const btns = auth.providers.filter((p) => PROVIDERS[p]).map((p) => {
    const b = h('button', { class: 'btn lg social', type: 'button' });
    b.innerHTML = ICONS[p];
    b.append(PROVIDERS[p]);
    b.onclick = async () => {
      b.disabled = true; err.textContent = '';
      try { await auth.signInWithProvider(p, next); } catch (e) { err.textContent = e.message; b.disabled = false; }
    };
    return b;
  });
  return [h('div', { class: 'social-list' }, ...btns), err, h('div', { class: 'or' }, h('span', null, 'or'))];
}

// Email-only sign in (cloud only): send a one-time link.
function magicLink(next) {
  if (!auth.cloud) return null;
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const box = h('div', { class: 'magic' });
  const show = () => {
    box.replaceChildren(form(async () => {
      await auth.sendMagicLink(email.value, next);
      box.replaceChildren(h('div', { class: 'note' }, `Check ${email.value} for a log-in link. It works once and expires in an hour.`));
    }, [field('Email', email)], 'Email me a log-in link'));
    email.focus();
  };
  box.append(h('button', { class: 'linkish', type: 'button', onclick: show }, 'No password? Email me a log-in link instead'));
  return box;
}

const redirectOf = (query) => {
  const r = query.get('redirect');
  return r && /^\/[\w\-/?=&%.]*$/.test(r) ? r : '/dashboard';
};

export function login({ app, query }) {
  const next = redirectOf(query);
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', required: true });
  shell(app,
    h('h1', null, 'Welcome back'),
    h('p', { class: 'muted', style: { margin: 0 } }, 'Log in to open your workshop.'),
    socialButtons(next),
    form(async () => {
      await auth.signIn({ email: email.value, password: pw.value });
      navigate(next, { replace: true });
    }, [field('Email', email), field('Password', pw)], 'Log in'),
    magicLink(next),
    h('div', { class: 'row' }, h('a', { href: '#/forgot-password' }, 'Forgot password?'), h('span', { class: 'grow' }),
      h('a', { href: `#/signup${query.get('redirect') ? `?redirect=${encodeURIComponent(query.get('redirect'))}` : ''}` }, 'Create an account')),
  );
}

export function signup({ app, query }) {
  const next = redirectOf(query);
  const name = h('input', { class: 'input', autocomplete: 'name', required: true, maxLength: 80 });
  const email = h('input', { class: 'input', type: 'email', autocomplete: 'email', required: true });
  const pw = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', required: true, minLength: 8 });
  const agree = h('label', { class: 'agree' }, h('input', { type: 'checkbox', required: true, name: 'agree' }),
    h('span', null, "I'm 13 or older and agree to the ", h('a', { href: '#/terms', target: '_blank' }, 'Terms'), ' and ', h('a', { href: '#/privacy', target: '_blank' }, 'Privacy policy'), '.'));
  // h() skips null parts and flattens arrays (the native append would print "null")
  const card = h('div', { style: { display: 'contents' } },
    h('h1', null, 'Start building'),
    h('p', { class: 'muted', style: { margin: 0 } }, auth.cloud ? 'Free. Your robots are saved to your account.' : 'Free. Your robots are stored in this browser.'),
    socialButtons(next),
    form(async () => {
      const res = await auth.signUp({ name: name.value, email: email.value, password: pw.value, next });
      if (res?.confirm) {
        card.replaceChildren(h('h1', null, 'Check your email'),
          h('div', { class: 'note' }, `We sent a link to ${email.value}. Click it to confirm your account and open your workshop.`),
          h('p', { class: 'muted' }, "Didn't get it? Check spam, or ", h('a', { href: '#/login' }, 'log in'), ' to have it sent again.'));
        return;
      }
      toast('Welcome to the workshop');
      navigate(next, { replace: true });
    }, [field('Your name', name), field('Email', email), field('Password (8+ characters)', pw), agree], 'Create account'),
    h('div', null, 'Already have an account? ', h('a', { href: '#/login' }, 'Log in')),
    auth.cloud ? h('p', { class: 'tiny', style: { margin: 0 } }, "Signing up with Google, GitHub or an email link means you're 13 or older and agree to the ", h('a', { href: '#/terms' }, 'Terms'), ' and ', h('a', { href: '#/privacy' }, 'Privacy policy'), '.') : null,
  );
  shell(app, card);
}

export function forgot({ app }) {
  const email = h('input', { class: 'input', type: 'email', required: true });
  const result = h('div');
  shell(app,
    h('h1', null, 'Reset password'),
    form(async () => {
      const tok = await auth.requestReset(email.value);
      if (auth.cloud) {
        result.replaceChildren(h('div', { class: 'note' }, `If an account exists for ${email.value}, we've emailed it a reset link.`));
        return;
      }
      result.replaceChildren(h('div', { class: 'note' },
        'No email server here, so the reset link appears below instead of in your inbox. ',
        tok ? h('a', { href: `#/reset-password?token=${encodeURIComponent(tok)}` }, 'Open reset link') : 'If that account exists on this device, a link would appear here.'));
    }, [h('p', { class: 'muted', style: { margin: 0 } }, "Enter your account's email."), field('Email', email)], 'Send reset link'),
    result,
    h('a', { href: '#/login' }, 'Back to log in'),
  );
}

export function reset({ app, query }) {
  const tok = query.get('token') || '';
  if (auth.cloud && !auth.getUser()) {
    shell(app, h('h1', null, 'Link expired'), h('p', { class: 'muted' }, 'That reset link has expired or was already used.'),
      h('a', { class: 'btn primary', href: '#/forgot-password' }, 'Send a new link'));
    return;
  }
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
