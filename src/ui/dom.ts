export function el<T extends HTMLElement = HTMLElement>(html: string, parent?: Element): T {
  const t = document.createElement('template'); t.innerHTML = html.trim();
  const n = t.content.firstElementChild as T; parent?.append(n); return n;
}
const seen = new WeakMap<Element, string>();
/** Writes text only when it changed, so a quiet HUD costs nothing. */
export function text(e: Element, s: string): void { if (seen.get(e) !== s) { seen.set(e, s); e.textContent = s; } }
/** Restarts a one-shot CSS animation class. */
export function replay(e: Element, cls: string): void { e.classList.remove(cls); void (e as HTMLElement).offsetWidth; e.classList.add(cls); }
export const hex = (n: number): string => '#' + n.toString(16).padStart(6, '0');
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}
export const num = (n: number): string => (n >= 100 || Number.isInteger(n) ? Math.round(n).toString() : n.toFixed(1).replace('.', ',').replace(',0', ''));
export const isTouch = (): boolean => document.documentElement.classList.contains('touch');
