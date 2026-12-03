import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, MessageCircle, UserX } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet } from "@/lib/api";
import { brl, dateBR, SYSTEM_BY_NAME } from "@/lib/systems";
import { ClientAvatar } from "@/components/ClientAvatar";
import { Numero } from "@/components/Numero";
import type { NaoRenovou, Renovacao as RenovacaoDados, SystemName } from "@/lib/types";

const card = "rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
type Corte = "todos" | "vencidos" | "prazo";

const zap = (tel: string) => {
  const d = tel.replace(/\D/g, "");
  return d.length >= 10 ? `https://wa.me/${d.startsWith("55") ? d : `55${d}`}` : null;
};

function Linha({ c, i, onAbrir }: { c: NaoRenovou; i: number; onAbrir: (nome: string) => void }) {
  const cor = SYSTEM_BY_NAME[c.sistema as SystemName].color;
  const wa = zap(c.telefone);
  const sub = [c.sistema, c.cidade || null, c.plano !== "—" ? c.plano : null, c.representante_id ? c.representante_nome : null].filter(Boolean).join(" · ");
  return (
    <div style={{ "--i": Math.min(i, 12) } as React.CSSProperties} data-testid={`renov-linha-${c.empresa_id}`}
      className="stagger grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_140px_170px_132px]">
      <button type="button" onClick={() => onAbrir(c.nome)} className="flex min-w-0 items-center gap-3 text-left">
        <ClientAvatar logo={c.logo} name={c.nome} size={36} />
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold text-slate-900">{c.nome}</span>
          <span className="block truncate text-[12px] text-slate-500"><i className="mr-1 inline-block size-1.5 rounded-full align-middle" style={{ backgroundColor: cor }} />{sub}</span>
        </span>
      </button>
      <span className="tnum hidden text-[13px] text-slate-600 sm:block">
        <span className="block text-[11px] text-slate-400">pagou em {dateBR(c.pago_em)}</span>
        {brl(c.valor_pago)}
      </span>
      <span className="tnum hidden text-[13px] sm:block">
        <span className="block text-[11px] text-slate-400">licença até</span>
        {c.dias_atraso > 0
          ? <b className="text-red-600">{dateBR(c.validade)} · {c.dias_atraso} dia{c.dias_atraso === 1 ? "" : "s"}</b>
          : <b className="text-slate-700">{c.validade ? dateBR(c.validade) : "sem data"}</b>}
      </span>
      <span className="flex items-center justify-end gap-2">
        <span className="tnum text-right text-[14px] font-bold text-slate-900">{brl(c.mensalidade || c.valor_pago)}</span>
        {wa && (
          <a href={wa} target="_blank" rel="noreferrer" title={`Chamar ${c.nome} no WhatsApp`} data-testid={`renov-zap-${c.empresa_id}`}
            className="grid size-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600 transition-colors hover:bg-emerald-100"><MessageCircle className="size-4" /></a>
        )}
      </span>
    </div>
  );
}

/** Quem pagou no mês anterior e ainda não pagou neste: a lista de quem cobrar. */
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const deslocado = (n: number) => {
  const t = new Date();
  const d = new Date(t.getFullYear(), t.getMonth() + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const rotuloMes = (m: string) => { const [y, mm] = m.split("-").map(Number); return `${MESES[mm - 1]}/${y}`; };
/** Mês sugerido quando o filtro não é um mês só: o passado, a não ser que já passe do dia 25 (aí o atual). */
const mesPadrao = () => deslocado(new Date().getDate() > 25 ? 0 : -1);

export default function Renovacao({ mesFiltro, scope, rep, onAbrir }: { mesFiltro: string | null; scope: SystemName | null; rep: string; onAbrir: (nome: string) => void }) {
  const [corte, setCorte] = useState<Corte>("todos");
  // "filtro" = acompanha o período escolhido lá em cima (só vale quando é um mês); "mes" = escolho aqui
  const [modo, setModo] = useState<"filtro" | "mes">(mesFiltro ? "filtro" : "mes");
  const [escolhido, setEscolhido] = useState(mesPadrao);
  const usaFiltro = modo === "filtro" && !!mesFiltro;
  const mes = usaFiltro ? (mesFiltro as string) : escolhido;
  const opcoes = Array.from({ length: 13 }, (_, i) => deslocado(-i));
  const qs = new URLSearchParams({ mes });
  if (scope) qs.set("system", scope);
  if (rep !== "todos") qs.set("rep", rep);
  const { data, isError } = useQuery({ queryKey: ["renovacao", qs.toString()], queryFn: () => apiGet<RenovacaoDados>(`/renovacao?${qs}`) });
  const d = isError ? undefined : data;
  const vencidos = useMemo(() => (d?.pendentes ?? []).filter((c) => c.dias_atraso > 0).length, [d]);
  const lista = useMemo(() => (d?.pendentes ?? []).filter((c) => corte === "todos" || (corte === "vencidos" ? c.dias_atraso > 0 : c.dias_atraso === 0)), [d, corte]);

  if (!d) return <div className="grid grid-cols-1 gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="shimmer h-28 rounded-2xl" />)}</div>;
  const pct = d.pagaram_anterior ? (d.renovaram / d.pagaram_anterior) * 100 : 0;

  return (
    <div className="space-y-3" data-testid="fin-renovacao">
      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className={cn(card, "stagger lift p-5")} style={{ "--i": 0 } as React.CSSProperties}>
          <p className="text-[11px] font-bold tracking-[0.08em] text-slate-500 uppercase">Pagaram em {d.rotulo_anterior}</p>
          <p className="tnum mt-1 text-[28px] leading-tight font-extrabold text-slate-800"><Numero valor={d.pagaram_anterior} formato={(n) => String(Math.round(n))} /></p>
          <p className="mt-1 text-xs text-slate-500">clientes ativos que pagaram no mês</p>
        </div>
        <div className={cn(card, "stagger lift border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-white p-5")} style={{ "--i": 1 } as React.CSSProperties}>
          <p className="text-[11px] font-bold tracking-[0.08em] text-slate-500 uppercase">Já pagaram em {d.rotulo_mes}</p>
          <p className="tnum mt-1 text-[28px] leading-tight font-extrabold text-emerald-600"><Numero valor={d.renovaram} formato={(n) => String(Math.round(n))} /></p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-100"><div className="barra-cresce h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs text-slate-500">{Math.round(pct)}% já renovaram</p>
        </div>
        <div className={cn(card, "stagger lift border-orange-200/80 bg-gradient-to-br from-orange-50/80 to-white p-5")} style={{ "--i": 2 } as React.CSSProperties}>
          <p className="text-[11px] font-bold tracking-[0.08em] text-slate-500 uppercase">Ainda não pagaram</p>
          <p className="tnum mt-1 text-[28px] leading-tight font-extrabold text-orange-600"><Numero valor={d.pendentes.length} formato={(n) => String(Math.round(n))} /></p>
          <p className="mt-1 text-xs text-slate-500"><b className="tnum text-slate-700"><Numero valor={d.valor_em_aberto} formato={brl} /></b> por mês · {vencidos} com a licença vencida</p>
        </div>
      </section>

      <div className={cn(card, "flex flex-wrap items-center gap-3 p-3")} data-testid="renov-mes">
        <span className="text-[13px] font-semibold text-slate-700">Mês conferido</span>
        <div role="tablist" aria-label="Origem do mês" className="inline-flex rounded-xl bg-slate-100 p-1">
          <button type="button" role="tab" aria-selected={usaFiltro} disabled={!mesFiltro} data-testid="renov-modo-filtro" onClick={() => setModo("filtro")}
            title={mesFiltro ? "Usa o mês do filtro de período" : "O filtro de período não é um mês só — escolha o mês ao lado"}
            className={cn("rounded-[10px] px-3 py-1.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-40", usaFiltro ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800")}>
            Do filtro{mesFiltro ? ` (${rotuloMes(mesFiltro)})` : ""}
          </button>
          <button type="button" role="tab" aria-selected={!usaFiltro} data-testid="renov-modo-mes" onClick={() => setModo("mes")}
            className={cn("rounded-[10px] px-3 py-1.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150", !usaFiltro ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800")}>
            Escolher o mês
          </button>
        </div>
        {!usaFiltro && (
          <Select value={escolhido} onValueChange={(v: string) => setEscolhido(v)}>
            <SelectTrigger data-testid="renov-mes-select" className="h-9 w-44"><SelectValue>{(v) => rotuloMes(v as string)}</SelectValue></SelectTrigger>
            <SelectContent>{opcoes.map((m) => <SelectItem key={m} value={m}>{rotuloMes(m)}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <span className="text-[12px] text-slate-500">Quem pagou no mês anterior a este e ainda não pagou nele.</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Filtro" className="inline-flex rounded-xl bg-slate-100 p-1">
          {([["todos", `Todos (${d.pendentes.length})`], ["vencidos", `Licença vencida (${vencidos})`], ["prazo", `Ainda no prazo (${d.pendentes.length - vencidos})`]] as [Corte, string][]).map(([v, l]) => (
            <button key={v} type="button" role="tab" aria-selected={corte === v} data-testid={`renov-corte-${v}`} onClick={() => setCorte(v)}
              className={cn("rounded-[10px] px-3 py-1.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150", corte === v ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800")}>{l}</button>
          ))}
        </div>
        <span className="text-[12px] text-slate-500">Qualquer forma de pagamento conta (Pix, boleto, à mão…). Fora: contas internas, em teste e inativas.</span>
      </div>

      {d.pendentes.length === 0 ? (
        <div className={cn(card, "pop-in grid place-items-center gap-1 py-14 text-center")}>
          <CheckCircle2 className="size-10 text-emerald-500" />
          <p className="font-semibold text-slate-700">Todo mundo que pagou em {d.rotulo_anterior} já pagou em {d.rotulo_mes}</p>
        </div>
      ) : lista.length === 0 ? (
        <div className={cn(card, "grid place-items-center gap-1 py-12 text-center")}><UserX className="size-8 text-slate-300" /><p className="text-sm text-slate-500">Ninguém nesse filtro.</p></div>
      ) : (
        <section key={corte} className={cn(card, "divide-y divide-slate-100 overflow-hidden")}>
          {lista.map((c, i) => <Linha key={c.empresa_id} c={c} i={i} onAbrir={onAbrir} />)}
        </section>
      )}
    </div>
  );
}
