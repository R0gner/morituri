/**
 * Who is ready on the page where everybody chooses, for whoever draws it and for whoever decides online whether a match begins. The same as in
 * every game of the lobby: "Choosing something for oneself" in docs/controls.md of Couchgames. Everything belongs to a person, by their id.
 */
export interface Chooser { id: string; ready: boolean; /** false: nobody waits for them, their device is gone or nobody has touched it for long */ here: boolean }

/** Whom the others wait for. Whoever is alone waits for nobody, not even for themselves. */
export const missingOf = (all: readonly Chooser[]): string[] => (all.length > 1 ? all.filter((c) => c.here && !c.ready).map((c) => c.id) : []);
/** The first one who is here. They may begin without waiting. */
export const leaderOf = (all: readonly Chooser[]): string | null => (all.find((c) => c.here) ?? all[0])?.id ?? null;
