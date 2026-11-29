import "server-only";

/**
 * The network call used for WordPress requests. Isolated so tests can
 * replace it with a fake WordPress (see tests/helpers/fake-wordpress.ts).
 */
export const wordpressTransport = {
  fetch: (url: string, init: RequestInit): Promise<Response> => fetch(url, init),
};
