import type { SavedCopy, UserData } from '@/shared/data/types';

// The last data seen, kept on this device so the online app opens with it at
// once and checks with the server after. Only ever shown, never saved back.
const CACHE = 'pace-copy';
// Goes up when the shape of UserData changes, so an old copy isn't misread.
const VERSION = 1;
const at = (userId: string) => `/pace-copy/${userId}`;

export const savedCopy: SavedCopy = {
    async read(userId) {
        const response = await (await caches.open(CACHE)).match(at(userId));
        const copy = response && (await response.json() as { version: number; data: UserData });
        return copy?.version === VERSION ? copy.data : null;
    },
    async write(userId, data) {
        await (await caches.open(CACHE)).put(at(userId), new Response(JSON.stringify({ version: VERSION, data })));
    },
    async clear() {
        await caches.delete(CACHE);
    },
};
