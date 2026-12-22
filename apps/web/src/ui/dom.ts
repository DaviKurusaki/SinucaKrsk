type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k === 'class') e.className = String(v); else if (k in e && k !== 'list' && k !== 'style') (e as unknown as Props)[k] = v; else e.setAttribute(k, v === true ? '' : String(v)); }
  const put = (c: Child) => { if (Array.isArray(c)) c.forEach(put); else if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c)); }; put(kids); return e;
}
export const btn = (t: string, on: () => void, cls = '', extra: Props = {}) => h('button', { type: 'button', class: 'b ' + cls, onclick: on, ...extra }, t);
export const field = (label: string, el: HTMLElement, note = '') => h('label', { class: 'f' }, h('span', null, label), el, note && h('small', null, note));
export const select = <T extends string | number>(v: T, opts: [T, string][], on: (v: T) => void) => { const s = h('select', { onchange: () => on(opts[s.selectedIndex][0]) }, ...opts.map(([, t]) => h('option', null, t))); s.selectedIndex = Math.max(0, opts.findIndex((o) => o[0] === v)); return s; };
export const range = (v: number, min: number, max: number, step: number, on: (v: number) => void) => { const i = h('input', { type: 'range', min, max, step, oninput: () => on(Number(i.value)) }); i.value = String(v); return i; };
export const check = (v: boolean, t: string, on: (v: boolean) => void) => { const i = h('input', { type: 'checkbox', checked: v, onchange: () => on(i.checked) }); return h('label', { class: 'c' }, i, h('span', null, t)); };
