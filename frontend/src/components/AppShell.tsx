import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { LayoutDashboard, Users, CreditCard, LineChart, Plus, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";
import { SYSTEMS, useSystemScope } from "@/lib/systems";
import NewClientDialog from "@/components/NewClientDialog";

const NAV = [
  { to: "/", label: "Visão Geral", icon: LayoutDashboard, id: "overview" },
  { to: "/cadastros", label: "Cadastros & Assinaturas", icon: Users, id: "clients" },
  { to: "/pagamentos", label: "Pagamentos", icon: CreditCard, id: "payments" },
  { to: "/financeiro", label: "Financeiro & Projeções", icon: LineChart, id: "finance" },
];

export default function AppShell() {
  const [scope, setScope] = useSystemScope();
  const { search } = useLocation();
  const [newOpen, setNewOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-6 px-6">
          <NavLink to={{ pathname: "/", search }} data-testid="brand-logo" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Layers className="size-4.5" strokeWidth={2.4} />
            </span>
            <span className="leading-none">
              <span className="block text-[15px] font-bold tracking-tight">CS Hub</span>
              <span className="block text-[11px] text-muted-foreground">Gestão de assinaturas</span>
            </span>
          </NavLink>
          <nav className="hidden flex-1 items-center gap-1 lg:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                end={n.to === "/"}
                to={{ pathname: n.to, search }}
                data-testid={`nav-${n.id}`}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground",
                    isActive && "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                  )
                }
              >
                <n.icon className="size-4" />
                {n.label}
              </NavLink>
            ))}
          </nav>
          <Button data-testid="new-client-button" className="ml-auto h-9" onClick={() => setNewOpen(true)}>
            <Plus className="size-4" /> Novo Cliente
          </Button>
        </div>
        <nav className="mx-auto flex max-w-[1360px] gap-1 overflow-x-auto px-6 pb-2 lg:hidden">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              end={n.to === "/"}
              to={{ pathname: n.to, search }}
              data-testid={`mobile-nav-${n.id}`}
              className={({ isActive }) =>
                cn(
                  "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground",
                  isActive && "bg-accent text-accent-foreground",
                )
              }
            >
              <n.icon className="size-3.5" />
              {n.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <div className="border-b bg-white">
        <div className="mx-auto flex max-w-[1360px] items-center gap-2 overflow-x-auto px-6 py-2.5">
          <span className="mr-1 shrink-0 text-xs font-medium text-muted-foreground">Sistema:</span>
          <button
            data-testid="scope-all"
            onClick={() => setScope(null)}
            className={cn(
              "shrink-0 rounded-full border px-3.5 py-1 text-sm font-medium transition-[background-color,color,border-color] duration-150",
              scope === null ? "border-slate-900 bg-slate-900 text-white" : "bg-white text-slate-600 hover:border-slate-400",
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
                onClick={() => setScope(s.name)}
                className="flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm font-medium transition-[background-color,color,border-color] duration-150"
                style={
                  active
                    ? { backgroundColor: s.color, borderColor: s.color, color: "#fff" }
                    : { borderColor: `${s.color}55`, color: s.color, backgroundColor: s.soft }
                }
              >
                <s.icon className="size-3.5" strokeWidth={2.2} />
                {s.name}
              </button>
            );
          })}
        </div>
      </div>

      <main className="mx-auto max-w-[1360px] px-6 py-8">
        <Outlet />
      </main>

      <NewClientDialog open={newOpen} onOpenChange={setNewOpen} defaultSystem={scope} />
      <Toaster richColors />
    </div>
  );
}
