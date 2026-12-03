import path from "node:path";
import { defineConfig, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { visualEdits } from "@emergentbase/visual-edits/vite";

// Supervisor exports DISABLE_HOT_RELOAD=true when the platform sets ENABLE_RELOAD=false.
const hotReloadDisabled = process.env.DISABLE_HOT_RELOAD === "true";

// Visual Edits (x-* JSX tagging, overlay, /edit-file endpoint) is dev-server-only by
// default (apply: serve); escape hatch mirrors DISABLE_HOT_RELOAD.
const visualEditsDisabled = process.env.DISABLE_VISUAL_EDITS === "true";

// Branded error overlay (build + runtime errors); escape hatch mirrors the two above.
const emergentOverlayDisabled = process.env.DISABLE_EMERGENT_OVERLAY === "true";

// Fails open: a broken overlay package must degrade to "no overlay" (Vite's own overlay
// takes over), never to "no dev server". Never let a preview aid take the app down.
async function loadEmergentOverlay() {
  if (emergentOverlayDisabled) return null;
  try {
    const mod = await import("@emergentbase/overlay/vite");
    return mod.emergentOverlay();
  } catch (e) {
    console.warn("[emergent-overlay] plugin failed to load; using Vite's overlay instead:", e instanceof Error ? e.message : e);
    return null;
  }
}

// Pod inotify quota is node-shared and routinely exhausted; native fs.watch EMFILEs at
// boot. Polling is the load-bearing default (set before Vite evaluates the config).
if (!hotReloadDisabled) {
  process.env.CHOKIDAR_USEPOLLING = "true";
}

// Which Calory panel the dev server talks to (see the /csadmin proxy below).
const CSADMIN_URL = new URL(process.env.CSADMIN_ALVO || "https://admin.calory.com.br");
const CSADMIN_ALVO = CSADMIN_URL.origin;
const CSADMIN_ORIGIN = CSADMIN_URL.origin;
const CSADMIN_PATH = CSADMIN_URL.pathname.replace(/\/$/, "");

// https://vite.dev/config/
export default defineConfig(async () => {
  const emergentOverlay = await loadEmergentOverlay();
  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(visualEditsDisabled ? [] : [visualEdits()]),
      // No isServe guard: this factory takes no ConfigEnv arg, so build purity here rests
      // on the package's own `apply: "serve"`.
      ...(emergentOverlay ? [emergentOverlay] : []),
    ],
    resolve: {
      alias: [
        { find: "@", replacement: path.resolve(__dirname, "./src") },
        // lucide 1.x dropped brand logos; src/lib/lucide-react.tsx restores them on top of the real package.
        { find: /^lucide-react$/, replacement: path.resolve(__dirname, "./src/lib/lucide-react.tsx") },
        { find: "lucide-react-upstream", replacement: path.resolve(__dirname, "./node_modules/lucide-react") },
        // recharts 3's Tooltip callback types reject the annotations agents write; src/lib/recharts.tsx adapts them.
        { find: /^recharts$/, replacement: path.resolve(__dirname, "./src/lib/recharts.tsx") },
        { find: "recharts-upstream", replacement: path.resolve(__dirname, "./node_modules/recharts") },
      ],
    },
    // Every shipped dep, pre-bundled up front. Vite discovers deps lazily, so the first
    // import outside the initial graph would trigger a re-optimize + reload mid-session.
    optimizeDeps: {
      include: [
        "@base-ui/react/button",
        "@base-ui/react/checkbox",
        "@base-ui/react/dialog",
        "@base-ui/react/input",
        "@base-ui/react/menu",
        "@base-ui/react/merge-props",
        "@base-ui/react/popover",
        "@base-ui/react/select",
        "@base-ui/react/tabs",
        "@base-ui/react/use-render",
        "@tanstack/react-query",
        "class-variance-authority",
        "clsx",
        "date-fns",
        "@icons-pack/react-simple-icons",
        "lucide-react-upstream",
        "motion/react",
        "next-themes",
        "qrcode",
        "react",
        "react-day-picker",
        "react-dom/client",
        "react-is",
        "react-router-dom",
        "recharts-upstream",
        "sonner",
        "tailwind-merge",
      ],
    },
    server: {
      host: true,
      port: 3000,
      allowedHosts: true,
      // Preview probe + /edit-file are cross-origin from the Emergent tab; Vite defaults to localhost-only CORS.
      cors: true,
      // No hmr.clientPort override: Vite infers the WS target from window.location, which
      // is correct on both localhost:3000 (smoke) and the https/:443 preview proxy.
      // Build-error rendering: emergent-overlay when it loaded, else Vite's own overlay.
      hmr: hotReloadDisabled ? false : { overlay: !emergentOverlay },
      watch: hotReloadDisabled ? null : { usePolling: true, interval: 300 },
      // Real data: /csadmin/* goes to the Calory panel (api/*.php) so the browser sees ONE origin
      // and the panel's session cookie + CSRF/Origin checks work as they do on the panel itself.
      // CSADMIN_ALVO picks the panel: production by default, or e.g. http://localhost/CSAdmin.
      proxy: {
        "/csadmin": {
          target: CSADMIN_ALVO,
          changeOrigin: true,
          secure: true,
          rewrite: (p) => CSADMIN_PATH + p.replace(/^\/csadmin/, ""),
          configure: (proxy) => {
            // api/*.php compares the Origin header with Host; present the panel's own origin.
            proxy.on("proxyReq", (req) => {
              if (req.getHeader("origin")) req.setHeader("origin", CSADMIN_ORIGIN);
              req.removeHeader("referer");
            });
            // O painel marca o cookie de sessão como "Secure" (só HTTPS). Em localhost o navegador
            // aceita mesmo em http, mas pelo IP da rede (ex.: celular em http://192.168.x.x:3000)
            // ele descarta o cookie e o login nunca "pega". Aqui no servidor de desenvolvimento
            // tiramos só o "Secure" — o resto (HttpOnly, SameSite) continua igual. Em produção o
            // app fica no mesmo domínio HTTPS do painel e nada disso passa por aqui.
            proxy.on("proxyRes", (res, req) => {
              const cookies = res.headers["set-cookie"];
              const host = String(req.headers.host ?? "");
              const ehLocalhost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
              if (cookies && !ehLocalhost) {
                res.headers["set-cookie"] = cookies.map((c) => c.replace(/;\s*secure\b/gi, ""));
              }
            });
          },
        },
      },
    },
  } satisfies UserConfig;
});
