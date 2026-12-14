export const DATA_MODE = (import.meta.env.MODE === 'offline' ? 'offline' : 'cloud') as 'cloud' | 'offline';

export const FEATURES = {
    auth: DATA_MODE === 'cloud',
    /** The cloud AI functions need their own deploy and keys, so they are opted into. */
    ai: DATA_MODE === 'cloud' && import.meta.env.VITE_CLOUD_AI === '1',
    cloudSync: DATA_MODE === 'cloud',
} as const;
