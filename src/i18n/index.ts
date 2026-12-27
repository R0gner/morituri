/** The texts in the language that is set: `t().title`. English if there is none in that language. */
import { de } from './de';
import { en } from './en';

export type Texts = typeof en;
export const LANGUAGES: Readonly<Record<string, Texts>> = { en, de };

let texts: Texts = en;
export const t = (): Texts => texts;
export function setLanguage(code: string): void {
  const short = code.slice(0, 2).toLowerCase(), known = short in LANGUAGES ? short : 'en';
  texts = LANGUAGES[known]!;
  if (typeof document !== 'undefined') document.documentElement.lang = known;
}
