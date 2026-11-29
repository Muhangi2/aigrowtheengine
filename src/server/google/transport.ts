import "server-only";

/** Network calls to Google, isolated so tests can use a fake Google (tests/helpers/fake-google.ts). */
export const googleTransport = {
  fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
};
