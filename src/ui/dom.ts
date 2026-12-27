/** Small helpers for plain DOM. */
const FILES = import.meta.glob<string>('./icons/*.svg', { query: '?raw', import: 'default', eager: true });

type Child = Node | string | null | false | undefined;
/** make('div.plate', { onclick }, 'text') */
export function make<K extends keyof HTMLElementTagNameMap>(what: K | `${K}.${string}`, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = what.split('.'), e = document.createElement(tag as K);
  if (classes.length) e.className = classes.join(' ');
  Object.assign(e, props);
  e.append(...children.filter((c): c is Node | string => !!c));
  return e;
}
/** Only for our own pictures. The policy of the page forbids style="..." in them. */
export function svg(code: string, name = ''): HTMLElement {
  const e = make('i', { className: `icon ${name}`.trim(), innerHTML: code });
  e.setAttribute('aria-hidden', 'true');
  return e;
}
export function icon(name: string, color?: string): HTMLElement {
  const code = FILES[`./icons/${name}.svg`];
  if (!code) throw new Error(`There is no icon ${name}`);
  const e = svg(code, `icon-${name}`);
  if (color) e.style.color = color;
  return e;
}
export const fill = (text: string, values: Readonly<Record<string, string | number>>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));
