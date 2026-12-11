export async function hashPin(pin: string): Promise<string> {
    const data = new TextEncoder().encode(pin);
    const digest = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(digest));
    return btoa(String.fromCharCode(...bytes));
}
