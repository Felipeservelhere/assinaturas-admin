import { NavLink, Outlet, useLocation } from "react-router-dom";
import { AvisosSino } from "@/components/Avisos";
import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import { Calculator, CreditCard, FileBarChart, LayoutDashboard, LogOut, Users, UsersRound } from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { brl, SYSTEMS, useSystemScope } from "@/lib/systems";
import { SystemLogo } from "@/components/cs";
import { TopProgress } from "@/components/Loader";
import { prefetchPage } from "@/lib/pages";
import { logout, useSessao } from "@/lib/session";

const PAPEL: Record<string, string> = { dono: "Dono", admin: "Administrador", operador: "Operador" };
const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
const warm = (to: string) => ({ onMouseEnter: () => prefetchPage(to), onFocus: () => prefetchPage(to), onTouchStart: () => prefetchPage(to) });

interface NavItem { to: string; label: string; icon: LucideIcon; id: string }

const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Principal",
    items: [
      { to: "/", label: "Visão Geral", icon: LayoutDashboard, id: "overview" },
      { to: "/cadastros", label: "Assinaturas & Clientes", icon: Users, id: "clients" },
      { to: "/pagamentos", label: "Pagamentos", icon: CreditCard, id: "payments" },
      { to: "/financeiro", label: "Financeiro", icon: FileBarChart, id: "finance" },
    ],
  },
  {
    title: "Relacionamento",
    items: [
      { to: "/equipe", label: "Equipe", icon: UsersRound, id: "team" },
      { to: "/contadores", label: "Contadores", icon: Calculator, id: "accountants" },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

function LogoTrio({ size = 26, ring = "ring-[#0c1427]" }: { size?: number; ring?: string }) {
  return (
    <span className="flex -space-x-2">
      {SYSTEMS.map((s) => <SystemLogo key={s.name} system={s.name} size={size} className={cn("ring-2", ring)} />)}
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
        className={cn("shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-[background-color,color,box-shadow] duration-150",
          scope === null ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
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
            className={cn("flex shrink-0 items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm font-medium transition-[background-color,color,box-shadow] duration-150",
              active ? "bg-white shadow-sm" : "text-slate-500 hover:text-slate-800")}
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

function SideLink({ n, search }: { n: NavItem; search: string }) {
  return (
    <NavLink
      end={n.to === "/"}
      to={{ pathname: n.to, search }}
      viewTransition
      {...warm(n.to)}
      data-testid={`nav-${n.id}`}
      className={({ isActive }) =>
        cn("group relative flex items-center gap-3 rounded-2xl px-2.5 py-2 text-[14px] font-medium transition-colors duration-150",
          isActive ? "text-white" : "text-slate-400 hover:text-white")
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden
            className={cn("absolute inset-0 rounded-2xl bg-gradient-to-r from-[#2563eb] to-[#4f46e5] shadow-[0_10px_24px_-10px_rgba(59,130,246,0.9)] transition-[opacity,transform] duration-300 ease-out",
              isActive ? "scale-100 opacity-100" : "scale-[0.96] opacity-0")}
          />
          <span className={cn("relative grid size-9 place-items-center rounded-xl transition-[background-color,transform] duration-200 group-hover:scale-105",
            isActive ? "bg-white/20" : "bg-white/[0.05] group-hover:bg-white/10")}>
            <n.icon className="size-[18px]" strokeWidth={2} />
          </span>
          <span className="relative">{n.label}</span>
        </>
      )}
    </NavLink>
  );
}

export default function AppShell() {
  const { search } = useLocation();
  const { data, isError } = useQuery({ queryKey: ["shell"], queryFn: () => apiGet<{ mrr: number; overdue_count: number }>("/shell") });
  const dash = isError ? undefined : data;
  const user = useSessao().data?.user;
  const nome = user?.nome || user?.usuario || "";
  // Cobranças e Financeiro só para quem tem a permissão "receita" no painel
  const podeVer = (n: NavItem) =>
    n.id === "payments" || n.id === "finance" ? !!user?.permissoes?.receita
    : n.id === "team" ? !!user?.permissoes?.senhas
    : true;

  return (
    <div className="min-h-screen bg-[#f5f7fb] print:bg-white">
      <TopProgress />
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] print:!hidden flex-col overflow-hidden bg-gradient-to-b from-[#0c1427] via-[#0e1830] to-[#111d3a] text-slate-300 lg:flex">
        <div className="pointer-events-none absolute -top-24 -left-16 size-64 rounded-full bg-blue-600/25 blur-3xl" />
        <div className="pointer-events-none absolute bottom-10 -right-24 size-64 rounded-full bg-orange-500/10 blur-3xl" />

        <NavLink to={{ pathname: "/", search }} data-testid="brand-logo" className="relative mx-4 mt-5 mb-6 flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-white/10 backdrop-blur">
          <LogoTrio size={30} />
          <span className="min-w-0">
            <span className="block text-[16px] leading-none font-semibold tracking-tight text-white">CS Hub</span>
            <span className="tnum mt-1 block truncate text-[11px] text-slate-400">{dash ? `${brl(dash.mrr)}/mês` : "Assinaturas"}</span>
          </span>
        </NavLink>

        <div className="relative flex-1 space-y-6 overflow-y-auto px-3">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <p className="px-3 pb-2 text-[10.5px] font-semibold tracking-[0.16em] text-slate-500 uppercase">{g.title}</p>
              <nav className="flex flex-col gap-1">
                {g.items.filter(podeVer).map((n) => <SideLink key={n.to} n={n} search={search} />)}
              </nav>
            </div>
          ))}
        </div>

        <div className="relative space-y-3 p-4">
          <div data-testid="sidebar-profile" className="flex items-center gap-3 rounded-2xl px-2 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-bold text-white ring-2 ring-white/10">{iniciais(nome)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-white">{nome}</span>
              <span className="block truncate text-[11px] text-slate-500">{PAPEL[user?.papel ?? ""] ?? ""}</span>
            </span>
            <button data-testid="logout" title="Sair" onClick={() => void logout()}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[256px] print:!pl-0">
        <header className="sticky top-0 z-30 print:hidden border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-4 sm:px-8">
            <span className="lg:hidden"><LogoTrio size={26} ring="ring-white" /></span>
            <ScopeSwitcher />
            <div className="ml-auto flex items-center gap-2 sm:gap-4">
              <AvisosSino />
              <div data-testid="user-menu" className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700">{iniciais(nome)}</span>
                <span className="hidden text-sm font-medium text-slate-700 sm:block">{nome}</span>
                <button title="Sair" onClick={() => void logout()} className="grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100 lg:hidden">
                  <LogOut className="size-4" />
                </button>
              </div>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
            {ALL.filter(podeVer).map((n) => (
              <NavLink
                key={n.to}
                end={n.to === "/"}
                to={{ pathname: n.to, search }}
                viewTransition
                {...warm(n.to)}
                data-testid={`mobile-nav-${n.id}`}
                className={({ isActive }) => cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500", isActive && "bg-blue-600 text-white")}
              >
                <n.icon className="size-3.5" />
                {n.label}
              </NavLink>
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-8 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>

      <Toaster richColors />
    </div>
  );
}
