/** What #lab shows. Only types, every folder may import them. */
/** One thing in #lab: a figure, a weapon, a movement, a sound. Each folder exports a list of them from its lab.ts. */
export interface LabItem {
  id: string;                                       // also in the address: #lab=sword
  group: string;
  length: number;                                   // seconds of the slider, 0: nothing moves
  open(place: HTMLElement, shown: Shown): LabView | Promise<LabView>;
}
/** What somebody wants to see, the same for everything. path and helmet may change while something is open, for a new color it is opened anew. */
export interface Shown {
  path: boolean;                                    // the way of the blade, and what the rules count as a hit
  helmet: string | null;                            // the name of its model
  color: string;
}
/** From where: above is how high and how large it hangs in the game */
export type From = 'above' | 'front' | 'side' | 'behind';
export interface LabView {
  look?(from: From): void;                          // only what can be seen from all sides
  models?: readonly string[];                       // what is drawn there, for the versions of them (src/view/versions.ts)
  wears?: boolean;                                  // somebody who has a colour and a helmet, and strikes
  at(time: number, playing: boolean): void;         // for every picture, and when the slider is moved
  close(): void;
}
