import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, BellRing, Users, Wallet } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { brl, brlCompact, dateBR, pct, SYSTEMS, scopeQuery, useSystemScope } from "@/lib/systems";
import { KpiCard, PageHeader, StatusBadge, SystemLogo } from "@/components/cs";
import ExportMenu from "@/components/ExportMenu";
import type { Dashboard, Finance, ReminderResult } from "@/lib/types";

const axis = { fontSize: 11, fill: "#94a3b8" };

export default function Overview() {
  const [scope] = useSystemScope();
  const navigate = useNavigate();
  const { search } = useLocation();
  const qc = useQueryClient();
  const dash = useQuery({ queryKey: ["dashboard", scope], queryFn: () => apiGet<Dashboard>(`/dashboard${scopeQuery(scope)}`) });
  const fin = useQuery({ queryKey: ["finance", scope], queryFn: () => apiGet<Finance>(`/finance${scopeQuery(scope)}`) });
  const d = dash.isError ? undefined : dash.data;
  const history = fin.isError ? [] : (fin.data?.mrr_history ?? []);
  const s = d?.summary;
  const shown = scope ? SYSTEMS.filter((x) => x.name === scope) : SYSTEMS;
  const receivedPct = s && s.expected_month ? Math.min(100, (s.received_month / s.expected_month) * 100) : 0;
  const prev = history.length > 1 ? history[history.length - 2].total : 0;
  const growth = prev && s ? ((s.mrr - prev) / prev) * 100 : 0;

  const remind = useMutation({
    mutationFn: (id: string) => apiPost<ReminderResult>(`/payments/${id}/remind`),
    onSuccess: (r) => toast.success(r.message, { description: "WhatsApp e e-mail (simulado)" }),
  });
  const pay = useMutation({
    mutationFn: (id: string) => apiPost(`/payments/${id}/pay`),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Pagamento confirmado");
    },
  });

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title={scope ? scope : "Visão geral"}
        subtitle={d ? `Atualizado em ${dateBR(d.today)}` : "Saúde das assinaturas dos seus sistemas"}
        actions={<ExportMenu system={scope} datasets={["clientes", "pagamentos", "mrr"]} label="Exportar relatório" />}
      />

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Hero MRR */}
        <div data-testid="hero-mrr" className="relative overflow-hidden rounded-3xl bg-[#0b1120] p-6 text-white shadow-[0_24px_50px_-24px_rgba(11,17,32,0.8)] sm:p-8 lg:col-span-2">
          <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-orange-500/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 left-1/3 size-72 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="pointer-events-none absolute right-1/4 -bottom-20 size-52 rounded-full bg-green-500/15 blur-3xl" />
          <div className="relative grid gap-6 md:grid-cols-[1fr_1.1fr]">
            <div>
              <p className="text-sm text-slate-400">Receita recorrente mensal</p>
              {s ? (
                <p data-testid="kpi-mrr-value" className="tnum mt-2 text-[44px] leading-none font-semibold tracking-tight">{brl(s.mrr)}</p>
              ) : (
                <div className="mt-2 h-11 w-56 animate-pulse rounded-lg bg-white/10" />
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${growth >= 0 ? "bg-emerald-400/15 text-emerald-300" : "bg-red-400/15 text-red-300"}`}>
                  {growth >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />} {growth >= 0 ? "+" : ""}{pct(growth)} vs mês anterior
                </span>
                <span className="tnum text-slate-400">ARR {s ? brl(s.arr) : "—"}</span>
              </div>
              <div className="mt-8 grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-slate-400">Ticket médio</p>
                  <p className="tnum mt-0.5 text-lg font-semibold">{s ? brl(s.avg_ticket) : "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Novos no mês</p>
                  <p className="tnum mt-0.5 text-lg font-semibold">{s ? s.new_this_month : "—"}</p>
                </div>
              </div>
              <div className="mt-6">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>Recebido no mês</span>
                  <span className="tnum text-white">{s ? `${brl(s.received_month)} de ${brl(s.expected_month)}` : "—"}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-gradient-to-r from-orange-500 via-blue-500 to-green-500 transition-[width] duration-700" style={{ width: `${Math.max(receivedPct, 2)}%` }} />
                </div>
              </div>
            </div>
            <div className="h-[200px] md:h-auto">
              {history.length > 0 && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={history} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="hero-g" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#ffffff" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} interval={2} />
                    <Tooltip formatter={(value: number) => [brl(value), "Faturado"]} contentStyle={{ borderRadius: 10, border: "none", fontSize: 12, color: "#0f172a" }} />
                    <Area type="monotone" dataKey="total" stroke="#ffffff" strokeWidth={2.2} fill="url(#hero-g)" />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-4">
          <KpiCard testId="kpi-active" icon={Users} loading={!s} label="Assinantes ativos" value={s ? String(s.active_count) : ""} hint={s ? `${s.canceled_count} cancelados no histórico` : undefined} accent="#2563eb" />
          <KpiCard testId="kpi-overdue" icon={Wallet} loading={!s} label="Inadimplência" value={s ? brl(s.overdue_amount) : ""} hint={s ? `${s.overdue_count} clientes · ${pct(s.default_rate)} da base` : undefined} accent="#dc2626" />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 xl:col-span-3">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-slate-900">Faturamento por sistema</h2>
              <p className="text-xs text-slate-500">Últimos 12 meses</p>
            </div>
            <div className="flex gap-3">
              {shown.map((m) => (
                <span key={m.name} className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="size-2 rounded-full" style={{ backgroundColor: m.color }} />{m.name}
                </span>
              ))}
            </div>
          </div>
          <div data-testid="overview-revenue-chart" className="h-[260px]">
            {history.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={history} margin={{ left: 0, right: 0, top: 4 }}>
                  <CartesianGrid stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => brlCompact(v)} tick={axis} axisLine={false} tickLine={false} width={80} />
                  <Tooltip cursor={{ fill: "#f8fafc" }} formatter={(value: number, name: string) => [brl(value), name]} contentStyle={{ borderRadius: 12, borderColor: "#e2e8f0", fontSize: 12 }} />
                  {shown.map((m, i) => (
                    <Bar key={m.name} dataKey={m.name} stackId="1" fill={m.color} radius={i === shown.length - 1 ? [6, 6, 0, 0] : 0} maxBarSize={28} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full animate-pulse rounded-xl bg-slate-100" />
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 xl:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-red-50 text-red-600"><AlertTriangle className="size-4" /></span>
            <div>
              <h2 className="font-semibold text-slate-900">Precisa de atenção</h2>
              <p className="text-xs text-slate-500">Cobranças vencidas</p>
            </div>
          </div>
          <div className="space-y-1">
            {d?.alerts.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Nenhuma cobrança em atraso 🎉</p>}
            {!d && <p className="py-10 text-center text-sm text-slate-500">Carregando…</p>}
            {d?.alerts.map((p) => (
              <div key={p.id} data-testid={`alert-row-${p.id}`} className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-slate-50">
                <SystemLogo system={p.system} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{p.client_name}</p>
                  <p className="text-xs text-slate-500">Venceu {dateBR(p.due_date)} · <span className="tnum font-medium text-red-600">{brl(p.amount)}</span></p>
                </div>
                <Button size="icon-sm" variant="ghost" title="Enviar lembrete" data-testid={`alert-remind-${p.id}`} onClick={() => remind.mutate(p.id)}>
                  <BellRing className="size-4" />
                </Button>
                <Button size="xs" variant="outline" data-testid={`alert-pay-${p.id}`} onClick={() => pay.mutate(p.id)}>Dar baixa</Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200/80 bg-white">
        <div className="flex items-center justify-between p-6 pb-3">
          <div>
            <h2 className="font-semibold text-slate-900">Últimos pagamentos</h2>
            <p className="text-xs text-slate-500">Recebimentos mais recentes</p>
          </div>
          <Button variant="ghost" size="sm" data-testid="see-all-payments" onClick={() => navigate({ pathname: "/pagamentos", search })}>
            Ver todos <ArrowRight className="size-4" />
          </Button>
        </div>
        <div className="divide-y divide-slate-100 px-3 pb-3">
          {!d && <p className="py-10 text-center text-sm text-slate-500">Carregando pagamentos…</p>}
          {d?.recent_payments.map((p) => (
            <div key={p.id} data-testid={`recent-payment-${p.id}`} className="flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-slate-50">
              <SystemLogo system={p.system} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{p.client_name}</p>
                <p className="text-xs text-slate-500">{p.system} · {p.plan}</p>
              </div>
              <span className="hidden text-xs text-slate-500 sm:block">{p.method}</span>
              <span className="tnum hidden w-24 text-xs text-slate-500 md:block">{dateBR(p.paid_at)}</span>
              <StatusBadge status={p.status} />
              <span className="tnum w-28 text-right text-sm font-semibold text-slate-900">{brl(p.amount)}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
