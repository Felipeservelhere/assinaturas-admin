import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Check, ChevronDown, ChevronRight, FileText, Loader2, Printer, Receipt, TrendingUp, Users, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { apiGet } from "@/lib/api";
import { linkPainel } from "@/lib/csadmin";
import { presetInicialFinanceiro } from "@/lib/adapter";
import { brl, dateBR, SYSTEM_BY_NAME, useSystemScope } from "@/lib/systems";
import { useReps } from "@/lib/lookups";
import { SystemLogo } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import FinanceIndicators from "@/components/FinanceIndicators";
import Renovacao from "@/components/Renovacao";
import { Numero } from "@/components/Numero";
import { PdfModal, type PdfPedido } from "@/components/PdfModal";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Fechamento, LinhaPagamento, PeriodPreset, SystemName } from "@/lib/types";

/*
 * Financeiro no MESMO desenho da tela do painel Calory (CSAdmin/app/tela-financeiro.js):
 * cartão do foco + períodos, filtros, a chave do automático, quatro números grandes, a faixa
 * "de qual produto veio", três formas de ver (representante, sistema, lista) e a central de
 * relatórios em PDF. Diferenças pedidas: a chave é "só Pix automático × todos" (padrão: só Pix),
 * até o dia 10 abre no mês passado, e há um Imprimir fixo no topo.
 */

const PERIODOS: { v: PeriodPreset; l: string }[] = [
  { v: "este_mes", l: "Este mês" }, { v: "mes_passado", l: "Mês passado" }, { v: "3_meses", l: "3 meses" },
  { v: "este_ano", l: "Este ano" }, { v: "custom", l: "Datas…" },
];
type Visao = "rep" | "sis" | "lista" | "nao" | "ind";
/** Mês (AAAA-MM) deslocado n meses a partir de hoje. */
function mesDeslocado(n: number): string {
  const t = new Date();
  const d = new Date(t.getFullYear(), t.getMonth() + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const LOGO_CALORY = `${import.meta.env.BASE_URL}entrada/logo-calory.png`;
const card = "rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

const pctBR = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
/** Cor estável por nome — cada representante sempre com a mesma (igual ao painel). */
function corDoNome(nome: string) {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `oklch(62% .14 ${h})`;
}

interface Tot { qtd: number; bruto: number; liquido: number; comissao: number; fica: number }
const totais = (ls: LinhaPagamento[]): Tot => ls.reduce((t, l) => ({
  qtd: t.qtd + 1, bruto: t.bruto + l.bruto, liquido: t.liquido + l.liquido, comissao: t.comissao + l.comissao, fica: t.fica + l.fica,
}), { qtd: 0, bruto: 0, liquido: 0, comissao: 0, fica: 0 });

const ORDEM: SystemName[] = ["CSGourmet", "CSEmite", "CSEmp"];
const porSistema = (ls: LinhaPagamento[]) => ORDEM.map((s) => ({ sis: s, linhas: ls.filter((l) => l.sistema === s) })).filter((g) => g.linhas.length);

interface GrupoRep { id: string; nome: string; pct: number | null; linhas: LinhaPagamento[] }
function porRepresentante(ls: LinhaPagamento[]): GrupoRep[] {
  const m = new Map<string, GrupoRep>();
  for (const l of ls) {
    const k = l.representante_id ?? "loja";
    if (!m.has(k)) m.set(k, { id: k, nome: l.representante_nome, pct: l.comissao_pct ?? null, linhas: [] });
    m.get(k)!.linhas.push(l);
  }
  return [...m.values()].sort((a, z) => {
    if ((a.id === "loja") !== (z.id === "loja")) return a.id === "loja" ? 1 : -1;
    return totais(z.linhas).comissao - totais(a.linhas).comissao || a.nome.localeCompare(z.nome, "pt-BR");
  });
}

function Segmentado<T extends string>({ opcoes, atual, onChange, rotulo }: { opcoes: { v: T; l: string }[]; atual: T; onChange: (v: T) => void; rotulo: string }) {
  return (
    <div role="tablist" aria-label={rotulo} className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
      {opcoes.map((o) => (
        <button key={o.v} type="button" role="tab" aria-selected={o.v === atual} data-testid={`seg-${o.v}`} onClick={() => onChange(o.v)}
          className={cn("rounded-[10px] px-3.5 py-1.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-150",
            o.v === atual ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-800")}>
          {o.l}
        </button>
      ))}
    </div>
  );
}

function Chave({ on, onChange, cor = "#10b981", testId }: { on: boolean; onChange: () => void; cor?: string; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} onClick={onChange}
      className="relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200" style={{ backgroundColor: on ? cor : "#cbd5e1" }}>
      <span className={cn("absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow transition-transform duration-200", on && "translate-x-5")} />
    </button>
  );
}

/** Barra fina dividida por sistema, na cor de cada produto. */
function BarraSistemas({ linhas, grossa }: { linhas: LinhaPagamento[]; grossa?: boolean }) {
  const grupos = porSistema(linhas);
  if (!grupos.length) return null;
  return (
    <div className={cn("barra-cresce flex gap-0.5 overflow-hidden rounded-full", grossa ? "h-2.5" : "h-1.5")}>
      {grupos.map((g) => (
        <span key={g.sis} title={`${g.sis}: ${brl(totais(g.linhas).bruto)}`}
          style={{ flexGrow: totais(g.linhas).bruto, backgroundColor: SYSTEM_BY_NAME[g.sis].color }} />
      ))}
    </div>
  );
}

function NumeroGrande({ rotulo, valor, numero, nota, tom, i = 0 }: { rotulo: string; valor: string; numero?: number; nota: string; tom?: "comissao" | "fica"; i?: number }) {
  return (
    <div style={{ "--i": i } as React.CSSProperties} className={cn(card, "stagger lift p-5", tom === "fica" && "border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-white")}>
      <p className="text-[11px] font-bold tracking-[0.08em] text-slate-500 uppercase">{rotulo}</p>
      <p className={cn("tnum mt-1 text-[26px] leading-tight font-extrabold tracking-tight",
        tom === "comissao" ? "text-orange-600" : tom === "fica" ? "text-emerald-600" : "text-slate-800")}>{numero !== undefined ? <Numero valor={numero} formato={brl} /> : valor}</p>
      <p className="mt-1 text-xs text-slate-500">{nota}</p>
    </div>
  );
}

/** Linha de recebimento (dentro dos cartões, das seções e da lista). */
function LinhaReceb({ l, mostrarRep = true, onAbrir }: { l: LinhaPagamento; mostrarRep?: boolean; onAbrir: (l: LinhaPagamento) => void }) {
  const sub = [l.cidade || null, mostrarRep ? l.representante_nome : null, l.plano && l.plano !== "—" ? l.plano : null].filter(Boolean).join(" · ");
  const selo = l.origem === "manual" ? `à mão · ${l.metodo}` : l.origem === "boleto_auto" ? "boleto" : l.origem === "mercado_pago" ? "Mercado Pago" : null;
  return (
    <button type="button" onClick={() => onAbrir(l)} data-testid={`fin-linha-${l.id}`}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-slate-50 sm:grid-cols-[minmax(0,1fr)_110px_120px_96px]">
      <span className="flex min-w-0 items-center gap-3">
        <ClientAvatar logo={l.logo} name={l.empresa_nome} size={34} />
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-semibold text-slate-900">{l.empresa_nome}</span>
          <span className="block truncate text-[12px] text-slate-500">{sub}</span>
        </span>
      </span>
      <span className="tnum hidden text-[13px] text-slate-600 sm:block">
        {dateBR(l.quando)}
        {selo && <span className="mt-0.5 block w-fit rounded-full bg-amber-50 px-1.5 text-[10px] font-semibold text-amber-700">{selo}</span>}
      </span>
      <span className="tnum text-right">
        <span className="block text-[14px] font-bold text-slate-900">{brl(l.bruto)}</span>
        {/* líquido só quando há taxa (Mercado Pago); no Pix e no lançado à mão é o mesmo valor */}
        {l.bruto - l.liquido > 0.004 && <span className="block text-[12px] text-slate-500">líq. {brl(l.liquido)}{l.liquido_estimado ? "*" : ""}</span>}
      </span>
      <span className="tnum text-right">
        {l.comissao ? (
          <><span className="block text-[14px] font-bold text-orange-600">{brl(l.comissao)}</span><span className="block text-[12px] text-slate-500">{pctBR(l.comissao_pct ?? 0)}</span></>
        ) : <span className="text-[12px] text-slate-400">sem comissão</span>}
      </span>
    </button>
  );
}

function CartaoRep({ g, todos, indice, onVer, onFechamento }: {
  g: GrupoRep; todos: boolean; indice: number; onVer: () => void; onFechamento: () => void;
}) {
  const t = totais(g.linhas);
  const loja = g.id === "loja";
  const cor = loja ? "#2563eb" : corDoNome(g.nome);
  const clientes = new Set(g.linhas.map((l) => l.empresa_id)).size;
  const grupos = porSistema(g.linhas);
  return (
    <article data-testid={`fin-rep-${g.id}`} className={cn(card, "stagger lift overflow-hidden")}
      style={{ "--i": indice, background: `linear-gradient(180deg, color-mix(in oklab, ${cor} 9%, white) 0%, white 120px)` } as React.CSSProperties}>
      <header className="flex items-center gap-2.5 p-3 pb-2">
        {loja
          ? <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white ring-1 ring-slate-200"><img src={LOGO_CALORY} alt="" className="w-6" /></span>
          : <span className="grid size-9 shrink-0 place-items-center rounded-xl text-[12.5px] font-bold text-white shadow-sm" style={{ backgroundColor: cor }}>{iniciais(g.nome)}</span>}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-bold text-slate-900">{g.nome}</p>
          <p className="truncate text-[11.5px] text-slate-500">{loja ? "venda direta · sem comissão" : `${pctBR(g.pct ?? 0)} sobre o líquido`}</p>
        </div>
        <div className="text-right">
          <p className="text-[9.5px] font-bold tracking-[0.08em] text-slate-500 uppercase">{loja ? "Fica" : "Comissão"}</p>
          <p className={cn("tnum text-[17px] leading-tight font-extrabold", loja ? "text-emerald-600" : "text-orange-600")}>{brl(loja ? t.fica : t.comissao)}</p>
        </div>
      </header>
      <div className="grid grid-cols-2 gap-1.5 px-3">
        {[["Clientes", String(clientes), ""], ["Recebido", brl(t.bruto), ""],
          ...(t.bruto - t.liquido > 0.004 ? [["Líquido", brl(t.liquido), ""]] : [["Pagamentos", String(t.qtd), ""]]),
          ["Fica p/ Calory", brl(t.fica), "text-emerald-600"]].map(([k, v, c]) => (
          <div key={k} className="rounded-lg bg-slate-100/70 px-2.5 py-1.5">
            <p className="text-[9.5px] font-bold tracking-[0.06em] text-slate-500 uppercase">{k}</p>
            <p className={cn("tnum text-[13px] font-bold text-slate-900", c)}>{v}</p>
          </div>
        ))}
      </div>
      {todos && grupos.length > 0 && (
        <div className="space-y-1 px-3 pt-2.5">
          <BarraSistemas linhas={g.linhas} />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {grupos.map((s) => (
              <span key={s.sis} className="tnum flex items-center gap-1.5 text-[11.5px] text-slate-600">
                <SystemLogo system={s.sis} size={14} />{s.linhas.length} · {brl(totais(s.linhas).bruto)}
              </span>
            ))}
          </div>
        </div>
      )}
      <footer className="mt-2.5 flex items-center justify-between border-t border-slate-100 px-3 py-2">
        <button type="button" onClick={onVer} data-testid={`fin-rep-abrir-${g.id}`}
          className="flex items-center gap-1 text-[12.5px] font-semibold text-slate-700 hover:text-slate-950">
          {`Ver ${t.qtd} recebimento${t.qtd === 1 ? "" : "s"}`}
          <ChevronRight className="size-4" />
        </button>
        {!loja && (
          <button type="button" onClick={onFechamento} title="Fechamento de comissão deste representante (PDF)"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-600 hover:text-slate-950">
            <Receipt className="size-4" /> Fechamento
          </button>
        )}
      </footer>
    </article>
  );
}

/** Recebimentos de um representante num modal no meio da tela, com Imprimir (PDF igual ao do painel). */
function ModalRecebimentos({ g, periodo, onAbrir, onImprimir, onClose }: {
  g: GrupoRep | null; periodo: string; onAbrir: (l: LinhaPagamento) => void; onImprimir: (g: GrupoRep) => void; onClose: () => void;
}) {
  const t = totais(g?.linhas ?? []);
  const loja = g?.id === "loja";
  return (
    <Dialog open={g !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent showCloseButton data-testid="fin-modal-receb" className="flex max-h-[86vh] w-[min(760px,calc(100vw-1.5rem))] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        {g && (
          <>
            <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4 pr-12">
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-[17px] font-bold text-slate-900">{g.nome}</DialogTitle>
                <DialogDescription className="text-[12.5px] text-slate-500">{periodo} · {t.qtd} recebimento{t.qtd === 1 ? "" : "s"}</DialogDescription>
              </div>
              <div className="tnum text-right">
                <p className="text-[10.5px] font-bold tracking-[0.08em] text-slate-500 uppercase">Recebido</p>
                <p className="text-[18px] leading-tight font-extrabold text-slate-900">{brl(t.bruto)}</p>
              </div>
              {!loja && (
                <div className="tnum text-right">
                  <p className="text-[10.5px] font-bold tracking-[0.08em] text-slate-500 uppercase">Comissão</p>
                  <p className="text-[18px] leading-tight font-extrabold text-orange-600">{brl(t.comissao)}</p>
                </div>
              )}
              <Button data-testid="fin-modal-imprimir" onClick={() => onImprimir(g)} className="h-10 rounded-xl px-4"><Printer className="size-4" /> Imprimir</Button>
            </header>
            <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
              {g.linhas.map((l) => <LinhaReceb key={l.id} l={l} mostrarRep={false} onAbrir={onAbrir} />)}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SecaoSistema({ sis, linhas, onAbrir }: { sis: SystemName; linhas: LinhaPagamento[]; onAbrir: (l: LinhaPagamento) => void }) {
  const t = totais(linhas);
  return (
    <section className={cn(card, "overflow-hidden")} style={{ borderTop: `3px solid ${SYSTEM_BY_NAME[sis].color}` }}>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3">
        <SystemLogo system={sis} size={26} />
        <b className="text-[15px] text-slate-900">{sis}</b>
        <span className="text-[13px] text-slate-500">{t.qtd} recebimento{t.qtd === 1 ? "" : "s"}</span>
        <span className="tnum ml-auto flex flex-wrap gap-4 text-[13px] text-slate-500">
          <span>Bruto <b className="text-slate-900">{brl(t.bruto)}</b></span>
          <span>Comissão <b className="text-orange-600">{brl(t.comissao)}</b></span>
          <span>Fica <b className="text-emerald-600">{brl(t.fica)}</b></span>
        </span>
      </header>
      <div className="divide-y divide-slate-100">{linhas.map((l) => <LinhaReceb key={l.id} l={l} onAbrir={onAbrir} />)}</div>
    </section>
  );
}

/** Bloco da central de relatórios: "Ver e imprimir" abre o PDF no modal (lá tem baixar e compartilhar). */
function TileRelatorio({ icone: Ic, cor, titulo, texto, opcoes, escopo, nome, onVer }: {
  icone: typeof FileText; cor: string; titulo: string; texto: string; opcoes?: React.ReactNode; escopo: string; nome: string; onVer: () => void;
}) {
  return (
    <div className={cn(card, "flex flex-col gap-2 p-4")}>
      <span className="grid size-10 place-items-center rounded-xl" style={{ backgroundColor: `${cor}1a`, color: cor }}><Ic className="size-5" /></span>
      <b className="text-[15px] text-slate-900">{titulo}</b>
      <p className="text-[13px] text-slate-600">{texto}</p>
      {opcoes}
      <small className="text-[12px] font-semibold text-slate-500">{escopo}</small>
      <div className="mt-auto pt-1">
        <button type="button" onClick={onVer} data-testid={`rel-${nome}`}
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-[14px] font-semibold text-white transition-colors hover:bg-blue-700">
          <Printer className="size-4" /> Ver e imprimir
        </button>
      </div>
    </div>
  );
}

interface OpcaoRep { id: string; nome: string; bruto: number; qtd: number; pct: number | null }
function AvatarRep({ id, nome, tam = 40 }: { id: string; nome: string; tam?: number }) {
  const caixa = { width: tam, height: tam };
  if (id === "todos") return <span style={caixa} className="grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm"><Users className="size-[46%]" /></span>;
  if (id === "loja") return <span style={caixa} className="grid shrink-0 place-items-center rounded-xl bg-white ring-1 ring-slate-200"><img src={LOGO_CALORY} alt="" className="w-[64%]" /></span>;
  return <span style={{ ...caixa, backgroundColor: corDoNome(nome), fontSize: tam * 0.36 }} className="grid shrink-0 place-items-center rounded-xl font-bold text-white shadow-sm">{iniciais(nome)}</span>;
}

/** Escolha do representante: cada opção já mostra quanto ele recebeu no período (os valores ignoram o filtro de representante). */
function SeletorRep({ valor, onChange, opcoes, total, carregando }: {
  valor: string; onChange: (id: string) => void; opcoes: OpcaoRep[]; total: { bruto: number; qtd: number }; carregando: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const atual = valor === "todos" ? null : (opcoes.find((o) => o.id === valor) ?? null);
  const nome = valor === "todos" ? "Todos os representantes" : (atual?.nome ?? "Representante");
  const bruto = valor === "todos" ? total.bruto : (atual?.bruto ?? 0);
  const qtd = valor === "todos" ? total.qtd : (atual?.qtd ?? 0);
  const linha = (id: string, n: string, b: number, q: number, sub: string) => {
    const sel = id === valor;
    return (
      <button key={id} type="button" role="option" aria-selected={sel} data-testid={`fin-rep-opcao-${id}`}
        onClick={() => { onChange(id); setAberto(false); }}
        className={cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors", sel ? "bg-blue-50" : "hover:bg-slate-50", b === 0 && !sel && "opacity-60")}>
        <AvatarRep id={id} nome={n} tam={38} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-slate-900">{n}</span>
          <span className="block truncate text-[12px] text-slate-500">{sub}</span>
        </span>
        <span className="tnum text-right">
          <span className="block text-[14px] font-bold text-slate-900">{brl(b)}</span>
          <span className="block text-[11.5px] text-slate-500">{q} pagamento{q === 1 ? "" : "s"}</span>
        </span>
        <Check className={cn("size-4 shrink-0 text-blue-600", !sel && "invisible")} />
      </button>
    );
  };
  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger data-testid="fin-rep-filter"
        className="group flex h-[62px] w-full min-w-[300px] cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.05)] outline-none transition-[border-color,box-shadow] hover:border-blue-300 focus-visible:border-blue-400 focus-visible:ring-4 focus-visible:ring-blue-100 data-popup-open:border-blue-400 data-popup-open:ring-4 data-popup-open:ring-blue-100 sm:w-auto sm:min-w-[380px]">
        <AvatarRep id={valor} nome={nome} tam={40} />
        <span className="min-w-0 flex-1">
          <span className="block text-[10.5px] font-bold tracking-[0.08em] text-slate-500 uppercase">Representante</span>
          <span className="block truncate text-[15px] leading-tight font-bold text-slate-900">{nome}</span>
        </span>
        <span className={cn("tnum text-right transition-opacity", carregando && "opacity-50")}>
          <span className="block text-[15px] leading-tight font-extrabold text-emerald-600">{brl(bruto)}</span>
          <span className="block text-[11.5px] text-slate-500">{qtd} recebimento{qtd === 1 ? "" : "s"}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-slate-400 transition-transform group-data-popup-open:rotate-180" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-[min(440px,calc(100vw-1.5rem))] gap-0.5 rounded-2xl bg-white p-2 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] ring-1 ring-slate-200">
        <div role="listbox" aria-label="Representante" className="max-h-[min(60vh,420px)] space-y-0.5 overflow-y-auto">
          {linha("todos", "Todos os representantes", total.bruto, total.qtd, "soma de todos")}
          <div className="mx-2 my-1 h-px bg-slate-100" />
          {opcoes.map((o) => linha(o.id, o.nome, o.bruto, o.qtd, o.id === "loja" ? "venda direta · sem comissão" : o.pct != null ? `${pctBR(o.pct)} sobre o líquido` : "representante"))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export default function Finance() {
  const navigate = useNavigate();
  const [scope] = useSystemScope();
  const reps = useReps();
  const [preset, setPreset] = useState<PeriodPreset>(presetInicialFinanceiro);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [rep, setRep] = useState("todos");
  // Padrão: só o que entrou sozinho pelo Pix automático (central Calory / Sicoob).
  const [soPix, setSoPix] = useState(true);
  const [visao, setVisao] = useState<Visao>("rep");
  // representante cujos recebimentos estão no modal (id do grupo; null = fechado)
  const [verRep, setVerRep] = useState<string | null>(null);
  const [agrupar, setAgrupar] = useState<"sistema" | "representante">(scope ? "representante" : "sistema");
  const [modoCarteira, setModoCarteira] = useState<"resumo" | "completo">("resumo");
  // PDF aberto no modal do meio da tela (null = fechado)
  const [pdf, setPdf] = useState<PdfPedido | null>(null);

  const qs = new URLSearchParams({ preset, origem: soPix ? "pix_auto" : "todos" });
  if (preset === "custom" && start && end) { qs.set("start", start); qs.set("end", end); }
  if (scope) qs.set("system", scope);
  if (rep !== "todos") qs.set("rep", rep);
  // mesma consulta sem o filtro de representante: dá o recebido de cada um para o seletor (igual à de cima quando "todos")
  const qsTodos = new URLSearchParams(qs);
  qsTodos.delete("rep");
  const { data, isError, error, isFetching, refetch } = useQuery({ queryKey: ["fechamento", qs.toString()], queryFn: () => apiGet<Fechamento>(`/fechamento?${qs}`) });
  const todasQ = useQuery({ queryKey: ["fechamento", qsTodos.toString()], queryFn: () => apiGet<Fechamento>(`/fechamento?${qsTodos}`) });
  const d = isError ? undefined : data;
  const opcoesRep = useMemo<OpcaoRep[]>(() => {
    const gs = new Map(porRepresentante(todasQ.isError ? [] : (todasQ.data?.lista ?? [])).map((g) => [g.id, g]));
    const base = [...reps.list.map((r) => ({ id: r.id, nome: r.name, pct: r.commission_rate != null ? r.commission_rate * 100 : null })), { id: "loja", nome: "Loja (Calory)", pct: null }];
    return base.map((b) => {
      const g = gs.get(b.id);
      const t = totais(g?.linhas ?? []);
      return { id: b.id, nome: b.nome, pct: g?.pct ?? b.pct, bruto: t.bruto, qtd: t.qtd };
    }).sort((a, z) => (a.id === "loja" ? 1 : 0) - (z.id === "loja" ? 1 : 0) || z.bruto - a.bruto || a.nome.localeCompare(z.nome, "pt-BR"));
  }, [todasQ.data, todasQ.isError, reps.list]);
  const totalTodos = useMemo(() => { const t = totais(todasQ.isError ? [] : (todasQ.data?.lista ?? [])); return { bruto: t.bruto, qtd: t.qtd }; }, [todasQ.data, todasQ.isError]);
  const linhas = useMemo(() => d?.lista ?? [], [d]);
  const t = totais(linhas);
  const taxas = t.bruto - t.liquido;
  const nReps = new Set(linhas.filter((l) => l.comissao).map((l) => l.representante_id)).size;
  const repLabel = rep === "todos" ? "todos os representantes" : rep === "loja" ? "Loja (Calory)" : (reps.byId[rep]?.name ?? "representante");
  const nomeFoco = scope ?? "Todos os sistemas";
  const visoes: { v: Visao; l: string }[] = [
    { v: "rep", l: "Por representante" }, ...(scope ? [] : [{ v: "sis" as Visao, l: "Por sistema" }]),
    { v: "lista", l: "Lista" }, { v: "nao", l: "Não renovaram" }, { v: "ind", l: "Indicadores" },
  ];
  const v = visoes.some((x) => x.v === visao) ? visao : "rep";

  // relatórios em PDF do painel (os mesmos do painel antigo), com os filtros da tela
  const urlRel = (tipo: string, extra: Record<string, string> = {}) => {
    if (!d) return "";
    const f = new URLSearchParams({ tipo, inline: "1", ...extra });
    if (tipo !== "carteira") { f.set("de", d.periodo.inicio); f.set("ate", d.periodo.fim); }
    if (scope) f.set("sistema", scope.toLowerCase());
    if (rep !== "todos" && !("representante" in extra)) f.set("representante", rep === "loja" ? "__loja__" : rep);
    if (soPix && tipo !== "carteira") f.set("manual", "nao"); // o PDF não separa só o Pix: tira os lançados à mão
    return linkPainel(`api/relatorios.php?${f}`) ?? "";
  };
  const periodoTxt = d ? `${dateBR(d.periodo.inicio)} a ${dateBR(d.periodo.fim)}` : "";
  const escopo = periodoTxt + (soPix ? " · sem os lançados à mão" : "");
  const abrir = (l: LinhaPagamento) => navigate({ pathname: "/cadastros", search: `?busca=${encodeURIComponent(l.empresa_nome)}` });
  const verPdf = (tipo: string, titulo: string, extra: Record<string, string> = {}, sub?: string) => {
    const url = urlRel(tipo, extra);
    if (url) setPdf({ url, titulo, nome: `${tipo}-${d?.periodo.inicio ?? ""}.pdf`, sub: sub ?? `${periodoTxt} · ${nomeFoco} · ${repLabel}` });
  };
  const grupos = useMemo(() => porRepresentante(linhas), [linhas]);
  const grupoAberto = verRep ? (grupos.find((g) => g.id === verRep) ?? null) : null;
  const imprimirRep = (g: GrupoRep) => {
    setVerRep(null);
    verPdf("recebimentos", `Recebimentos · ${g.nome}`, { representante: g.id === "loja" ? "__loja__" : g.id, agrupar: "sistema" }, `${periodoTxt} · ${g.nome}`);
  };
  // "não renovaram": segue o filtro quando ele é um mês só (este mês / mês passado); nos outros períodos o mês é escolhido lá
  const mesFiltro = preset === "este_mes" ? mesDeslocado(0) : preset === "mes_passado" ? mesDeslocado(-1) : null;

  return (
    <div className="rise-in space-y-4" data-testid="financeiro" data-visao={v}>
      {/* topo: foco + períodos + imprimir */}
      <div className={cn(card, "flex flex-wrap items-center gap-3 p-3")}>
        <div className="flex items-center gap-3 pr-2">
          <span className="grid size-12 place-items-center rounded-2xl bg-white ring-1 ring-slate-200">
            {scope ? <SystemLogo system={scope} size={30} /> : <img src={LOGO_CALORY} alt="" className="w-9" />}
          </span>
          <div>
            <p className="text-[11px] font-bold tracking-[0.1em] text-slate-500 uppercase">Financeiro</p>
            <p className="text-[17px] font-bold text-slate-900">{nomeFoco}</p>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Segmentado opcoes={PERIODOS} atual={preset} onChange={setPreset} rotulo="Período" />
        </div>
      </div>

      {/* filtros */}
      <div className="flex flex-wrap items-center gap-2">
        {preset === "custom" && (
          <>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-500">De
              <input type="date" value={start} onChange={(e) => setStart(e.target.value)} className="tnum bg-transparent text-slate-900 outline-none" /></label>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[13px] text-slate-500">Até
              <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="tnum bg-transparent text-slate-900 outline-none" /></label>
          </>
        )}
        <SeletorRep valor={rep} onChange={setRep} opcoes={opcoesRep} total={totalTodos} carregando={todasQ.isFetching} />
        {isFetching && data && <span className="flex items-center gap-1.5 text-xs text-slate-400"><Loader2 className="size-3.5 animate-spin" /> atualizando</span>}
        {/* o que o financeiro mais usa: escolhe o representante e imprime os recebimentos */}
        <button type="button" data-testid="fin-print" disabled={!d} onClick={() => verPdf("recebimentos", "Recebimentos", { agrupar })}
          title={`Recebimentos · ${periodoTxt} · ${repLabel}`}
          className="ml-auto flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-[14px] font-semibold text-white shadow-[0_8px_20px_-10px_rgba(37,99,235,0.9)] transition-colors hover:bg-blue-700 disabled:opacity-50">
          <Printer className="size-4" /> Ver e imprimir recebimentos
        </button>
      </div>

      {/* a chave do automático */}
      <div className={cn(card, "flex items-center gap-4 p-4", !soPix && "border-amber-200 bg-amber-50/40")}>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", soPix ? "bg-emerald-50 text-emerald-600" : "bg-amber-100 text-amber-700")}>
          {soPix ? <Zap className="size-5" /> : <Receipt className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-slate-800">{soPix ? "Mostrando só o Pix automático" : "Mostrando todos os recebimentos"}</p>
          <p className="text-[13px] text-slate-500">{soPix
            ? "O que entrou sozinho pelo Pix da central Calory. Mercado Pago, boleto e lançados à mão ficam fora da conta."
            : "Pix automático, Mercado Pago, boleto automático e lançados à mão (Pix direto, dinheiro…)."}</p>
        </div>
        <Chave on={soPix} onChange={() => setSoPix(!soPix)} testId="fin-so-pix" />
      </div>

      {isError && (
        <div data-testid="fin-error" className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4 shrink-0" /> {error instanceof Error && error.message ? error.message : "Não foi possível carregar o financeiro."}</span>
          <button onClick={() => refetch()} className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white">Tentar de novo</button>
        </div>
      )}

      {/* inadimplentes do representante escolhido */}
      {d && rep !== "todos" && rep !== "loja" && d.inadimplentes.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-red-200 bg-red-50/50" data-testid="fin-inadimplentes">
          <div className="flex items-center gap-3 px-4 py-3">
            <AlertTriangle className="size-5 text-red-600" />
            <div>
              <b className="text-[14px] text-red-800">{d.inadimplentes.length} empresa{d.inadimplentes.length === 1 ? "" : "s"} de {repLabel} sem pagamento no período</b>
              <p className="text-[12px] text-red-700/80">Nenhum recebimento em {d.periodo.rotulo}. Clique para abrir.</p>
            </div>
          </div>
          <div className="divide-y divide-red-100 bg-white">
            {d.inadimplentes.map((i) => (
              <button key={i.empresa_id} onClick={() => navigate({ pathname: "/cadastros", search: `?busca=${encodeURIComponent(i.empresa_nome)}` })}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-red-50/50">
                <ClientAvatar name={i.empresa_nome} size={32} />
                <span className="min-w-0 flex-1"><b className="block truncate text-[14px] text-slate-900">{i.empresa_nome}</b><small className="text-[12px] text-slate-500">{i.cidade || i.sistema}</small></span>
                <span className="tnum text-right"><b className="block text-[14px]">{brl(i.mensalidade)}</b><small className="text-[12px] text-slate-500">licença até {dateBR(i.validade)}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* números do topo */}
      <section className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 transition-opacity", taxas > 0.004 ? "xl:grid-cols-4" : "lg:grid-cols-3", isFetching && data && "opacity-70")}>
        <NumeroGrande i={0} rotulo="Recebido" valor={d ? brl(t.bruto) : "…"} numero={d ? t.bruto : undefined} nota={`${t.qtd} recebimento${t.qtd === 1 ? "" : "s"}${t.qtd ? ` · ticket médio ${brl(t.bruto / t.qtd)}` : ""}`} />
        {/* o líquido só difere quando entra Mercado Pago (taxa); no Pix automático é o mesmo valor */}
        {taxas > 0.004 && <NumeroGrande i={1} rotulo="Líquido" valor={brl(t.liquido)} numero={t.liquido} nota={`${brl(taxas)} em taxas do Mercado Pago`} />}
        <NumeroGrande i={2} rotulo="Comissões" valor={d ? brl(t.comissao) : "…"} numero={d ? t.comissao : undefined} nota={nReps ? `${nReps} representante${nReps === 1 ? "" : "s"} · sobre o líquido` : "nenhuma no período"} tom="comissao" />
        <NumeroGrande i={3} rotulo="Fica para a Calory" valor={d ? brl(t.fica) : "…"} numero={d ? t.fica : undefined} nota={t.liquido > 0 ? `${Math.round((t.fica / t.liquido) * 100)}% do líquido` : "—"} tom="fica" />
      </section>

      {/* de qual produto veio */}
      {!scope && porSistema(linhas).length > 1 && (
        <section className={cn(card, "space-y-3 p-4")} aria-label="Recebido por produto">
          <BarraSistemas linhas={linhas} grossa />
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {porSistema(linhas).map((g) => {
              const b = totais(g.linhas).bruto;
              const cor = SYSTEM_BY_NAME[g.sis].color;
              return (
                <span key={g.sis} className="tnum flex items-center gap-2 text-[14px]">
                  <SystemLogo system={g.sis} size={20} /><b className="text-slate-800">{g.sis}</b><b className="text-slate-900">{brl(b)}</b>
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ backgroundColor: `${cor}1f`, color: cor }}>{Math.round((b / (t.bruto || 1)) * 100)}%</span>
                </span>
              );
            })}
          </div>
        </section>
      )}

      {/* formas de ver */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmentado opcoes={visoes} atual={v} onChange={setVisao} rotulo="Forma de ver" />
        <span className="text-[12px] text-slate-500">* líquido estimado (bruto − {pctBR((d?.taxa_estimada ?? 0.0099) * 100)})</span>
      </div>

      {v === "ind" ? <FinanceIndicators /> : v === "nao" ? (
        <Renovacao mesFiltro={mesFiltro} scope={scope} rep={rep} onAbrir={(nome) => navigate({ pathname: "/cadastros", search: `?busca=${encodeURIComponent(nome)}` })} />
      ) : !d ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="shimmer h-56 rounded-2xl" />)}</div>
      ) : linhas.length === 0 ? (
        <div className={cn(card, "py-14 text-center")}>
          <p className="font-semibold text-slate-700">Nenhum recebimento no período</p>
          <p className="text-sm text-slate-500">{soPix ? "Desligue \"só o Pix automático\" para ver os outros, ou troque o período." : "Troque o período ou os filtros."}</p>
        </div>
      ) : v === "rep" ? (
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {grupos.map((g, k) => (
            <CartaoRep key={g.id} g={g} indice={k} todos={!scope} onVer={() => setVerRep(g.id)}
              onFechamento={() => verPdf("comissoes", `Fechamento de comissões · ${g.nome}`, { representante: g.id }, `${periodoTxt} · ${g.nome}`)} />
          ))}
        </div>
      ) : v === "sis" ? (
        <div className="space-y-3">{porSistema(linhas).map((g) => <SecaoSistema key={g.sis} sis={g.sis} linhas={g.linhas} onAbrir={abrir} />)}</div>
      ) : (
        <section className={cn(card, "divide-y divide-slate-100 overflow-hidden")} data-testid="fin-list">
          {linhas.map((l) => <LinhaReceb key={l.id} l={l} onAbrir={abrir} />)}
        </section>
      )}

      {/* central de relatórios (igual ao painel) */}
      <section className={cn(card, "space-y-3 p-4")} data-testid="fin-relatorios">
        <div>
          <b className="text-[16px] text-slate-900">Relatórios</b>
          <p className="text-[12.5px] text-slate-500">PDF pronto para imprimir ou mandar · {nomeFoco} · {repLabel}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <TileRelatorio icone={FileText} cor="#2563eb" titulo="Recebimentos" nome="recebimentos.pdf"
            texto="Tudo o que entrou, com líquido, comissão e o que fica. Resumo por representante e detalhe."
            opcoes={!scope ? <Segmentado opcoes={[{ v: "sistema", l: "Por sistema" }, { v: "representante", l: "Por representante" }]} atual={agrupar} onChange={setAgrupar} rotulo="Agrupar" /> : undefined}
            escopo={escopo} onVer={() => verPdf("recebimentos", "Recebimentos", { agrupar })} />
          <TileRelatorio icone={Receipt} cor="#ea580c" titulo="Fechamento de comissões" nome="fechamento-comissoes.pdf"
            texto="Uma folha por representante: o que ele recebe, de quais clientes, e quem da carteira não pagou."
            escopo={escopo} onVer={() => verPdf("comissoes", "Fechamento de comissões")} />
          <TileRelatorio icone={TrendingUp} cor="#16a34a" titulo="Carteira mensal" nome="carteira-mensal.pdf"
            texto="Quanto a base rende por mês hoje, por sistema e representante, e a projeção de 12 meses."
            opcoes={<Segmentado opcoes={[{ v: "resumo", l: "Resumo" }, { v: "completo", l: "Cliente a cliente" }]} atual={modoCarteira} onChange={setModoCarteira} rotulo="Modo" />}
            escopo="posição de hoje · não usa o período" onVer={() => verPdf("carteira", "Carteira mensal", { modo: modoCarteira }, `posição de hoje · ${nomeFoco}`)} />
        </div>
      </section>

      <ModalRecebimentos g={grupoAberto} periodo={periodoTxt} onAbrir={abrir} onImprimir={imprimirRep} onClose={() => setVerRep(null)} />
      <PdfModal pedido={pdf} onClose={() => setPdf(null)} />

    </div>
  );
}
