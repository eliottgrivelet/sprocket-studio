// Crash reporting (hosted mode). Uncaught errors and unhandled promise rejections are
// sent to Supabase's report_error() (supabase/schema.sql), which stores them where only
// the site owner can see them (Table Editor → error_reports).
//
// Privacy: no account details are sent. Email addresses, share-link tokens, sign-in
// codes and JWTs are scrubbed from messages, stacks and the page address first.
// Errors from browser extensions and cross-origin scripts are ignored. At most 5 different
// errors are sent per page load.
import { RELEASE } from '../release.js';

const MAX_PER_LOAD = 5;
const IGNORE = [
  /ResizeObserver loop/i, // harmless browser warning
  /^Script error\.?$/i, // cross-origin script, no details
  /Failed to fetch dynamically imported module/i, // usually a deploy mid-visit; reload fixes it
];

export function redact(s) {
  return String(s ?? '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/(\/share\/)[^\s/?#'")]+/g, '$1[token]')
    .replace(/([?&#](?:token|token_hash|code|access_token|refresh_token|type)=)[^&\s#'"]+/gi, '$1[redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt]');
}

export function browserName(ua = navigator.userAgent) {
  // most specific first: Edge and Opera also say "Chrome", and Chrome also says "Safari"
  const NAMES = [['Edg', 'Edge'], ['OPR', 'Opera'], ['Firefox', 'Firefox'], ['Chrome', 'Chrome'], ['Version', 'Safari']];
  let m = null, name = 'Other';
  for (const [k, n] of NAMES) { m = ua.match(new RegExp(`${k}/(\\d+)`)); if (m) { name = n; break; } }
  if (/Brave/.test(ua)) name = 'Brave';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return `${name}${m ? ` ${m[1]}` : ''}${os ? ` on ${os}` : ''}`;
}

const page = () => redact(`${location.pathname}${location.hash}`).replace(/\?.*$/, '');

// send(args) -> Promise; returns report(message, stack) for manual use and tests.
export function installErrorReporting(send, { win = window } = {}) {
  let sent = 0;
  const seen = new Set();
  const report = (message, stack) => {
    const msg = redact(message).slice(0, 500).trim() || 'Unknown error';
    const st = stack ? redact(stack).slice(0, 4000) : null;
    if (sent >= MAX_PER_LOAD || IGNORE.some((re) => re.test(msg))) return false;
    if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(`${stack || ''} ${message || ''}`)) return false;
    const key = `${msg}|${(st || '').slice(0, 200)}`;
    if (seen.has(key)) return false;
    seen.add(key); sent++;
    Promise.resolve()
      .then(() => send({ p_message: msg, p_stack: st, p_page: page(), p_browser: browserName(), p_release: RELEASE }))
      .catch(() => { /* never let reporting cause more errors */ });
    return true;
  };
  win.addEventListener('error', (e) => {
    if (e.filename && !e.filename.startsWith(location.origin)) return; // someone else's script
    report(e.error?.name && e.message && !e.message.includes(e.error.name) ? `${e.error.name}: ${e.message}` : e.message || 'Error', e.error?.stack);
  });
  win.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    report(r?.message ? `${r.name || 'Error'}: ${r.message}` : String(r), r?.stack);
  });
  return report;
}
