import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Navigate, Routes, Route } from "react-router-dom";
import AppShell from "@/components/AppShell";
const Login = lazy(() => import("@/components/Login"));
import { useSessao } from "@/lib/session";
import { aquecerDados } from "@/lib/adapter";
import { PageSkeleton } from "@/components/Loader";
import { Pages, warmAllPages } from "@/lib/pages";

const P = Pages;
const page = (C: ComponentType) => (
  <Suspense fallback={<PageSkeleton />}>
    <C />
  </Suspense>
);

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  const sessao = useSessao();
  const pronto = !sessao.isPending;

  useEffect(() => {
    if (!pronto) return;
    // Some com fade (a classe is-done vem do CSS do splash no index.html) e só depois sai do DOM.
    const splash = document.getElementById("boot-loader");
    if (splash) { splash.classList.add("is-done"); window.setTimeout(() => splash.remove(), 500); }
    const u = sessao.data?.user;
    if (u) {
      aquecerDados(!!u.permissoes?.receita);
      warmAllPages();
    }
  }, [pronto, sessao.data?.user]);

  if (sessao.isPending) return null; // the HTML boot loader stays on screen meanwhile
  if (sessao.isError) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="max-w-sm space-y-3">
          <p className="text-lg font-semibold text-slate-900">Não consegui falar com o painel Calory</p>
          <p className="text-sm text-slate-500">{sessao.error.message}</p>
          <button onClick={() => sessao.refetch()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Tentar de novo</button>
        </div>
      </div>
    );
  }
  if (!sessao.data.user) return <Suspense fallback={<div className="min-h-dvh bg-[#f2f4f8]" />}><Login /></Suspense>;

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={page(P.Overview)} />
        <Route path="/cadastros" element={page(P.Clients)} />
        <Route path="/pagamentos" element={page(P.Payments)} />
        <Route path="/financeiro" element={page(P.Finance)} />
        <Route path="/equipe" element={page(P.Team)} />
        <Route path="/representantes" element={<Navigate to="/equipe" replace />} />
        <Route path="/contadores" element={page(P.Accountants)} />
        <Route path="*" element={page(P.Overview)} />
      </Route>
    </Routes>
  );
}
