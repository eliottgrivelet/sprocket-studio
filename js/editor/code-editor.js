// Minimal code editor: textarea over a syntax-highlighted <pre>, line gutter,
// Tab indents, inline error line.

import { h } from '../ui/dom.js';
import { icon } from '../ui/icons.js';

const KW = /\b(if|else|while|for|do|return|break|continue|switch|case|default|const|static|volatile|unsigned|signed|sizeof|true|false|HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|LED_BUILTIN)\b/;
const TY = /\b(void|int|long|short|float|double|char|bool|boolean|byte|word|String|Servo|u?int(8|16|32|64)_t|size_t)\b/;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function highlight(src) {
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(^[ \t]*#[^\n]*)|(\b\d+\.?\d*[fFuUlL]*\b|\b0x[0-9a-fA-F]+\b)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)/gm;
  let out = '', last = 0, m;
  while ((m = re.exec(src))) {
    out += esc(src.slice(last, m.index));
    const [t] = m;
    if (m[1]) out += `<span class="tk-com">${esc(t)}</span>`;
    else if (m[2]) out += `<span class="tk-str">${esc(t)}</span>`;
    else if (m[3]) out += `<span class="tk-pp">${esc(t)}</span>`;
    else if (m[4]) out += `<span class="tk-num">${esc(t)}</span>`;
    else if (m[5]) out += KW.test(t) && KW.exec(t)[0] === t ? `<span class="tk-kw">${t}</span>` : TY.test(t) && TY.exec(t)[0] === t ? `<span class="tk-ty">${t}</span>` : `<span class="tk-fn">${t}</span>`;
    else if (m[6]) out += KW.exec(t)?.[0] === t ? `<span class="tk-kw">${t}</span>` : TY.exec(t)?.[0] === t ? `<span class="tk-ty">${t}</span>` : esc(t);
    last = re.lastIndex;
  }
  return out + esc(src.slice(last)) + '\n';
}

export function codeEditor({ value = '', onChange, readOnly = false }) {
  const gutter = h('div', { class: 'gutter' });
  const pre = h('pre');
  const ta = h('textarea', { spellcheck: false, autocapitalize: 'off', autocomplete: 'off', readOnly, 'aria-label': 'Arduino C++ code' });
  const errBar = h('div', { class: 'code-err', style: { display: 'none' } });
  const wrap = h('div', { class: 'code-wrap' }, gutter, h('div', { class: 'code-stack' }, pre, ta));
  const el = h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 } }, wrap, errBar);
  let errLine = null;

  const render = () => {
    pre.innerHTML = highlight(ta.value);
    const n = ta.value.split('\n').length;
    gutter.innerHTML = Array.from({ length: n }, (_, i) => `<div class="${i + 1 === errLine ? 'errl' : ''}">${i + 1}</div>`).join('');
    ta.style.height = pre.offsetHeight + 'px';
    ta.style.width = pre.offsetWidth + 'px';
  };
  ta.value = value;
  ta.addEventListener('input', () => { render(); onChange?.(ta.value); });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart;
      ta.setRangeText('  ', s, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const s = ta.selectionStart;
      const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
      const indent = ta.value.slice(lineStart, s).match(/^\s*/)[0] + (ta.value[s - 1] === '{' ? '  ' : '');
      ta.setRangeText('\n' + indent, s, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === '}') {
      const s = ta.selectionStart;
      const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1;
      if (/^\s+$/.test(ta.value.slice(lineStart, s)) && s - lineStart >= 2) {
        e.preventDefault();
        ta.setRangeText('}', s - 2, ta.selectionEnd, 'end');
        ta.dispatchEvent(new Event('input'));
      }
    }
    e.stopPropagation(); // keep editor shortcuts (Delete, W/E/R) away from the 3D view
  });
  requestAnimationFrame(render);

  return {
    el,
    get value() { return ta.value; },
    setValue(v) { if (v !== ta.value) { ta.value = v; render(); } },
    setReadOnly(r) { ta.readOnly = r; },
    setError(err) {
      errLine = err?.line ?? null;
      errBar.style.display = err ? 'block' : 'none';
      errBar.replaceChildren(...(err ? [icon('warning', { size: 14 }), ' ', err.line ? `Line ${err.line}: ${err.message}` : err.message] : []));
      render();
    },
  };
}
