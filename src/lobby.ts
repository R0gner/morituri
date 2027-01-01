/** The only place that talks to the lobby of Couchgames. What it says and expects: docs/platform.md in couchgames-gg/couchgames. */
import { connect, realPad, type Lobby } from 'couchgames-sdk';
import type { Person } from './sim';

export { realPad, type Lobby };

/** null: the page was opened directly */
export const findLobby = (): Promise<Lobby | null> => connect();

export const peopleOf = (lobby: Lobby): Person[] => lobby.group.people.map(({ id, name, color }) => ({ id, name, color, bot: false }));
