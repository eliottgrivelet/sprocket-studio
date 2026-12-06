// Reports elements that stick out past a 390 px wide (phone) viewport on each page.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const f = document.getElementById('f');
await new Promise((r) => f.addEventListener('load', r, { once: true }));
const w = f.contentWindow, d = f.contentDocument;
const desc = (el) => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '') + (el.textContent.trim() ? `"${el.textContent.trim().slice(0, 18)}"` : '');
const routes = (new URLSearchParams(location.search).get('routes') || '/,/dashboard,/community,/tutorials,/login,/signup').split(',');
for (const route of routes) {
  w.location.hash = route; await sleep(2500);
  const W = d.documentElement.clientWidth, bad = [];
  for (const el of d.querySelectorAll('#app *')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > W + 1 && !bad.some((b) => b.el.contains(el))) bad.push({ el, r });
  }
  console.log(`[O] ${route} scrollW=${d.documentElement.scrollWidth} W=${W}: ` + bad.slice(0, 10).map(({ el, r }) => `${desc(el)}[${Math.round(r.left)}..${Math.round(r.right)}]`).join(' | '));
}
document.title = 'O done';
