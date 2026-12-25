import { BACKEND_URL } from '../config';
import { ApiClient } from './client';
import { tokenStore } from './token-store';

/** The one connection to the backend that the whole app uses */
export const api = new ApiClient(BACKEND_URL, tokenStore);
