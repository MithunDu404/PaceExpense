/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext } from 'react';

/** Opens Ask Pace, optionally sending a question straight away. Null when
 * no AI is set up, so pages can hide their entry points. */
type OpenAsk = (question?: string) => void;

const AskContext = createContext<OpenAsk | null>(null);

/** Layout owns the assistant sheet; pages open it through this. */
export const AskProvider = AskContext.Provider;

export function useAskPace(): OpenAsk | null {
    return useContext(AskContext);
}
