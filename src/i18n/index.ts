import { en, type Texts } from './en.ts';
import { ru } from './ru.ts';

export type Lang = 'en' | 'ru';
export const LANGS: Record<Lang, Texts> = { en, ru };
/** Texts of the current language. Read it when drawing, never keep a copy. */
export let T: Texts = en;
export function setLang(l: Lang): void { T = LANGS[l]; if (typeof document !== 'undefined') document.documentElement.lang = l; }
