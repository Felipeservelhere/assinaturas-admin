import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { AlertCircle, ArrowDown, ArrowRight, ArrowUp, BarChart3, CalendarDays, Check, CreditCard, Receipt, Rocket, Users, Wallet } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { brl, brlCompact, dateBR, pct, SYSTEM_BY_NAME, scopeQuery, useSystemScope } from "@/lib/systems";
import { StatusBadge, SystemLogo, SystemPill } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import type { Dashboard, PaymentOrigin, Period, RevenueReport, SystemName } from "@/lib/types";

const PERIOD_LABEL: Record<Period, string> = { "7d": "Últimos 7 dias", "30d": "Últimos 30 dias", "90d": "Últimos 90 dias", "1a": "Últimos 12 meses" };
const PERIOD_TAB: Record<Period, string> = { "7d": "7D", "30d": "30D", "90d": "90D", "1a": "1A" };
const SELO_ORIGEM: Record<PaymentOrigin, { l: string; cls: string }> = {
  pix_auto: { l: "Pix automático", cls: "bg-emerald-50 text-emerald-700" },
  boleto_auto: { l: "Automático · Boleto", cls: "bg-violet-50 text-violet-700" },
  manual: { l: "Manual", cls: "bg-amber-50 text-amber-700" },
  mercado_pago: { l: "Mercado Pago", cls: "bg-sky-50 text-sky-700" },
};
// "Como entrou": automáticos com cor fixa; as formas lançadas à mão ("À mão · Dinheiro"…) em tons quentes.
const FIXAS: Record<string, string> = { "Pix automático": "#10b981", "Boleto automático": "#8b5cf6" };
const QUENTES = ["#f59e0b", "#ef4444", "#ec4899", "#f97316", "#a16207", "#0ea5e9", "#64748b", "#14b8a6"];
const corForma = (nome: string, i: number) => FIXAS[nome] ?? QUENTES[i % QUENTES.length];

function Spark({ data, color, id }: { data: number[]; color: string; id: string }) {
  const points = data.map((v, i) => ({ i, v }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Area type="monotone" dataKey="v" stroke={color} strokeWidth={2} fill={`url(#spark-${id})`} isAnimationActive />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function StatCard({
  testId, icon: Icon, color, label, value, delta, goodWhenUp = true, series, loading,
}: {
  testId: string; icon: LucideIcon; color: string; label: string; value: string; delta: number; goodWhenUp?: boolean; series: number[]; loading: boolean;
}) {
  const up = delta >= 0;
  const good = up === goodWhenUp;
  return (
    <div data-testid={testId} className="group relative overflow-hidden rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_36px_-14px_rgba(15,23,42,0.18)]">
      <span className="grid size-10 place-items-center rounded-xl text-white shadow-sm" style={{ backgroundColor: color }}>
        <Icon className="size-5" strokeWidth={2.2} />
      </span>
      <p className="mt-4 text-sm text-slate-500">{label}</p>
      <div className="flex items-end justify-between gap-2">
        <div>
          {loading ? (
            <div className="mt-1 h-8 w-28 animate-pulse rounded-lg bg-slate-100" />
          ) : (
            <p data-testid={`${testId}-value`} className="tnum mt-0.5 text-[28px] leading-tight font-bold tracking-tight text-slate-900">{value}</p>
          )}
          <p data-testid={`${testId}-delta`} className={cn("mt-1 flex items-center gap-1 text-xs font-semibold", good ? "text-emerald-600" : "text-red-600")}>
            {up ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}
            {up ? "+" : ""}{pct(delta)}
          </p>
        </div>
        <div className="h-12 w-[55%]">{series.length > 1 && <Spark data={series} color={color} id={testId} />}</div>
      </div>
    </div>
  );
}

const change = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);

export default function Overview() {
  const [scope] = useSystemScope();
  const [period, setPeriod] = useState<Period>("30d");
  const navigate = useNavigate();
  const { search } = useLocation();
  const dash = useQuery({ queryKey: ["dashboard", scope], queryFn: () => apiGet<Dashboard>(`/dashboard${scopeQuery(scope)}`) });
  const rev = useQuery({
    queryKey: ["revenue", period, scope],
    queryFn: () => apiGet<RevenueReport>(`/revenue?period=${period}${scope ? `&system=${scope}` : ""}`),
  });
  const d = dash.isError ? undefined : dash.data;
  const r = rev.isError ? undefined : rev.data;
  const s = d?.summary;
  const tr = d?.trend ?? [];
  const last = tr[tr.length - 1];
  const prev = tr[tr.length - 2];
  const closed = tr.slice(0, -1); // overdue only makes sense for months already due
  const ov1 = closed[closed.length - 1]?.overdue ?? 0;
  const ov0 = closed[closed.length - 2]?.overdue ?? 0;
  const lastPoint = r?.points[r.points.length - 1];
  // gráfico de pizza: por sistema (padrão) ou por forma de pagamento
  const [divisao, setDivisao] = useState<"sis" | "forma">("sis");
  const fatias = (divisao === "sis" ? r?.systems : r?.methods) ?? [];
  const totalFatias = fatias.reduce((a, m) => a + m.amount, 0);
  const corFatia = (nome: string, i: number) => (divisao === "sis" ? (SYSTEM_BY_NAME[nome as SystemName]?.color ?? "#94a3b8") : corForma(nome, i));

  return (
    <div className="rise-in space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 data-testid="page-title" className="text-[34px] leading-tight font-bold tracking-tight text-slate-900">
            Olá! <span className="inline-block origin-bottom-right animate-[wave_1.6s_ease-in-out_1]">👋</span>
          </h1>
          <p className="mt-1 text-[15px] text-slate-600">
            Aqui está um resumo {scope ? <>do <b style={{ color: SYSTEM_BY_NAME[scope].color }}>{scope}</b></> : "do seu hub de assinaturas"}.
          </p>
        </div>
        <Select value={period} onValueChange={(v: string) => setPeriod(v as Period)}>
          <SelectTrigger data-testid="period-select" className="h-11 w-full rounded-xl border-slate-200 bg-white px-4 shadow-sm sm:w-56">
            <CalendarDays className="size-4 text-slate-500" />
            <SelectValue>{(v) => PERIOD_LABEL[v as Period]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <SelectItem key={p} value={p}>{PERIOD_LABEL[p]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard testId="kpi-mrr" loading={!s} icon={CreditCard} color="#2563eb" label="Receita recorrente (MRR)" value={s ? brl(s.mrr) : ""}
          delta={last && prev ? change(last.revenue, prev.revenue) : 0} series={tr.map((t) => t.revenue)} />
        <StatCard testId="kpi-active" loading={!s} icon={Users} color="#8b5cf6" label="Assinaturas ativas" value={s ? s.active_count.toLocaleString("pt-BR") : ""}
          delta={last && prev ? change(last.active, prev.active) : 0} series={tr.map((t) => t.active)} />
        <StatCard testId="kpi-paid-rate" loading={!d} icon={Check} color="#10b981" label="Pagamentos em dia" value={d ? pct(d.paid_rate) : ""}
          delta={closed.length > 1 ? closed[closed.length - 1].paid_rate - closed[closed.length - 2].paid_rate : 0} series={closed.map((t) => t.paid_rate)} />
        <StatCard testId="kpi-overdue" loading={!s} icon={AlertCircle} color="#f97316" label="Assinaturas inadimplentes" value={s ? String(s.overdue_count) : ""}
          delta={change(ov1, ov0)} goodWhenUp={false} series={closed.map((t) => t.overdue)} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div data-testid="revenue-card" className="rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BarChart3 className="size-5 text-slate-700" />
              <h2 className="text-lg font-bold text-slate-900">Receitas</h2>
              {r && <span data-testid="revenue-total" className="tnum ml-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">{brl(r.total)} recebidos</span>}
            </div>
            <div className="flex gap-1">
              {(Object.keys(PERIOD_TAB) as Period[]).map((p) => (
                <button
                  key={p}
                  data-testid={`revenue-tab-${p}`}
                  onClick={() => setPeriod(p)}
                  className={cn(
                    "rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-[background-color,color] duration-150",
                    period === p ? "bg-blue-50 text-blue-600" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800",
                  )}
                >
                  {PERIOD_TAB[p]}
                </button>
              ))}
            </div>
          </div>
          <div className="relative mt-5 h-[260px]">
            {lastPoint && (
              <span className="tnum absolute top-0 right-2 z-10 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 shadow-sm">
                {brl(lastPoint.value)}
              </span>
            )}
            {r ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={r.points} margin={{ top: 30, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="rev-g" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#2563eb" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#eef2f7" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} minTickGap={36} />
                  <YAxis tickFormatter={(v: number) => brlCompact(v)} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} width={80} />
                  <Tooltip formatter={(value: number) => [brl(value), "Acumulado"]} contentStyle={{ borderRadius: 10, borderColor: "#e2e8f0", fontSize: 12 }} />
                  <Area type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2.5} fill="url(#rev-g)" activeDot={{ r: 5, fill: "#2563eb", stroke: "#fff", strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <div className="h-full animate-pulse rounded-xl bg-slate-100" />}
          </div>
        </div>

        <div data-testid="methods-card" className="rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Wallet className="size-5 text-slate-700" />
              <h2 className="text-lg font-bold text-slate-900">Recebido</h2>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5" role="tablist" aria-label="Dividir por">
              {([["sis", "Por sistema"], ["forma", "Por forma"]] as const).map(([v, l]) => (
                <button key={v} role="tab" aria-selected={divisao === v} data-testid={`pizza-${v}`} onClick={() => setDivisao(v)}
                  className={cn("rounded-[10px] px-3 py-1 text-[12.5px] font-semibold transition-colors", divisao === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
            <div className="relative size-[180px] shrink-0">
              {r && totalFatias > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={fatias} dataKey="amount" nameKey="method" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none" startAngle={90} endAngle={-270}>
                      {fatias.map((m, i) => <Cell key={m.method} fill={corFatia(m.method, i)} />)}
                    </Pie>
                    <Tooltip formatter={(value: number, name: string) => [brl(value), name]} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : <div className="size-full rounded-full border-[28px] border-slate-100" />}
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <span>
                  <span className="block text-[11px] text-slate-500">Total</span>
                  <span className="tnum block text-sm font-bold text-slate-900">{r ? brlCompact(totalFatias) : "—"}</span>
                </span>
              </div>
            </div>
            <ul className="w-full space-y-3.5">
              {fatias.map((m, i) => (
                <li key={m.method} data-testid={`method-${m.method}`} className="flex items-center justify-between gap-3 text-[15px]">
                  <span className="flex min-w-0 items-center gap-2.5 text-slate-700">
                    {divisao === "sis" && m.method in SYSTEM_BY_NAME
                      ? <SystemLogo system={m.method as SystemName} size={20} />
                      : <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: corFatia(m.method, i) }} />}
                    <span className="truncate">{m.method}</span>
                  </span>
                  <span className="tnum shrink-0 text-right"><b className="text-slate-900">{pct(m.share)}</b><small className="ml-1.5 text-slate-500">{brlCompact(m.amount)}</small></span>
                </li>
              ))}
              {r && fatias.length === 0 && <li className="text-sm text-slate-500">Nada recebido no período.</li>}
            </ul>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div data-testid="recent-payments" className="rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
          <div className="flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
              <Receipt className="size-5 shrink-0 text-slate-700" />
              <h2 className="truncate text-lg font-bold text-slate-900">Pagamentos recentes</h2>
            </div>
            <button data-testid="see-all-payments" onClick={() => navigate({ pathname: "/pagamentos", search })} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-600 transition-colors duration-150 hover:bg-blue-100">
              <span className="hidden sm:inline">Ver todos</span> <ArrowRight className="size-4" />
            </button>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full table-fixed text-sm">
              <colgroup><col /><col className="hidden w-[118px] sm:table-column" /><col className="hidden w-[140px] sm:table-column" /><col className="hidden w-[96px] sm:table-column" /><col className="w-[92px] sm:w-[100px]" /></colgroup>
              <thead>
                <tr className="border-b border-slate-100 text-left text-slate-500">
                  <th className="py-2.5 pr-3 font-medium">Cliente</th>
                  <th className="hidden px-3 font-medium sm:table-cell">Sistema</th>
                  <th className="hidden px-3 font-medium sm:table-cell">Como entrou</th>
                  <th className="hidden px-3 font-medium sm:table-cell">Pago em</th>
                  <th className="pl-3 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!d && <tr><td colSpan={5} className="py-10 text-center text-slate-500">Carregando…</td></tr>}
                {d && d.recent_payments.length === 0 && <tr><td colSpan={5} className="py-10 text-center text-slate-500">Nenhum pagamento recente.</td></tr>}
                {d?.recent_payments.map((p) => (
                  <tr key={p.id} data-testid={`recent-payment-${p.id}`} className="h-14 transition-colors hover:bg-slate-50/70">
                    <td className="pr-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <ClientAvatar logo={p.logo} name={p.client_name} size={36} />
                        <span className="min-w-0"><span className="block truncate font-medium text-slate-900" title={p.client_name}>{p.client_name}</span><span className="tnum block text-[11px] text-slate-500 sm:hidden">{dateBR(p.paid_at)} · {p.system} · {SELO_ORIGEM[p.origin].l}</span></span>
                      </span>
                    </td>
                    <td className="hidden px-3 sm:table-cell"><SystemPill system={p.system} /></td>
                    <td className="hidden px-3 sm:table-cell">
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", SELO_ORIGEM[p.origin].cls)}>
                        {SELO_ORIGEM[p.origin].l}{p.origin === "manual" ? ` · ${p.method}` : ""}
                      </span>
                    </td>
                    <td className="tnum hidden px-3 whitespace-nowrap text-slate-700 sm:table-cell">{dateBR(p.paid_at)}</td>
                    <td className="tnum pl-3 text-right font-semibold whitespace-nowrap text-slate-900">{brl(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div data-testid="promo-card" className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-7 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
          <div className="pointer-events-none absolute -top-10 -right-10 size-48 rounded-full bg-blue-200/40 blur-2xl" />
          <span className="relative ml-auto grid size-16 rotate-12 place-items-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-[0_14px_30px_-10px_rgba(37,99,235,0.7)] transition-transform duration-500 hover:-translate-y-1 hover:rotate-0">
            <Rocket className="size-8" />
          </span>
          <h3 className="relative mt-4 text-xl font-bold text-slate-900">Tudo sob controle</h3>
          <p className="relative mt-2 text-[15px] leading-relaxed text-slate-600">
            {s
              ? <>Você tem <b className="text-slate-900">{s.active_count} assinaturas ativas</b> gerando <b className="text-slate-900">{brl(s.mrr)}</b> por mês. Veja churn, inadimplência e a projeção dos próximos 6 meses.</>
              : "Acompanhe receita, churn, inadimplência e projeções dos seus sistemas."}
          </p>
          <Link
            to={{ pathname: "/financeiro", search }}
            data-testid="promo-finance-link"
            className="relative mt-6 flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_-10px_rgba(37,99,235,0.9)] transition-[background-color,transform] duration-150 hover:bg-blue-700 active:scale-[0.99]"
          >
            Ver relatórios financeiros <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>
    </div>
  );
}
