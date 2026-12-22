// Shared by playwright.config.ts and e2e/fixtures.ts, so the dev server port and the base URL
// used to scope injected cookies never drift apart.
export const PORT = 3100;
export const baseURL = `http://127.0.0.1:${PORT}`;
