/** A phone as the microphone, for devices that have none. Whoever listens makes the code for it, and says here when somebody talks there. */
import { KNOWN } from './post';

export type Said = 'here' | 'begin' | 'end' | 'drop';
export interface Phone { /** What the code says */ address: string; close(): void }

/** null: that did not work. gone: the code is not known any more. */
export async function findPhone(says: (what: Said, id: string) => void, gone: () => void): Promise<Phone | null> {
  try {
    const answer = await fetch('/api/mic', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (!answer.ok) return null;
    const { token, address } = await answer.json() as { token?: unknown; address?: unknown };
    if (typeof token !== 'string' || typeof address !== 'string' || new URL(address).origin !== location.origin) return null;
    const line = new EventSource(`/api/mic/${encodeURIComponent(token)}/events`);
    line.onmessage = ({ data }) => {
      const { what, id = '' } = JSON.parse(String(data)) as { what: Said; id?: string };
      if (what === 'here' || KNOWN.test(id)) says(what, id);
    };
    // It tries again by itself, except when nobody knows the code
    line.onerror = () => { if (line.readyState === EventSource.CLOSED) gone(); };
    return { address, close: () => line.close() };
  } catch { return null; }
}
