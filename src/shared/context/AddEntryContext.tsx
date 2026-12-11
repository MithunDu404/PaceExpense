/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react';

const AddEntryContext = createContext<(() => void) | null>(null);

/** Layout owns the Add sheet; pages open it through this. */
export const AddEntryProvider = AddEntryContext.Provider;

export function useOpenAddEntry(): () => void {
    const open = useContext(AddEntryContext);
    if (!open) throw new Error('useOpenAddEntry must be used inside Layout');
    return open;
}
