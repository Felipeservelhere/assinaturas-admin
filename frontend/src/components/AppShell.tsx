import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Bell, ChevronDown, CreditCard, FileBarChart, LayoutDashboard, Plus, Users } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { dateBR, SYSTEMS, useSystemScope } from "@/lib/systems";
import { SystemLogo } from "@/components/cs";
import NewClientDialog from "@/components/NewClientDialog";
import type { Dashboard } from "@/lib/types";

const NAV = [
  { to: "/", label: "Visão Geral", icon: LayoutDashboard, id: "overview" },
  { to: "/cadastros", label: "Assinaturas & Clientes", icon: Users, id: "clients" },
  { to: "/pagamentos", label: "Cobranças", icon: CreditCard, id: "payments" },
  { to: "/financeiro", label: "Financeiro", icon: FileBarChart, id: "finance" },
];

function LogoTrio({ size = 26, ring = "ring-[#0f172a]" }: { size?: number; ring?: string }) {
  return (
    <span className="flex -space-x-2">
      {SYSTEMS.map((s) => (
        <SystemLogo key={s.name} system={s.name} size={size} className={cn("ring-2", ring)} />
      ))}
    </span>
  );
}

function ScopeSwitcher() {
  const [scope, setScope] = useSystemScope();
  return (
    <div data-testid="scope-switcher" className="flex items-center gap-1 overflow-x-auto rounded-full bg-slate-100 p-1">
      <button
        data-testid="scope-all"
        onClick={() => setScope(null)}
        className={cn(
          "shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-[background-color,color,box-shadow] duration-150",
          scope === null ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800",
        )}
      >
        Todos
      </button>
      {SYSTEMS.map((s) => {
        const active = scope === s.name;
        return (
          <button
            key={s.name}
            data-testid={`scope-${s.name.toLowerCase()}`}
            onClick={() => setScope(active ? null : s.name)}
            className={cn(
              "flex shrink-0 items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm font-medium transition-[background-color,color,box-shadow] duration-150",
              active ? "bg-white shadow-sm" : "text-slate-500 hover:text-slate-800",
            )}
            style={active ? { color: s.color } : undefined}
          >
            <SystemLogo system={s.name} size={24} />
            <span className="hidden sm:inline">{s.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function AppShell() {
  const [scope] = useSystemScope();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [newOpen, setNewOpen] = useState(false);
  const { data, isError } = useQuery({ queryKey: ["dashboard", null], queryFn: () => apiGet<Dashboard>("/dashboard") });
  const dash = isError ? undefined : data;
  const online = !!dash;

  return (
    <div className="min-h-screen bg-[#f5f7fb]">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] flex-col bg-[#0f172a] text-slate-300 lg:flex">
        <NavLink to={{ pathname: "/", search }} data-testid="brand-logo" className="flex items-center gap-3 px-5 pt-7 pb-9">
          <LogoTrio size={30} />
          <span>
            <span className="block text-[17px] leading-none font-semibold tracking-tight text-white">CS Hub</span>
            <span className="mt-1 block text-xs text-slate-400">Assinaturas</span>
          </span>
        </NavLink>

        <nav className="flex flex-col gap-1.5 px-3">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              end={n.to === "/"}
              to={{ pathname: n.to, search }}
              data-testid={`nav-${n.id}`}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center gap-3 rounded-xl px-3.5 py-3 text-[14px] font-medium transition-colors duration-150",
                  isActive ? "text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-xl bg-[#2563eb] shadow-[0_8px_20px_-8px_rgba(37,99,235,0.8)]"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <n.icon className="relative size-5" strokeWidth={1.9} />
                  <span className="relative">{n.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <button
          data-testid="new-client-button"
          onClick={() => setNewOpen(true)}
          className="mx-3 mt-6 flex items-center gap-3 rounded-xl border border-dashed border-white/15 px-3.5 py-3 text-sm font-medium text-slate-300 transition-[background-color,border-color] duration-150 hover:border-white/30 hover:bg-white/5"
        >
          <Plus className="size-5" strokeWidth={1.9} /> Novo cliente
        </button>

        <div data-testid="system-status" className="mx-3 mt-auto mb-5 rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-emerald-400">
            <span className={cn("size-2.5 rounded-full", online ? "bg-emerald-400 shadow-[0_0_0_4px_rgba(52,211,153,0.15)]" : "bg-slate-500")} />
            {online ? "Sistemas online" : "Conectando…"}
          </p>
          <p className="mt-3 text-xs text-slate-400">Última atualização</p>
          <p className="tnum text-xs text-slate-300">{dash ? dateBR(dash.today) : "—"}</p>
        </div>
      </aside>

      <div className="lg:pl-[240px]">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-8">
            <span className="lg:hidden"><LogoTrio size={26} ring="ring-white" /></span>
            <ScopeSwitcher />
            <div className="ml-auto flex items-center gap-2 sm:gap-4">
              <button
                data-testid="notifications-button"
                title="Cobranças em atraso"
                onClick={() => navigate({ pathname: "/pagamentos", search })}
                className="relative grid size-10 place-items-center rounded-full text-slate-600 transition-colors duration-150 hover:bg-slate-100"
              >
                <Bell className="size-5" />
                {dash && dash.summary.overdue_count > 0 && (
                  <span data-testid="notifications-badge" className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                    {dash.summary.overdue_count}
                  </span>
                )}
              </button>
              <div data-testid="user-menu" className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">AD</span>
                <span className="hidden text-sm font-medium text-slate-700 sm:block">Administrador</span>
                <ChevronDown className="hidden size-4 text-slate-400 sm:block" />
              </div>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                end={n.to === "/"}
                to={{ pathname: n.to, search }}
                data-testid={`mobile-nav-${n.id}`}
                className={({ isActive }) => cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500", isActive && "bg-blue-600 text-white")}
              >
                <n.icon className="size-3.5" />
                {n.label}
              </NavLink>
            ))}
            <button data-testid="mobile-new-client-button" onClick={() => setNewOpen(true)} className="flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500">
              <Plus className="size-3.5" /> Novo cliente
            </button>
          </nav>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-8">
          <Outlet />
        </main>
      </div>

      <NewClientDialog open={newOpen} onOpenChange={setNewOpen} defaultSystem={scope} />
      <Toaster richColors />
    </div>
  );
}
