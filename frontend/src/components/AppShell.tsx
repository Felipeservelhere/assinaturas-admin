import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { LayoutDashboard, Users, CreditCard, LineChart, Plus, Check, Layers } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { brl, SYSTEMS, useSystemScope } from "@/lib/systems";
import { SystemLogo } from "@/components/cs";
import NewClientDialog from "@/components/NewClientDialog";
import type { Dashboard } from "@/lib/types";

const NAV = [
  { to: "/", label: "Visão Geral", icon: LayoutDashboard, id: "overview" },
  { to: "/cadastros", label: "Cadastros & Planos", icon: Users, id: "clients" },
  { to: "/pagamentos", label: "Cobranças", icon: CreditCard, id: "payments" },
  { to: "/financeiro", label: "Financeiro", icon: LineChart, id: "finance" },
];

function LogoTrio({ size = 26 }: { size?: number }) {
  return (
    <span className="flex -space-x-2">
      {SYSTEMS.map((s) => (
        <SystemLogo key={s.name} system={s.name} size={size} className="ring-2 ring-[#0b1120]" />
      ))}
    </span>
  );
}

export default function AppShell() {
  const [scope, setScope] = useSystemScope();
  const { search } = useLocation();
  const [newOpen, setNewOpen] = useState(false);
  const { data, isError } = useQuery({ queryKey: ["dashboard", null], queryFn: () => apiGet<Dashboard>("/dashboard") });
  const dash = isError ? undefined : data;

  return (
    <div className="min-h-screen bg-background">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col bg-[#0b1120] text-slate-300 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_60%_at_0%_0%,rgba(234,88,12,0.14),transparent_60%),radial-gradient(100%_50%_at_100%_100%,rgba(37,99,235,0.16),transparent_60%)]" />
        <NavLink to={{ pathname: "/", search }} data-testid="brand-logo" className="relative flex items-center gap-3 px-6 pt-7 pb-8">
          <span className="grid size-10 place-items-center rounded-xl bg-white/10 text-white ring-1 ring-white/15">
            <Layers className="size-5" />
          </span>
          <span>
            <span className="block text-lg leading-none font-semibold tracking-tight text-white">CS Hub</span>
            <span className="mt-1 block text-xs text-slate-400">Gestão de assinaturas</span>
          </span>
        </NavLink>

        <p className="relative px-6 pb-2 text-[11px] font-medium tracking-[0.14em] text-slate-500 uppercase">Menu</p>
        <nav className="relative flex flex-col gap-1 px-3">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              end={n.to === "/"}
              to={{ pathname: n.to, search }}
              data-testid={`nav-${n.id}`}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-medium transition-colors duration-150",
                  isActive ? "text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-200",
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl bg-white/10 ring-1 ring-white/10" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                  )}
                  <n.icon className="relative size-[18px]" />
                  <span className="relative">{n.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="relative mt-auto p-4">
          <div className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
            <LogoTrio />
            <p className="mt-3 text-sm font-medium text-white">3 sistemas conectados</p>
            <p className="tnum text-xs text-slate-400">{dash ? `${brl(dash.summary.mrr)} / mês` : "carregando…"}</p>
            <button
              data-testid="new-client-button"
              onClick={() => setNewOpen(true)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-semibold text-slate-900 transition-[transform,background-color] duration-150 hover:bg-slate-100 active:scale-[0.98]"
            >
              <Plus className="size-4" /> Novo cliente
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile / tablet top nav */}
      <header className="sticky top-0 z-30 bg-[#0b1120] text-white lg:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <LogoTrio size={24} />
          <span className="font-semibold">CS Hub</span>
          <button data-testid="mobile-new-client-button" onClick={() => setNewOpen(true)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900">
            <Plus className="size-3.5" /> Novo
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              end={n.to === "/"}
              to={{ pathname: n.to, search }}
              data-testid={`mobile-nav-${n.id}`}
              className={({ isActive }) => cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-400", isActive && "bg-white/10 text-white")}
            >
              <n.icon className="size-3.5" />
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <div className="lg:pl-[248px]">
        {/* System showcase / scope switcher */}
        <div className="mx-auto max-w-[1400px] px-4 pt-6 sm:px-8">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <button
              data-testid="scope-all"
              onClick={() => setScope(null)}
              className={cn(
                "relative flex items-center gap-3 overflow-hidden rounded-2xl p-4 text-left transition-[box-shadow,background-color,opacity] duration-200",
                scope === null
                  ? "bg-[#0b1120] text-white shadow-[0_14px_30px_-14px_rgba(11,17,32,0.7)]"
                  : "border border-slate-200 bg-white text-slate-900 opacity-80 hover:opacity-100",
              )}
            >
              <LogoTrio size={30} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Todos</span>
                <span className={cn("tnum block truncate text-xs", scope === null ? "text-slate-400" : "text-slate-500")}>
                  {dash ? `${dash.summary.active_count} assinantes` : "—"}
                </span>
              </span>
              {scope === null && <Check className="absolute top-3 right-3 size-4 text-white/70" />}
            </button>
            {SYSTEMS.map((s) => {
              const slice = dash?.by_system.find((b) => b.system === s.name);
              const active = scope === s.name;
              return (
                <button
                  key={s.name}
                  data-testid={`scope-${s.name.toLowerCase()}`}
                  onClick={() => setScope(active ? null : s.name)}
                  className={cn(
                    "group relative flex items-center gap-3 overflow-hidden rounded-2xl border bg-white p-4 text-left transition-[box-shadow,opacity,border-color,transform] duration-200 hover:-translate-y-0.5",
                    scope && !active ? "opacity-60 hover:opacity-100" : "",
                  )}
                  style={{
                    borderColor: active ? s.color : "#e2e8f0",
                    boxShadow: active ? `0 0 0 1px ${s.color}, 0 14px 30px -16px ${s.color}` : undefined,
                    background: active ? `linear-gradient(135deg, ${s.soft} 0%, #ffffff 70%)` : undefined,
                  }}
                >
                  <SystemLogo system={s.name} size={42} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{s.name}</span>
                    <span className="tnum block truncate text-xs text-slate-500">
                      {slice ? `${brl(slice.mrr)} · ${slice.active} ativos` : s.tagline}
                    </span>
                  </span>
                  <span className="absolute inset-x-0 bottom-0 h-[3px] origin-left transition-transform duration-300" style={{ backgroundColor: s.color, transform: active ? "scaleX(1)" : "scaleX(0.18)" }} />
                  {active && <Check className="absolute top-3 right-3 size-4" style={{ color: s.color }} />}
                </button>
              );
            })}
          </div>
        </div>

        <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-8">
          <Outlet />
        </main>
      </div>

      <NewClientDialog open={newOpen} onOpenChange={setNewOpen} defaultSystem={scope} />
      <Toaster richColors />
    </div>
  );
}
