export const DATA_MODE = (import.meta.env.MODE === 'offline' ? 'offline' : 'cloud') as 'cloud' | 'offline';

export const FEATURES = {
    auth: DATA_MODE === 'cloud',
    ai: DATA_MODE === 'cloud',
    cloudSync: DATA_MODE === 'cloud',
} as const;
