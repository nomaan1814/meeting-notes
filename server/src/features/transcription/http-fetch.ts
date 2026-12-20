/** The function used for outgoing HTTP calls. Tests replace it with a fake. */
export const HTTP_FETCH = Symbol('HTTP_FETCH');
export type HttpFetch = typeof fetch;
