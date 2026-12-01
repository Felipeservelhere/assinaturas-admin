import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, ChevronRight, CircleDollarSign, Coins, HandCoins, Landmark, ListOrdered, PiggyBank, Receipt, Store, UserX } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { brl, dateBR, pct, PLANS, SYSTEM_BY_NAME, SYSTEMS, useSystemScope } from "@/lib/systems";
import { useReps } from "@/lib/lookups";
import { PageHeader, SystemLogo, SystemPill } from "@/components/cs";
import { ClientAvatar, PersonAvatar } from "@/components/ClientAvatar";
import FinanceIndicators from "@/components/FinanceIndicators";
import type { Fechamento, LinhaRepresentante, PaymentOrigin, PeriodPreset } from "@/lib/types";

const PRESETS: { v: PeriodPreset; l: string }[] = [
  { v: "este_mes", l: "Este mês" }, { v: "mes_passado", l: "Mês passado" }, { v: "3_meses", l: "3 meses" },
  { v: "este_ano", l: "Este ano" }, { v: "custom", l: "Datas" },
];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ORIGIN: Record<PaymentOrigin, { l: string; cls: string }> = {
  mercado_pago: { l: "Mercado Pago", cls: "bg-sky-50 text-sky-700" },
  boleto_auto: { l: "Automático · Boleto", cls: "bg-violet-50 text-violet-700" },
  manual: { l: "Manual", cls: "bg-amber-50 text-amber-700" },
};
type Tab = "rep" | "sistema" | "lista" | "indicadores";
const TABS: { v: Tab; l: string; icon: typeof Coins }[] = [
  { v: "rep", l: "Por representante", icon: HandCoins }, { v: "sistema", l: "Por sistema", icon: Landmark },
  { v: "lista", l: "Lista", icon: ListOrdered }, { v: "indicadores", l: "Indicadores", icon: CircleDollarSign },
];
const card = "rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]";

const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const monthLabel = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(0, 4)}`;

function Money({ label, value, hint, icon: Icon, color, testId, strong }: { label: string; value?: number; hint?: string; icon: typeof Coins; color: string; testId: string; strong?: boolean }) {
  return (
    <div data-testid={testId} className={cn(card, "p-5", strong && "ring-2 ring-offset-0")} style={strong ? { ["--tw-ring-color" as string]: `${color}55` } : undefined}>
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{label}</p>
        <span className="grid size-8 place-items-center rounded-lg" style={{ backgroundColor: `${color}14`, color }}><Icon className="size-4" /></span>
      </div>
      {value === undefined ? <div className="mt-2 h-8 w-28 animate-pulse rounded-lg bg-slate-100" /> : (
        <p data-testid={`${testId}-value`} className="tnum mt-1 text-[26px] font-bold tracking-tight text-slate-900">{label.startsWith("Pagamentos") ? value : brl(value)}</p>
      )}
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function RepCard({ r, active, onPick }: { r: LinhaRepresentante; active: boolean; onPick: () => void }) {
  const loja = r.representante_id === null;
  return (
    <button data-testid={`fin-rep-${r.representante_id ?? "loja"}`} onClick={onPick}
      className={cn(card, "p-5 text-left transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5", active && "ring-2 ring-blue-500")}>
      <div className="flex items-center gap-3">
        {loja ? <span className="grid size-11 place-items-center rounded-full bg-slate-900 text-white"><Store className="size-5" /></span> : <PersonAvatar name={r.nome} size={44} />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">{r.nome}</p>
          <p className="truncate text-xs text-slate-500">{r.regiao}</p>
        </div>
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", loja ? "bg-slate-100 text-slate-500" : "bg-blue-50 text-blue-700")}>{loja ? "sem comissão" : `${pct(r.percentual * 100)}`}</span>
      </div>
      <dl className="tnum mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div><dt className="text-[11px] text-slate-500">Bruto</dt><dd className="font-semibold text-slate-900">{brl(r.bruto)}</dd></div>
        <div><dt className="text-[11px] text-slate-500">Líquido</dt><dd className="font-semibold text-slate-900">{brl(r.liquido)}</dd></div>
        <div><dt className="text-[11px] text-slate-500">Comissão</dt><dd className="font-bold text-blue-700">{brl(r.comissao)}</dd></div>
        <div><dt className="text-[11px] text-slate-500">Fica p/ Calory</dt><dd className="font-bold text-emerald-700">{brl(r.fica)}</dd></div>
      </dl>
      <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500"><b className="text-slate-800">{r.clientes_pagantes}</b> clientes pagaram · {r.pagamentos} pagamentos</p>
    </button>
  );
}

export default function Finance() {
  const [scope] = useSystemScope();
  const reps = useReps();
  const [preset, setPreset] = useState<PeriodPreset>("este_mes");
  const [month, setMonth] = useState<string | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [rep, setRep] = useState("todos");
  const [plan, setPlan] = useState("todos");
  const [origem, setOrigem] = useState<"todos" | "manual">("todos");
  const [tab, setTab] = useState<Tab>("rep");

  const qs = new URLSearchParams({ preset, origem });
  if (preset === "mes" && month) qs.set("month", month);
  if (preset === "custom" && start && end) { qs.set("start", start); qs.set("end", end); }
  if (scope) qs.set("system", scope);
  if (rep !== "todos") qs.set("rep", rep);
  if (plan !== "todos") qs.set("plan", plan);
  const { data, isError, isLoading, refetch } = useQuery({ queryKey: ["fechamento", qs.toString()], queryFn: () => apiGet<Fechamento>(`/fechamento?${qs}`) });
  const d = isError ? undefined : data;
  const t = d?.totais;
  const baseMonth = month ?? d?.periodo.inicio.slice(0, 7) ?? null;
  const step = (n: number) => { if (!baseMonth) return; setMonth(shiftMonth(baseMonth, n)); setPreset("mes"); };
  const plans = Array.from(new Set((scope ? [scope] : SYSTEMS.map((s) => s.name)).flatMap((s) => PLANS[s].map((p) => p.name))));
  const repLabel = rep === "todos" ? "Todos os representantes" : rep === "loja" ? "Loja (Calory)" : (reps.byId[rep]?.name ?? "—");

  return (
    <div className="rise-in space-y-5">
      <PageHeader title="Financeiro" subtitle={d ? `Fechamento de ${d.periodo.rotulo} · ${dateBR(d.periodo.inicio)} a ${dateBR(d.periodo.fim)}` : "Fechamento financeiro do período"} />

      {/* period + filters — always visible */}
      <div data-testid="fin-filters" className="sticky top-16 z-20 -mx-1 space-y-3 rounded-2xl border border-slate-200/70 bg-white/90 p-3 shadow-sm backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
            {PRESETS.map((p) => (
              <button key={p.v} data-testid={`fin-preset-${p.v}`} onClick={() => { setPreset(p.v); setMonth(null); }}
                className={cn("rounded-lg px-3 py-1.5 text-sm font-medium transition-[background-color,color] duration-150", (preset === p.v || (p.v === "este_mes" && preset === "mes" && false)) ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
                {p.l}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            <button data-testid="fin-month-prev" onClick={() => step(-1)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><ChevronLeft className="size-4" /></button>
            <span data-testid="fin-month-label" className={cn("min-w-[130px] text-center text-sm font-semibold capitalize", preset === "mes" ? "text-blue-700" : "text-slate-700")}>
              {baseMonth ? monthLabel(baseMonth) : "—"}
            </span>
            <button data-testid="fin-month-next" onClick={() => step(1)} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><ChevronRight className="size-4" /></button>
          </div>
          {preset === "custom" && (
            <div className="flex items-center gap-2 text-sm">
              <input data-testid="fin-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2" />
              <span className="text-slate-400">até</span>
              <input data-testid="fin-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={rep} onValueChange={(v: string) => setRep(v)}>
            <SelectTrigger data-testid="fin-rep-filter" className="h-9 w-full rounded-lg sm:w-56"><SelectValue>{() => repLabel}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os representantes</SelectItem>
              {reps.list.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              <SelectItem value="loja">Loja (Calory)</SelectItem>
            </SelectContent>
          </Select>
          <Select value={plan} onValueChange={(v: string) => setPlan(v)}>
            <SelectTrigger data-testid="fin-plan-filter" className="h-9 w-full rounded-lg sm:w-44"><SelectValue>{(v) => (v === "todos" ? "Todos os planos" : (v as string))}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os planos</SelectItem>
              {plans.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            {(["todos", "manual"] as const).map((o) => (
              <button key={o} data-testid={`fin-origem-${o}`} onClick={() => setOrigem(o)}
                className={cn("rounded-md px-3 py-1 text-sm font-medium", origem === o ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>
                {o === "todos" ? "Tudo" : "Só lançados à mão"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isError && (
        <div data-testid="fin-error" className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4" /> Não foi possível carregar o fechamento. Os números abaixo não estão disponíveis.</span>
          <button onClick={() => refetch()} className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white">Tentar de novo</button>
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Money testId="fin-bruto" label="Bruto" value={t?.bruto} icon={Coins} color="#0f172a" />
        <Money testId="fin-liquido" label="Líquido" value={t?.liquido} icon={Receipt} color="#2563eb" hint={t && t.estimados ? `* ${t.estimados} com líquido estimado` : "valores informados"} />
        <Money testId="fin-comissao" label="Comissões a pagar" value={t?.comissao} icon={HandCoins} color="#8b5cf6" hint="% sobre o líquido" />
        <Money testId="fin-fica" label="Fica para a Calory" value={t?.fica} icon={PiggyBank} color="#10b981" hint="líquido − comissão" strong />
        <Money testId="fin-qtd" label="Pagamentos" value={t?.pagamentos} icon={ListOrdered} color="#f97316" hint={d?.periodo.rotulo} />
      </section>

      {rep !== "todos" && d && (
        <section data-testid="fin-inadimplentes" className={cn(card, "p-5")}>
          <div className="mb-3 flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-red-50 text-red-600"><UserX className="size-4" /></span>
            <div>
              <h2 className="font-semibold text-slate-900">Inadimplentes de {repLabel} · {d.inadimplentes.length}</h2>
              <p className="text-xs text-slate-500">Sem nenhum pagamento no período. Fora: inativos, teste grátis e contas internas. O mês corrente só cobra a partir do dia 25.</p>
            </div>
          </div>
          {d.inadimplentes.length === 0 ? <p className="rounded-xl bg-emerald-50 py-4 text-center text-sm text-emerald-700">Nenhum inadimplente no período.</p> : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
              {d.inadimplentes.map((i) => (
                <div key={i.empresa_id} data-testid={`fin-inad-${i.empresa_id}`} className="flex items-center gap-3 rounded-xl border border-red-100 bg-red-50/40 p-3">
                  <ClientAvatar name={i.empresa_nome} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{i.empresa_nome}</p>
                    <p className="text-[11px] text-slate-500">{i.sistema} · {i.plano} · validade {dateBR(i.validade)}</p>
                  </div>
                  <span className="tnum text-sm font-semibold text-red-700">{brl(i.mensalidade)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="flex gap-1 overflow-x-auto rounded-2xl bg-white p-1.5 shadow-sm">
        {TABS.map((x) => (
          <button key={x.v} data-testid={`fin-tab-${x.v}`} onClick={() => setTab(x.v)}
            className={cn("flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-[background-color,color] duration-150", tab === x.v ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100")}>
            <x.icon className="size-4" /> {x.l}
          </button>
        ))}
      </div>

      {isLoading && tab !== "indicadores" && <div className="grid grid-cols-1 gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-48 animate-pulse rounded-2xl bg-white" />)}</div>}

      {d && tab === "rep" && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {d.por_representante.map((r) => (
            <RepCard key={r.representante_id ?? "loja"} r={r} active={rep === (r.representante_id ?? "loja")}
              onPick={() => setRep(rep === (r.representante_id ?? "loja") ? "todos" : (r.representante_id ?? "loja"))} />
          ))}
        </section>
      )}

      {d && tab === "sistema" && (
        <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {d.por_sistema.map((s) => {
            const meta = SYSTEM_BY_NAME[s.sistema];
            const share = t && t.liquido ? (s.liquido / t.liquido) * 100 : 0;
            return (
              <div key={s.sistema} data-testid={`fin-sys-${s.sistema.toLowerCase()}`} className={cn(card, "p-5")}>
                <div className="flex items-center gap-3"><SystemLogo system={s.sistema} size={40} /><div><p className="font-semibold">{s.sistema}</p><p className="text-xs text-slate-500">{s.pagamentos} pagamentos</p></div></div>
                <dl className="tnum mt-4 grid grid-cols-2 gap-2 text-sm">
                  <div><dt className="text-[11px] text-slate-500">Bruto</dt><dd className="font-semibold">{brl(s.bruto)}</dd></div>
                  <div><dt className="text-[11px] text-slate-500">Líquido</dt><dd className="font-semibold">{brl(s.liquido)}</dd></div>
                  <div><dt className="text-[11px] text-slate-500">Comissão</dt><dd className="font-semibold text-blue-700">{brl(s.comissao)}</dd></div>
                  <div><dt className="text-[11px] text-slate-500">Fica</dt><dd className="font-bold text-emerald-700">{brl(s.fica)}</dd></div>
                </dl>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${share}%`, backgroundColor: meta.color }} /></div>
                <p className="mt-1 text-[11px] text-slate-500">{pct(share)} do líquido do período</p>
              </div>
            );
          })}
        </section>
      )}

      {d && tab === "lista" && (
        <section className={cn(card, "overflow-hidden")}>
          <div className="overflow-x-auto">
            <table data-testid="fin-list" className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr className="h-10 text-left">
                  <th className="px-4 font-medium">Empresa</th><th className="px-3 font-medium">Data</th><th className="px-3 font-medium">Como entrou</th>
                  <th className="px-3 text-right font-medium">Bruto</th><th className="px-3 text-right font-medium">Líquido</th>
                  <th className="px-3 text-right font-medium">Comissão</th><th className="px-3 text-right font-medium">Fica</th><th className="px-4 font-medium">Representante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.lista.length === 0 && <tr><td colSpan={8} className="py-12 text-center text-slate-500">Nenhum pagamento no período.</td></tr>}
                {d.lista.map((p) => (
                  <tr key={p.id} data-testid={`fin-row-${p.id}`} className="h-12 hover:bg-slate-50/70">
                    <td className="px-4"><span className="flex items-center gap-2.5"><ClientAvatar name={p.empresa_nome} size={30} /><span><span className="block font-medium whitespace-nowrap">{p.empresa_nome}</span><SystemPill system={p.sistema} className="mt-0.5" /></span></span></td>
                    <td className="tnum px-3 whitespace-nowrap text-slate-600">{dateBR(p.quando)}</td>
                    <td className="px-3"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", ORIGIN[p.origem].cls)}>{ORIGIN[p.origem].l}{p.origem === "manual" ? ` · ${p.metodo}` : p.origem === "mercado_pago" ? ` · ${p.metodo}` : ""}</span></td>
                    <td className="tnum px-3 text-right">{brl(p.bruto)}</td>
                    <td className="tnum px-3 text-right font-medium">{brl(p.liquido)}{p.liquido_estimado && <span className="text-amber-600" title="estimado">*</span>}</td>
                    <td className="tnum px-3 text-right text-blue-700">{brl(p.comissao)}</td>
                    <td className="tnum px-3 text-right font-semibold text-emerald-700">{brl(p.fica)}</td>
                    <td className="px-4 whitespace-nowrap text-slate-600">{p.representante_nome}</td>
                  </tr>
                ))}
              </tbody>
              {t && d.lista.length > 0 && (
                <tfoot className="tnum bg-slate-50 font-semibold">
                  <tr className="h-11"><td className="px-4" colSpan={3}>Total · {t.pagamentos} pagamentos</td><td className="px-3 text-right">{brl(t.bruto)}</td><td className="px-3 text-right">{brl(t.liquido)}</td><td className="px-3 text-right text-blue-700">{brl(t.comissao)}</td><td className="px-3 text-right text-emerald-700">{brl(t.fica)}</td><td /></tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="px-4 py-3 text-xs text-slate-500"><span className="text-amber-600">*</span> líquido estimado: bruto − {pct((d.taxa_estimada ?? 0.0099) * 100)} (Mercado Pago/boleto sem líquido informado). Lançamento à mão não tem taxa.</p>
        </section>
      )}

      {tab === "indicadores" && <FinanceIndicators />}
    </div>
  );
}
