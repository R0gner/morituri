/** What #lab shows. Only types, every folder may import them. */
/** One thing in #lab: a figure, a weapon, a movement, a sound. Each folder exports a list of them from its lab.ts. */
export interface LabItem {
  id: string;                                       // also in the address: #lab=sword
  group: string;
  length: number;                                   // seconds of the slider, 0: nothing moves
  open(place: HTMLElement): LabView | Promise<LabView>;
}
export interface LabView {
  at(time: number, playing: boolean): void;         // for every picture, and when the slider is moved
  close(): void;
}
