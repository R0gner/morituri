/** The build of this run is not needed any more. */
import { rm } from 'node:fs/promises';

export default (): Promise<void> => rm(`dist-test/${process.env['MORITURI_PORT']}`, { recursive: true, force: true });
