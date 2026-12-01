import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, BellRing } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { apiGet, apiPost } from "@/lib/api";
import { brl, brlCompact, dateBR, pct, SYSTEM_BY_NAME, SYSTEMS, scopeQuery, useSystemScope } from "@/lib/systems";
import { KpiCard, PageHeader, StatusBadge, SystemPill } from "@/components/cs";
import ExportMenu from "@/components/ExportMenu";
import type { Dashboard, Finance, ReminderResult } from "@/lib/types";

export default function Overview() {
  const [scope, setScope] = useSystemScope();
  const navigate = useNavigate();
  const { search } = useLocation();
  const qc = useQueryClient();
  const dash = useQuery({ queryKey: ["dashboard", scope], queryFn: () => apiGet<Dashboard>(`/dashboard${scopeQuery(scope)}`) });
  const fin = useQuery({ queryKey: ["finance", scope], queryFn: () => apiGet<Finance>(`/finance${scopeQuery(scope)}`) });
  const d = dash.isError ? undefined : dash.data;
  const history = fin.isError ? [] : (fin.data?.mrr_history ?? []);
  const s = d?.summary;
  const loading = !d;
  const shown = scope ? SYSTEMS.filter((x) => x.name === scope) : SYSTEMS;

  const remind = useMutation({
    mutationFn: (id: string) => apiPost<ReminderResult>(`/payments/${id}/remind`),
    onSuccess: (r) => toast.success(r.message),
  });
  const pay = useMutation({
    mutationFn: (id: string) => apiPost(`/payments/${id}/pay`),
    onSuccess: () => {
      qc.invalidateQueries();
      toast.success("Pagamento baixado como recebido");
    },
  });

  return (
    <div className="rise-in space-y-8">
      <PageHeader
        title={scope ? `Visão Geral · ${scope}` : "Visão Geral"}
        subtitle={d ? `Saúde das assinaturas em ${dateBR(d.today)}` : "Saúde das assinaturas de todos os sistemas"}
        actions={<ExportMenu system={scope} datasets={["clientes", "pagamentos", "mrr"]} label="Exportar relatório" />}
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard testId="kpi-mrr" loading={loading} label="MRR consolidado" value={s ? brl(s.mrr) : ""} hint={s ? `ARR ${brl(s.arr)}` : undefined} accent="#0f766e" />
        <KpiCard testId="kpi-active" loading={loading} label="Assinantes ativos" value={s ? String(s.active_count) : ""} hint={s ? `${s.canceled_count} cancelados no histórico` : undefined} />
        <KpiCard testId="kpi-overdue" loading={loading} label="Inadimplência" value={s ? brl(s.overdue_amount) : ""} hint={s ? `${s.overdue_count} clientes · ${pct(s.default_rate)} da base` : undefined} accent="#b91c1c" />
        <KpiCard testId="kpi-ticket" loading={loading} label="Ticket médio" value={s ? brl(s.avg_ticket) : ""} hint={s ? `Recebido no mês ${brl(s.received_month)} de ${brl(s.expected_month)}` : undefined} />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {shown.map((meta) => {
          const slice = d?.by_system.find((b) => b.system === meta.name);
          const share = slice && s && s.mrr ? (slice.mrr / s.mrr) * 100 : 0;
          return (
            <button
              key={meta.name}
              data-testid={`system-card-${meta.name.toLowerCase()}`}
              onClick={() => (scope ? navigate({ pathname: "/cadastros", search }) : setScope(meta.name))}
              className="group relative overflow-hidden rounded-xl border bg-card p-5 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(15,23,42,0.07)]"
            >
              <div className="absolute -top-10 -right-10 size-32 rounded-full opacity-60" style={{ backgroundColor: meta.soft }} />
              <div className="relative flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-lg text-white" style={{ backgroundColor: meta.color }}>
                    <meta.icon className="size-5" />
                  </span>
                  <div>
                    <p className="font-semibold">{meta.name}</p>
                    <p className="text-xs text-muted-foreground">{meta.tagline}</p>
                  </div>
                </div>
                <ArrowRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />
              </div>
              <p className="tnum relative mt-5 text-2xl font-semibold">{slice ? brl(slice.mrr) : "—"}<span className="ml-1 text-xs font-normal text-muted-foreground">/mês</span></p>
              <div className="relative mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${share}%`, backgroundColor: meta.color }} />
              </div>
              <div className="relative mt-3 flex gap-4 text-xs text-muted-foreground">
                <span><b className="text-foreground">{slice?.active ?? "—"}</b> ativos</span>
                <span><b className="text-red-700">{slice?.overdue ?? "—"}</b> em atraso</span>
                <span><b className="text-foreground">{slice?.canceled ?? "—"}</b> cancelados</span>
              </div>
            </button>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <div className="rounded-xl border bg-card p-5 xl:col-span-3">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-semibold">Faturamento por sistema · 12 meses</h2>
            <span className="text-xs text-muted-foreground">valores faturados</span>
          </div>
          <div data-testid="overview-revenue-chart" className="h-[260px]">
            {history.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history} margin={{ left: 0, right: 8, top: 4 }}>
                  <defs>
                    {shown.map((m) => (
                      <linearGradient key={m.name} id={`g-${m.name}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={m.color} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={m.color} stopOpacity={0.02} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => brlCompact(v)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={80} />
                  <Tooltip formatter={(value: number, name: string) => [brl(value), name]} contentStyle={{ borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 }} />
                  {shown.map((m) => (
                    <Area key={m.name} type="monotone" dataKey={m.name} stackId="1" stroke={m.color} strokeWidth={2} fill={`url(#g-${m.name})`} />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full animate-pulse rounded-lg bg-muted/60" />
            )}
          </div>
        </div>

        <div className="rounded-xl border bg-card p-5 xl:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="size-4 text-red-600" />
            <h2 className="font-semibold">Alertas de cobrança</h2>
          </div>
          <div className="divide-y">
            {d?.alerts.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma cobrança em atraso 🎉</p>}
            {!d && <p className="py-8 text-center text-sm text-muted-foreground">Carregando alertas…</p>}
            {d?.alerts.map((p) => (
              <div key={p.id} data-testid={`alert-row-${p.id}`} className="flex items-center gap-3 py-2.5">
                <span className="h-8 w-1 rounded-full" style={{ backgroundColor: SYSTEM_BY_NAME[p.system].color }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.client_name}</p>
                  <p className="text-xs text-muted-foreground">Venceu {dateBR(p.due_date)} · <span className="tnum">{brl(p.amount)}</span></p>
                </div>
                <Button size="icon-sm" variant="ghost" title="Enviar lembrete" data-testid={`alert-remind-${p.id}`} onClick={() => remind.mutate(p.id)}>
                  <BellRing className="size-4" />
                </Button>
                <Button size="xs" variant="outline" data-testid={`alert-pay-${p.id}`} onClick={() => pay.mutate(p.id)}>Baixar</Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-xl border bg-card">
        <div className="flex items-center justify-between p-5 pb-3">
          <h2 className="font-semibold">Últimos pagamentos recebidos</h2>
          <Button variant="ghost" size="sm" data-testid="see-all-payments" onClick={() => navigate({ pathname: "/pagamentos", search })}>
            Ver todos <ArrowRight className="size-4" />
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/70 text-xs text-muted-foreground">
              <tr className="h-10 text-left">
                <th className="px-5 font-medium">Cliente</th>
                <th className="px-3 font-medium">Sistema</th>
                <th className="px-3 font-medium">Pago em</th>
                <th className="px-3 font-medium">Forma</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-5 text-right font-medium">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {d?.recent_payments.map((p) => (
                <tr key={p.id} data-testid={`recent-payment-${p.id}`} className="h-11 transition-colors hover:bg-slate-50">
                  <td className="px-5 font-medium">{p.client_name}</td>
                  <td className="px-3"><SystemPill system={p.system} /></td>
                  <td className="tnum px-3 text-muted-foreground">{dateBR(p.paid_at)}</td>
                  <td className="px-3 text-muted-foreground">{p.method}</td>
                  <td className="px-3"><StatusBadge status={p.status} /></td>
                  <td className="tnum px-5 text-right font-medium">{brl(p.amount)}</td>
                </tr>
              ))}
              {!d && <tr><td colSpan={6} className="py-10 text-center text-sm text-muted-foreground">Carregando pagamentos…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
