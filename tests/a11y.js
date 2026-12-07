// Quick accessibility audit, run inside a page (tests/a11y.html?route=...): names for
// buttons/links/inputs, alt text, landmarks, heading order, focusable custom controls.
export function audit(doc = document) {
  const issues = [];
  const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') && doc.getElementById(el.getAttribute('aria-labelledby'))?.textContent
    || el.getAttribute('title') || el.textContent || el.querySelector('img[alt]')?.getAttribute('alt') || '').trim();
  const desc = (el) => `<${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? ` class="${el.className}"` : ''}>${(el.textContent || '').trim().slice(0, 30)}`;
  for (const el of doc.querySelectorAll('button, a[href], [role=button]')) {
    if (!vis(el)) continue;
    const n = name(el);
    if (!n) issues.push(`no accessible name: ${desc(el)}`);
    else if (/^[^\p{L}\p{N}]{1,3}$/u.test(n) && !el.getAttribute('aria-label') && !el.getAttribute('title')) issues.push(`symbol-only name "${n}": ${desc(el)}`);
  }
  for (const el of doc.querySelectorAll('input, select, textarea')) {
    if (!vis(el) || el.type === 'hidden') continue;
    const labelled = el.labels?.length || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title');
    if (!labelled) issues.push(`unlabelled ${el.tagName.toLowerCase()}${el.type ? `[type=${el.type}]` : ''} placeholder="${el.placeholder || ''}"`);
  }
  for (const img of doc.querySelectorAll('img')) if (!img.hasAttribute('alt')) issues.push(`img without alt: ${img.src.slice(-40)}`);
  for (const el of doc.querySelectorAll('[onclick], .robot .print, .part, .olist > div, .tv-card')) {
    if (!vis(el) || /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) continue;
    if (el.tabIndex < 0 && !el.closest('button, a')) issues.push(`clickable but not keyboard-focusable: ${desc(el)}`);
  }
  if (!doc.documentElement.lang) issues.push('html has no lang');
  if (!doc.querySelector('main, [role=main]') && !doc.querySelector('.ed')) issues.push('no <main> landmark');
  const hs = [...doc.querySelectorAll('h1,h2,h3,h4')].filter(vis).map((h) => +h.tagName[1]);
  if (hs.length && !hs.includes(1) && !doc.querySelector('.ed')) issues.push('no h1');
  for (let i = 1; i < hs.length; i++) if (hs[i] > hs[i - 1] + 1) { issues.push(`heading jumps h${hs[i - 1]} -> h${hs[i]}`); break; }
  return [...new Set(issues)];
}
