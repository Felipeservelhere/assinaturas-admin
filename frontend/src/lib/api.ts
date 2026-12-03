// Typed data layer the screens call (apiGet("/clients"), ...). Behind it is lib/adapter.ts, which
// answers each path from the REAL CSAdmin API (api/*.php) and returns the shapes in lib/types.ts.
import { route } from "./adapter";

export { ApiError } from "./errors";

type JsonBody = unknown;

const request = <T>(method: string, path: string, body?: JsonBody): Promise<T> => route<T>(method, path, body);

export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body?: JsonBody) => request<T>("POST", path, body ?? null);
export const apiPut = <T>(path: string, body?: JsonBody) => request<T>("PUT", path, body ?? null);
export const apiPatch = <T>(path: string, body?: JsonBody) => request<T>("PATCH", path, body ?? null);
export const apiDelete = <T>(path: string) => request<T>("DELETE", path);
