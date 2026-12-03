import { lazy } from "react";

// Each page is its own chunk: the first paint only downloads the shell + the page you opened,
// and the heavy bits (recharts, dialogs) arrive only when a screen needs them.
const loaders = {
  "/": () => import("@/pages/Overview"),
  "/cadastros": () => import("@/pages/Clients"),
  "/pagamentos": () => import("@/pages/Payments"),
  "/financeiro": () => import("@/pages/Finance"),
  "/equipe": () => import("@/pages/Team"),
  "/contadores": () => import("@/pages/Accountants"),
} as const;

export type PagePath = keyof typeof loaders;

export const Pages = {
  Overview: lazy(loaders["/"]),
  Clients: lazy(loaders["/cadastros"]),
  Payments: lazy(loaders["/pagamentos"]),
  Finance: lazy(loaders["/financeiro"]),
  Team: lazy(loaders["/equipe"]),
  Accountants: lazy(loaders["/contadores"]),
};

const warmed = new Set<string>();

/** Downloads a page's chunk ahead of the click (hover/focus/touch on the menu). */
export function prefetchPage(path: string) {
  if (warmed.has(path) || !(path in loaders)) return;
  warmed.add(path);
  void loaders[path as PagePath]().catch(() => warmed.delete(path));
}

/** After the first screen settles, quietly warm the rest so later clicks are instant. */
export function warmAllPages() {
  const run = () => Object.keys(loaders).forEach(prefetchPage);
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}
