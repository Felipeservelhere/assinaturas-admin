import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet, FileText, TrendingUp } from "lucide-react";
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { brl, brlCompact, pct, SYSTEM_BY_NAME, SYSTEMS, scopeQuery, useSystemScope } from "@/lib/systems";
import { KpiCard, PageHeader, SystemPill } from "@/components/cs";
import ExportMenu, { download, exportUrl } from "@/components/ExportMenu";
import type { Dataset } from "@/components/ExportMenu";
import type { Finance as FinanceData } from "@/lib/types";

const axis = { fontSize: 11, fill: "#64748b" };
const tooltipStyle = { borderRadius: 8, borderColor: "#e2e8f0", fontSize: 12 };

function ChartCard({ title, hint, children, testId, className = "" }: { title: string; hint?: string; children: React.ReactNode; testId: string; className?: string }) {
  return (
    <div data-testid={testId} className={`rounded-3xl border border-slate-200/80 bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

const REPORTS: { d: Dataset; title: string; desc: string }[] = [
  { d: "mrr", title: "MRR & projeção", desc: "Faturado x recebido por mês + 6 meses projetados" },
  { d: "pagamentos", title: "Pagamentos", desc: "Todas as cobranças com status, forma e datas" },
  { d: "clientes", title: "Cadastros", desc: "Base de assinantes com plano, valor e vencimento" },
];

export default function Finance() {
  const [scope] = useSystemScope();
  const { data, isError } = useQuery({ queryKey: ["finance", scope], queryFn: () => apiGet<FinanceData>(`/finance${scopeQuery(scope)}`) });
  const f = isError ? undefined : data;
  const s = f?.summary;
  const shown = scope ? SYSTEMS.filter((x) => x.name === scope) : SYSTEMS;

  const forecast = f
    ? [
        ...f.mrr_history.slice(-6).map((h) => ({ label: h.label, real: h.total, projected: null as number | null, band: null as [number, number] | null })),
        ...f.projection.map((p) => ({ label: p.label, real: null as number | null, projected: p.projected, band: [p.pessimistic, p.optimistic] as [number, number] })),
      ]
    : [];
  if (f && forecast.length > 6) {
    // connect the projection line to the last actual month
    forecast[5] = { ...forecast[5], projected: f.summary.mrr };
  }
  const lastProj = f?.projection[f.projection.length - 1];
  const totalLate = f?.delinquency.reduce((a, b) => a + b.amount, 0) ?? 0;

  return (
    <div className="rise-in space-y-8">
      <PageHeader
        title={scope ? `Financeiro & Projeções · ${scope}` : "Financeiro & Projeções"}
        subtitle="Receita recorrente, churn, inadimplência e projeção dos próximos 6 meses."
        actions={<ExportMenu system={scope} datasets={["mrr", "pagamentos", "clientes"]} label="Exportar CSV/Excel" />}
      />

      <section className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <KpiCard testId="fin-kpi-mrr" loading={!s} label="MRR" value={s ? brl(s.mrr) : ""} hint={s ? `ARR ${brl(s.arr)}` : undefined} accent="#0f172a" />
        <KpiCard testId="fin-kpi-received" loading={!s} label="Recebido no mês" value={s ? brl(s.received_month) : ""} hint={s ? `de ${brl(s.expected_month)} previstos` : undefined} />
        <KpiCard testId="fin-kpi-churn" loading={!s} label="Churn (6 meses)" value={s ? pct(s.churn_rate) : ""} hint={f ? `${pct(f.monthly_churn)} ao mês` : undefined} accent="#64748b" />
        <KpiCard testId="fin-kpi-default" loading={!s} label="Inadimplência" value={s ? pct(s.default_rate) : ""} hint={s ? `${brl(s.overdue_amount)} em aberto` : undefined} accent="#b91c1c" />
        <KpiCard testId="fin-kpi-projection" loading={!lastProj} label="MRR projetado (6m)" value={lastProj ? brl(lastProj.projected) : ""} hint={f ? `crescimento ${pct(f.growth_rate)}/mês` : undefined} accent="#16a34a" />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        <ChartCard testId="chart-mrr-history" title="Receita mensal por sistema" hint="faturado (barras) x recebido (linha)" className="xl:col-span-3">
          <div className="h-[300px]">
            {f ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={f.mrr_history} margin={{ left: 0, right: 8, top: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => brlCompact(v)} tick={axis} axisLine={false} tickLine={false} width={80} />
                  <Tooltip formatter={(value: number, name: string) => [brl(value), name]} contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {shown.map((m, i) => (
                    <Bar key={m.name} dataKey={m.name} stackId="s" fill={m.color} radius={i === shown.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={34} />
                  ))}
                  <Line type="monotone" dataKey="received" name="Recebido" stroke="#0f172a" strokeWidth={2} dot={{ r: 2.5 }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : <div className="h-full animate-pulse rounded-lg bg-muted/60" />}
          </div>
        </ChartCard>

        <ChartCard testId="chart-projection" title="Projeção de receita · 6 meses" hint="faixa = cenário pessimista ↔ otimista" className="xl:col-span-2">
          <div className="h-[300px]">
            {f ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={forecast} margin={{ left: 0, right: 8, top: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => brlCompact(v)} tick={axis} axisLine={false} tickLine={false} width={80} domain={["auto", "auto"]} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number | [number, number], name: string) =>
                      Array.isArray(value) ? [`${brl(value[0])} – ${brl(value[1])}`, name] : [brl(value), name]
                    }
                  />
                  <Area dataKey="band" name="Cenários" fill="#0f172a" fillOpacity={0.12} stroke="none" />
                  <Line dataKey="real" name="Realizado" stroke="#0f172a" strokeWidth={2.2} dot={{ r: 2.5 }} connectNulls={false} />
                  <Line dataKey="projected" name="Projetado" stroke="#0f172a" strokeWidth={2.2} strokeDasharray="6 4" dot={{ r: 2.5 }} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : <div className="h-full animate-pulse rounded-lg bg-muted/60" />}
          </div>
        </ChartCard>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard testId="churn-card" title="Churn por sistema" hint="cancelamentos nos últimos 6 meses">
          <div className="space-y-4">
            {(f?.churn ?? []).map((c) => {
              const meta = SYSTEM_BY_NAME[c.system];
              return (
                <div key={c.system} data-testid={`churn-row-${c.system.toLowerCase()}`}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <SystemPill system={c.system} />
                    <span className="text-muted-foreground">
                      <b className="tnum text-foreground">{pct(c.churn_rate)}</b> · {c.canceled} cancel. · <span className="tnum">−{brl(c.lost_mrr)}</span> MRR
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.min(100, c.churn_rate * 4)}%`, backgroundColor: meta.color }} />
                  </div>
                </div>
              );
            })}
            {!f && <div className="h-28 animate-pulse rounded-lg bg-muted/60" />}
          </div>
        </ChartCard>

        <ChartCard testId="delinquency-card" title="Inadimplência por faixa de atraso" hint={f ? `${brl(totalLate)} em aberto` : undefined}>
          <div className="h-[170px]">
            {f ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={f.delinquency} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="bucket" tick={axis} axisLine={false} tickLine={false} width={80} />
                  <Tooltip formatter={(value: number) => [brl(value), "Valor"]} contentStyle={tooltipStyle} />
                  <Bar dataKey="amount" fill="#b91c1c" radius={[0, 4, 4, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            ) : <div className="h-full animate-pulse rounded-lg bg-muted/60" />}
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2 text-center text-xs">
            {f?.delinquency.map((b) => (
              <div key={b.bucket} data-testid={`delinquency-${b.bucket}`} className="rounded-md bg-red-50 px-2 py-1.5 text-red-900">
                <p className="font-semibold">{b.count}</p>
                <p className="text-red-800/80">{b.bucket}</p>
              </div>
            ))}
          </div>
        </ChartCard>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-3xl border border-slate-200/80 bg-white lg:col-span-2">
          <div className="flex items-center gap-2 p-5 pb-3">
            <TrendingUp className="size-4 text-primary" />
            <h2 className="font-semibold">Tabela de projeção</h2>
          </div>
          <div className="overflow-x-auto">
            <table data-testid="projection-table" className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr className="h-10 text-left">
                  <th className="px-5 font-medium">Mês</th>
                  <th className="px-3 text-right font-medium">Pessimista</th>
                  <th className="px-3 text-right font-medium">Projetado</th>
                  <th className="px-3 text-right font-medium">Otimista</th>
                  <th className="px-5 text-right font-medium">Caixa esperado</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {f?.projection.map((p) => (
                  <tr key={p.month} className="tnum h-11">
                    <td className="px-5 font-medium capitalize">{p.label}</td>
                    <td className="px-3 text-right text-muted-foreground">{brl(p.pessimistic)}</td>
                    <td className="px-3 text-right font-semibold">{brl(p.projected)}</td>
                    <td className="px-3 text-right text-muted-foreground">{brl(p.optimistic)}</td>
                    <td className="px-5 text-right">{brl(p.expected_cash)}</td>
                  </tr>
                ))}
                {!f && <tr><td colSpan={5} className="py-10 text-center text-muted-foreground">Carregando projeção…</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="px-5 py-3 text-xs text-muted-foreground">
            Premissas: crescimento médio de novos contratos dos últimos 6 meses, churn mensal observado e taxa de inadimplência atual aplicada ao caixa esperado.
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-5">
          <h2 className="font-semibold">Relatórios para download</h2>
          <p className="mt-1 text-xs text-muted-foreground">{scope ? `Filtrado por ${scope}` : "Todos os sistemas"} · CSV com separador “;”</p>
          <div className="mt-4 space-y-3">
            {REPORTS.map((r) => (
              <div key={r.d} data-testid={`report-${r.d}`} className="rounded-lg border p-3">
                <p className="text-sm font-medium">{r.title}</p>
                <p className="text-xs text-muted-foreground">{r.desc}</p>
                <div className="mt-2 flex gap-2">
                  <Button size="xs" variant="outline" data-testid={`report-${r.d}-xlsx`} onClick={() => download(exportUrl(r.d, "xlsx", scope))}>
                    <FileSpreadsheet className="size-3.5" /> Excel
                  </Button>
                  <Button size="xs" variant="outline" data-testid={`report-${r.d}-csv`} onClick={() => download(exportUrl(r.d, "csv", scope))}>
                    <FileText className="size-3.5" /> CSV
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
