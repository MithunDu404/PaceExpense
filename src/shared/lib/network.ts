export const NO_CONNECTION = "Can't reach the server. Check your internet connection and try again.";

/** Browsers word a failed request differently: Chrome, Firefox, then Safari. */
export const isNetworkError = (message: string) => /failed to fetch|networkerror|load failed|network request failed/i.test(message);
