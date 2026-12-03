import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Briefcase, Building, CalendarCheck2, Calculator, Check, Copy, Loader2, LayoutDashboard, Mail, MapPin, Minus, Phone, Plus,
  Power, QrCode, Receipt, Sparkles, Wallet,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { brl, dateBR, SYSTEM_BY_NAME } from "@/lib/systems";
import { useAccountants, useReps } from "@/lib/lookups";
import { StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import type { Client, ClientUpdate, LicenseBase, ManualPayment, ManualPaymentResult, Payment, PaymentMethod, TipoCobranca } from "@/lib/types";

// o QR Code (biblioteca qrcode) só baixa quando a aba de pagamento abre
const PixTab = lazy(() => import("@/components/PixTab"));

export type AbaCliente = "resumo" | "assinatura" | "pagamento";
type Foco = "pix" | "lancar" | null;

const ATALHOS = [{ meses: 1, l: "+1 mês" }, { meses: 3, l: "+3 meses" }, { meses: 6, l: "+6 meses" }, { meses: 12, l: "+1 ano" }];
const FORMAS: PaymentMethod[] = ["Pix", "Boleto", "Dinheiro", "Cartão", "Transferência", "Cortesia", "Outro"];
const PERIODOS = [1, 3, 6, 12];
const NONE = "__none__";
const TIERS = [{ id: "basico", nome: "Básico" }, { id: "premium", nome: "Pro" }, { id: "avancado", nome: "Avançado" }];
const CICLOS = [{ id: "mensal", nome: "Mensal" }, { id: "trimestral", nome: "Trimestral" }, { id: "semestral", nome: "Semestral" }, { id: "anual", nome: "Anual" }];
const ORIGEM_ROTULO: Record<string, string> = { pix_auto: "Pix automático", boleto_auto: "Boleto automático", mercado_pago: "Mercado Pago", manual: "Lançado à mão" };

const isoHoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmtInput = (v: number) => v.toFixed(2).replace(".", ",");
const parseBRL = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));

/** Calendário em datas digitadas (sem "hoje" no meio). */
function addMonthsISO(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Depois de gravar: refaz as telas abertas sem derrubar a sessão nem piscar a lista (mantém busca e rolagem). */
const refrescar = (qc: QueryClient) => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "sessao" });

function Label({ children }: { children: ReactNode }) {
  return <p className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{children}</p>;
}

function Toggle({ on, onChange, color, testId, disabled }: { on: boolean; onChange: () => void; color: string; testId: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} disabled={disabled} onClick={onChange}
      className="relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50" style={{ backgroundColor: on ? color : "#cbd5e1" }}>
      <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200", on && "translate-x-5")} />
    </button>
  );
}

function Chip({ on, onClick, color, children, testId, className }: { on: boolean; onClick: () => void; color: string; children: ReactNode; testId: string; className?: string }) {
  return (
    <button type="button" data-testid={testId} onClick={onClick}
      className={cn("tnum h-9 rounded-xl px-3 text-[13px] font-semibold transition-[background-color,color,transform] duration-150 active:scale-95",
        on ? "text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200", className)}
      style={on ? { backgroundColor: color } : undefined}>
      {children}
    </button>
  );
}

function Cartao({ titulo, icone: Ic, cor, children, id, className }: { titulo: string; icone: typeof Wallet; cor: string; children: ReactNode; id?: string; className?: string }) {
  return (
    <section id={id} className={cn("rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)}>
      <header className="mb-3 flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-lg text-white" style={{ backgroundColor: cor }}><Ic className="size-4" /></span>
        <h3 className="text-[15px] font-bold text-slate-900">{titulo}</h3>
      </header>
      {children}
    </section>
  );
}

/** CNPJ/CPF em destaque: um toque copia, com o ícone virando "ok" e um aviso. */
function Documento({ valor }: { valor: string }) {
  const [ok, setOk] = useState(false);
  const digitos = valor.replace(/\D/g, "");
  if (!digitos) return null;
  const rotulo = digitos.length === 11 ? "CPF" : "CNPJ";
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = valor; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setOk(true);
    toast.success(`${rotulo} copiado`, { description: valor, duration: 1800 });
    window.setTimeout(() => setOk(false), 1700);
  };
  return (
    <button type="button" onClick={copiar} data-testid="copiar-documento" title={`Copiar ${rotulo}`}
      className={cn("group inline-flex items-center gap-2 rounded-xl py-1 pr-1.5 pl-2.5 ring-1 transition-[background-color,box-shadow,transform] duration-200 active:scale-95",
        ok ? "bg-emerald-50 ring-emerald-300" : "bg-slate-900/[0.04] ring-slate-200 hover:bg-slate-900/[0.08]")}>
      <span className={cn("text-[10px] font-bold tracking-[0.12em]", ok ? "text-emerald-700" : "text-slate-500")}>{rotulo}</span>
      <span className={cn("tnum font-mono text-[13px] font-semibold", ok ? "text-emerald-800" : "text-slate-900")}>{valor}</span>
      <span className={cn("relative grid size-6 place-items-center rounded-lg transition-colors duration-200", ok ? "bg-emerald-500 text-white" : "bg-white text-slate-500 ring-1 ring-slate-200 group-hover:text-slate-900")}>
        <Copy className={cn("absolute size-3.5 transition-all duration-200", ok ? "scale-0 rotate-90 opacity-0" : "scale-100 opacity-100")} />
        <Check className={cn("absolute size-3.5 transition-all duration-300", ok ? "scale-100 opacity-100" : "scale-0 -rotate-90 opacity-0")} strokeWidth={3} />
      </span>
    </button>
  );
}

type Estado = "idle" | "salvando" | "ok";

/** Botão de salvar com confirmação: gira ao salvar, vira verde com o check se desenhando e um brilho. */
function BotaoSalvar({ estado, rotulo, color, disabled, testId, form }: { estado: Estado; rotulo: ReactNode; color: string; disabled?: boolean; testId: string; form?: string }) {
  return (
    <button type="submit" form={form} data-testid={testId} disabled={(disabled && estado === "idle") || estado !== "idle"}
      className={cn("relative h-11 min-w-[176px] overflow-hidden rounded-xl px-5 text-[14px] font-semibold text-white transition-[background-color,transform,box-shadow,opacity] duration-300 enabled:hover:brightness-110 disabled:cursor-default",
        estado === "ok" && "scale-[1.04] shadow-[0_14px_30px_-10px_rgba(16,185,129,0.85)]", disabled && estado === "idle" && "opacity-50")}
      style={{ backgroundColor: estado === "ok" ? "#10b981" : color }}>
      {estado === "ok" && <span className="salvo-onda pointer-events-none absolute inset-0 bg-white/35" />}
      <span className={cn("flex items-center justify-center gap-2 transition-all duration-200", estado !== "idle" && "-translate-y-7 opacity-0")}>{rotulo}</span>
      <span className={cn("absolute inset-0 flex items-center justify-center gap-2 transition-all duration-200", estado === "salvando" ? "translate-y-0 opacity-100" : "translate-y-7 opacity-0")}>
        <Loader2 className="size-4 animate-spin" /> Salvando…
      </span>
      <span className={cn("absolute inset-0 flex items-center justify-center gap-2 transition-all duration-300", estado === "ok" ? "translate-y-0 opacity-100" : "translate-y-7 opacity-0")}>
        {estado === "ok" && (
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"><path className="salvo-check" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        )}
        Salvo!
      </span>
    </button>
  );
}

/** Quantos dias faltam (ou passaram) da validade — a primeira coisa que se quer saber de um cliente. */
function situacaoLicenca(valid: string | null) {
  if (!valid) return { texto: "Sem data de validade", sub: "não vence", tom: "neutro" as const, dias: null as number | null };
  const hoje = isoHoje();
  const dias = Math.round((Date.parse(valid) - Date.parse(hoje)) / 86_400_000);
  if (dias < 0) return { texto: `Venceu há ${-dias} dia${-dias === 1 ? "" : "s"}`, sub: `em ${dateBR(valid)}`, tom: "ruim" as const, dias };
  if (dias === 0) return { texto: "Vence hoje", sub: dateBR(valid), tom: "aviso" as const, dias };
  if (dias <= 7) return { texto: `Vence em ${dias} dia${dias === 1 ? "" : "s"}`, sub: `em ${dateBR(valid)}`, tom: "aviso" as const, dias };
  return { texto: `Em dia · ${dias} dias`, sub: `válida até ${dateBR(valid)}`, tom: "bom" as const, dias };
}

/* ───────────────────────────── Resumo ───────────────────────────── */

function Resumo({ client, color, ir }: { client: Client; color: string; ir: (a: AbaCliente, foco?: Foco) => void }) {
  const reps = useReps();
  const accs = useAccountants();
  const hist = useQuery({ queryKey: ["client-payments", client.id], queryFn: () => apiGet<Payment[]>(`/clients/${client.id}/payments`) });
  const lic = situacaoLicenca(client.valid_until);
  const pagos = (hist.data ?? []).filter((p) => p.status === "pago");
  const total = pagos.reduce((a, p) => a + p.amount, 0);
  const tom = { bom: "bg-emerald-50 text-emerald-800 ring-emerald-200", aviso: "bg-amber-50 text-amber-800 ring-amber-200", ruim: "bg-red-50 text-red-800 ring-red-200", neutro: "bg-slate-50 text-slate-700 ring-slate-200" }[lic.tom];
  const info: [typeof Mail, string, string][] = [
    [Mail, "E-mail", client.email || "—"], [Phone, "Telefone", client.phone || "—"], [MapPin, "Cidade", client.city || "—"],
    [Briefcase, "Representante", client.rep_id ? (reps.byId[client.rep_id]?.name ?? "—") : "Loja (Calory)"],
    [Calculator, "Contador", client.accountant_id ? (accs.byId[client.accountant_id]?.name ?? "—") : "—"],
    [CalendarCheck2, "Cliente desde", dateBR(client.created_at)],
  ];
  return (
    <div className="space-y-5 px-6 py-5" data-testid="cliente-resumo">
      <div className={cn("flex flex-wrap items-center gap-4 rounded-2xl p-4 ring-1", tom)}>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold tracking-[0.08em] uppercase opacity-70">Licença</p>
          <p data-testid="resumo-licenca" className="text-xl font-extrabold">{lic.texto}</p>
          <p className="text-sm opacity-80">{lic.sub}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-bold tracking-[0.08em] uppercase opacity-70">Mensalidade</p>
          <p className="tnum text-xl font-extrabold">{brl(client.amount)}</p>
          <p className="text-sm opacity-80">{client.plan}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {([
          { a: "pagamento", f: "pix", id: "pix", t: "Cobrar no Pix", d: "QR Code com o valor", icon: QrCode },
          { a: "pagamento", f: "lancar", id: "lancar", t: "Lançar pagamento", d: "Já recebeu? registre", icon: Receipt },
          { a: "assinatura", f: null, id: "licenca", t: "Mudar a licença", d: "Data, valor, representante", icon: Sparkles },
        ] as const).map((x) => (
          <button key={x.id} type="button" data-testid={`atalho-${x.id}`} onClick={() => ir(x.a, x.f)}
            className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.45)]">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl text-white" style={{ backgroundColor: color }}><x.icon className="size-5" /></span>
            <span className="min-w-0"><b className="block text-[13.5px] text-slate-900">{x.t}</b><small className="block text-[11.5px] text-slate-500">{x.d}</small></span>
          </button>
        ))}
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {info.map(([Ic, k, v]) => (
          <div key={k} className="flex items-start gap-2.5">
            <Ic className="mt-0.5 size-4 shrink-0 text-slate-400" />
            <div className="min-w-0"><dt className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{k}</dt><dd className="truncate text-sm font-medium text-slate-900" title={v}>{v}</dd></div>
          </div>
        ))}
      </dl>

      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-bold text-slate-900">Pagamentos recebidos</h3>
          <span className="tnum text-xs text-slate-500">{pagos.length ? `${pagos.length} · total ${brl(total)}` : ""}</span>
        </div>
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
          {hist.isLoading && <p className="p-4 text-sm text-slate-500">Carregando…</p>}
          {hist.isError && <p className="p-4 text-sm text-slate-500">Histórico indisponível no momento.</p>}
          {!hist.isError && !hist.isLoading && pagos.length === 0 && <p className="p-4 text-sm text-slate-500">Nenhum pagamento registrado.</p>}
          {pagos.slice(0, 8).map((p) => (
            <div key={p.id} data-testid={`client-payment-row-${p.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{dateBR(p.paid_at)}</p>
                <p className="truncate text-xs text-slate-500">{ORIGEM_ROTULO[p.origin] ?? p.origin}{p.origin === "manual" ? ` · ${p.method}` : ""}</p>
              </div>
              <span className="tnum shrink-0 font-semibold text-slate-900">{brl(p.amount)}</span>
            </div>
          ))}
          {pagos.length > 8 && <p className="px-4 py-2 text-center text-xs text-slate-500">e mais {pagos.length - 8} — veja todos em Pagamentos</p>}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Licença ───────────────────────────── */

function SubscriptionTab({ client, color, onSaved }: { client: Client; color: string; onSaved: () => void }) {
  const qc = useQueryClient();
  const reps = useReps();
  const bl = client.billing;
  const [tipo, setTipo] = useState<TipoCobranca>(bl?.tipo ?? "tabela");
  const [tier, setTier] = useState(bl?.tier ?? "premium");
  const [ciclo, setCiclo] = useState(bl?.ciclo ?? "mensal");
  const csg = client.system === "CSGourmet";
  // CSEmp tem só o valor; CSGourmet e CSEmite: o valor só é livre quando a cobrança é "combinada"
  const podeValor = client.system === "CSEmp" || tipo === "combinado";
  const [valor, setValor] = useState(fmtInput(client.amount));
  const [validade, setValidade] = useState(client.valid_until ?? "");
  const [repId, setRepId] = useState(client.rep_id ?? NONE);
  const [feito, setFeito] = useState(false);
  const precoTabela = csg ? bl?.tabela[tier] : undefined;
  const parsedLivre = parseBRL(valor);
  // no CSGourmet "tabela" o valor é o do nível escolhido
  const planoIgual = !!bl && tier === bl.tier && tipo === bl.tipo;
  const parsed = csg && tipo === "tabela" ? (planoIgual ? client.amount : (precoTabela ?? client.amount)) : parsedLivre;
  const hoje = isoHoje();
  // atalhos contam do vencimento atual; se já venceu (ou não tem data), contam de hoje
  const baseAtalho = client.valid_until && client.valid_until > hoje ? client.valid_until : hoje;
  const dataOk = validade === "" || /^\d{4}-\d{2}-\d{2}$/.test(validade);
  const valorOk = !podeValor || parsedLivre >= 0;
  const mudouData = validade !== (client.valid_until ?? "");
  const mudouTipo = !!bl && tipo !== bl.tipo;
  const mudouTier = csg && !!bl && tier !== bl.tier;
  const mudouCiclo = csg && !!bl && ciclo !== bl.ciclo;
  const mudouPlano = mudouTipo || mudouTier || mudouCiclo;
  const mudouValor = podeValor && Math.abs(parsedLivre - client.amount) > 0.004;
  const valorNovo = podeValor ? parsedLivre : parsed;
  const mudouRep = (repId === NONE ? null : repId) !== client.rep_id;
  const mudancas = [mudouData, mudouValor, mudouRep, mudouPlano].filter(Boolean).length;
  const planoNovo = csg
    ? `${tipo === "combinado" ? "Combinado · " : ""}${TIERS.find((t) => t.id === tier)?.nome ?? tier} · ${CICLOS.find((c) => c.id === ciclo)?.nome ?? ciclo}`
    : tipo === "combinado" ? "Combinado" : "Tabela";
  const diasAte = validade ? Math.round((Date.parse(validade) - Date.parse(hoje)) / 86_400_000) : null;
  const diff = Math.abs(valorNovo - client.amount) > 0.004 ? valorNovo - client.amount : 0;

  const save = useMutation({
    mutationFn: (body: ClientUpdate) => apiPatch<Client>(`/clients/${client.id}`, body),
    onSuccess: () => {
      void refrescar(qc);
      setFeito(true);
      toast.success("Alterações salvas", { description: client.name });
      window.setTimeout(() => { setFeito(false); onSaved(); }, 1300);
    },
    onError: (e) => toast.error("Não foi possível salvar", { description: e instanceof Error ? e.message : undefined }),
  });
  const bump = (p: number) => setValor(fmtInput(Math.max(0, Math.round(parsedLivre * (1 + p / 100) * 100) / 100)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!dataOk || !valorOk || mudancas === 0) return;
        const body: ClientUpdate = {};
        if (mudouData) body.valid_until = validade;
        if (mudouTipo) body.plan_tipo = tipo;
        if (mudouTier) body.plan_tier = tier;
        if (mudouCiclo) body.plan_ciclo = ciclo;
        if (mudouValor) body.amount = parsedLivre;
        if (mudouRep) body.rep_id = repId === NONE ? "" : repId;
        save.mutate(body);
      }}
      className="flex flex-1 flex-col"
    >
      <div className="grid flex-1 grid-cols-1 content-start gap-5 px-7 py-6 md:grid-cols-2">
        <Cartao titulo="Licença" icone={CalendarCheck2} cor={color}>
          <div className="flex items-center justify-between">
            <Label>Válida até</Label>
            {mudouData && <button type="button" onClick={() => setValidade(client.valid_until ?? "")} className="mb-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800">desfazer</button>}
          </div>
          <div className="flex items-center gap-2">
            <input data-testid="edit-valid-until-input" type="date" value={validade} onChange={(e) => setValidade(e.target.value)}
              className="tnum h-12 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 text-base font-semibold text-slate-900 outline-none focus:border-slate-400"
              style={mudouData ? { borderColor: color, boxShadow: `0 0 0 3px ${color}22` } : undefined} />
            <button type="button" data-testid="edit-valid-until-clear" onClick={() => setValidade("")}
              className="h-12 shrink-0 rounded-xl bg-slate-100 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-200" title="Deixar sem data (sem vencimento)">Sem data</button>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {ATALHOS.map((a) => {
              const alvo = addMonthsISO(baseAtalho, a.meses);
              return <Chip key={a.meses} on={validade === alvo} onClick={() => setValidade(alvo)} color={color} testId={`edit-valid-plus-${a.meses}`} className="h-8 px-2.5 text-xs">{a.l}</Chip>;
            })}
          </div>
          <p data-testid="edit-valid-hint" className="mt-2 text-[12px] text-slate-500">
            {validade === "" ? "Sem data: a empresa fica sem vencimento."
              : diasAte !== null && diasAte < 0 ? <span className="text-red-600">Já vencida há {-diasAte} dia(s).</span>
              : `Vence em ${diasAte} dia(s). Os atalhos contam ${baseAtalho === hoje ? "a partir de hoje" : `do vencimento atual (${dateBR(baseAtalho)})`}.`}
          </p>
        </Cartao>

        <Cartao titulo="Cobrança" icone={Wallet} cor={color}>
          <div className="space-y-3.5">
            {bl && (
              <div data-testid="edit-plano">
                <Label>Plano</Label>
                {!csg && client.system === "CSEmite" && (
                  <p className="mb-1.5 text-[11.5px] text-slate-500">Atual: <b className="text-slate-700">{client.plan}</b></p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {([["tabela", "Tabela", csg ? "preço do plano" : "preço da tabela"], ["combinado", "Combinado", "valor acertado"]] as const).map(([v, t, d]) => (
                    <button key={v} type="button" data-testid={`edit-tipo-${v}`} onClick={() => setTipo(v)}
                      className={cn("rounded-xl border bg-white px-3 py-2 text-left transition-[border-color,box-shadow] duration-150", tipo === v ? "border-transparent" : "border-slate-200 hover:border-slate-300")}
                      style={tipo === v ? { boxShadow: `0 0 0 2px ${color}` } : undefined}>
                      <span className="block text-[13px] font-semibold text-slate-900">{t}</span><span className="block text-[11px] text-slate-500">{d}</span>
                    </button>
                  ))}
                </div>
                {csg && (
                  <>
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {TIERS.map((t) => (
                        <button key={t.id} type="button" data-testid={`edit-tier-${t.id}`} onClick={() => setTier(t.id)}
                          className={cn("rounded-xl px-2 py-2 text-center transition-[background-color,color,transform] duration-150 active:scale-95", tier === t.id ? "text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
                          style={tier === t.id ? { backgroundColor: color } : undefined}>
                          <span className="block text-[13px] font-semibold">{t.nome}</span>
                          {tipo === "tabela" && bl.tabela[t.id] !== undefined && <span className="tnum block text-[11px] opacity-80">{brl(bl.tabela[t.id])}</span>}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2.5 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Cobra a cada</p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {CICLOS.map((c) => <Chip key={c.id} on={ciclo === c.id} onClick={() => setCiclo(c.id)} color={color} testId={`edit-ciclo-${c.id}`} className="h-8 px-1 text-[12px]">{c.nome}</Chip>)}
                    </div>
                  </>
                )}
              </div>
            )}
            {!bl && <p data-testid="edit-plano" className="text-[12px] text-slate-500">Plano: <b className="text-slate-700">{client.plan}</b> · o CSEmp tem só o valor mensal.</p>}
            <div>
              <div className="flex items-center justify-between">
                <Label>Valor mensal</Label>
                {podeValor && (
                  <div className="mb-1.5 flex gap-1">
                    {[-10, -5, 5, 10].map((v) => (
                      <button type="button" key={v} data-testid={`edit-bump-${v}`} onClick={() => bump(v)} className="flex items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-200">
                        {v > 0 ? <Plus className="size-2.5" /> : <Minus className="size-2.5" />}{Math.abs(v)}%
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <label className={cn("flex h-11 items-center gap-2 rounded-xl border px-3.5", podeValor ? "border-slate-200 focus-within:border-slate-400" : "border-slate-100 bg-slate-50")}>
                <span className="font-semibold text-slate-400">R$</span>
                <input data-testid="edit-amount-input" inputMode="decimal" value={podeValor ? valor : fmtInput(parsed)} readOnly={!podeValor} onChange={(e) => setValor(e.target.value)}
                  className="tnum w-full bg-transparent text-lg font-bold text-slate-900 outline-none" />
                <span className="text-xs text-slate-400">/mês</span>
              </label>
              {!podeValor && <p className="mt-1 text-[11px] text-slate-500">{csg ? "Vem da tabela do nível escolhido. Para outro valor, use \"Combinado\"." : "Pela tabela (base + CadPros). Para outro valor, use \"Combinado\"."}</p>}
            </div>
            <div>
              <Label>Representante</Label>
              <Select value={repId} onValueChange={(v: string) => setRepId(v)}>
                <SelectTrigger data-testid="edit-rep-select" className="h-10 w-full rounded-xl"><SelectValue>{(v) => (v === NONE ? "Loja (Calory) — sem representante" : (reps.byId[v as string]?.name ?? "—"))}</SelectValue></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Loja (Calory) — sem representante</SelectItem>
                  {reps.list.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </Cartao>
      </div>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white/95 px-6 py-3.5 backdrop-blur">
        <div data-testid="edit-impact" className="min-w-0 text-[13px] text-slate-600">
          {mudancas === 0 ? <span className="text-slate-400">Nenhuma alteração ainda.</span> : (
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {mudouData && <span className="tnum">Licença <s className="text-slate-400">{dateBR(client.valid_until)}</s> → <b className="text-slate-900">{validade ? dateBR(validade) : "sem data"}</b></span>}
              {mudouPlano && <span>Plano <s className="text-slate-400">{client.plan}</s> → <b className="text-slate-900">{planoNovo}</b></span>}
              {(mudouValor || mudouTier || (mudouTipo && csg)) && Math.abs(valorNovo - client.amount) > 0.004 && <span className="tnum">Mensalidade <s className="text-slate-400">{brl(client.amount)}</s> → <b className="text-slate-900">{brl(valorNovo)}</b> <small className={cn(diff > 0 ? "text-emerald-600" : "text-red-600")}>{diff > 0 ? "+" : ""}{brl(diff * 12)}/ano</small></span>}
              {mudouRep && <span>Representante <b className="text-slate-900">{repId === NONE ? "Loja (Calory)" : reps.byId[repId]?.name}</b></span>}
            </span>
          )}
        </div>
        <div className="ml-auto"><BotaoSalvar testId="edit-save-button" color={color} rotulo="Salvar alterações" disabled={mudancas === 0 || !dataOk || !valorOk}
          estado={save.isPending ? "salvando" : feito ? "ok" : "idle"} /></div>
      </div>
    </form>
  );
}

/* ───────────────────────────── Pagamento (Pix + lançamento) ───────────────────────────── */

function PagamentoTab({ client, color, foco, onSaved }: { client: Client; color: string; foco: Foco; onSaved: () => void }) {
  const qc = useQueryClient();
  const hoje = isoHoje();
  const refPix = useRef<HTMLDivElement>(null);
  const refLancar = useRef<HTMLDivElement>(null);
  const [valor, setValor] = useState(fmtInput(client.amount || 0));
  const [mexeu, setMexeu] = useState(false);
  const [meses, setMeses] = useState(1);
  const [data, setData] = useState(hoje);
  const [metodo, setMetodo] = useState<PaymentMethod>("Pix");
  const [obs, setObs] = useState("");
  const [estender, setEstender] = useState(!!client.valid_until);
  const [base, setBase] = useState<LicenseBase>(client.valid_until && client.valid_until > hoje ? "licenca" : "pagamento");
  const [feito, setFeito] = useState(false);
  const cortesia = metodo === "Cortesia";
  const v = parseBRL(valor);
  const baseData = base === "licenca" && client.valid_until ? client.valid_until : data;
  const nova = client.valid_until && estender ? addMonthsISO(baseData, meses) : null;
  const valido = cortesia || v > 0;

  useEffect(() => {
    const alvo = foco === "lancar" ? refLancar.current : foco === "pix" ? refPix.current : null;
    if (alvo) window.setTimeout(() => alvo.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [foco]);

  const escolherMeses = (n: number) => { setMeses(n); if (!mexeu) setValor(fmtInput((client.amount || 0) * n)); };

  const lancar = useMutation({
    mutationFn: (body: ManualPayment & { note?: string; valid_until?: string }) => apiPost<ManualPaymentResult>(`/clients/${client.id}/manual-payment`, body),
    onSuccess: (r) => {
      void refrescar(qc);
      setFeito(true);
      toast.success("Pagamento lançado", { description: `${client.name} · licença até ${dateBR(r.valid_until)}` });
      window.setTimeout(() => { setFeito(false); onSaved(); }, 1300);
    },
    onError: (e) => toast.error("Não foi possível lançar o pagamento", { description: e instanceof Error ? e.message : undefined }),
  });

  return (
    <div className="flex flex-1 flex-col">
    <div className="grid flex-1 grid-cols-1 content-start gap-4 px-6 py-4 lg:grid-cols-2">
      <div ref={refPix} className="scroll-mt-4">
        <Cartao titulo="Cobrar no Pix" icone={QrCode} cor={color} className="h-full p-4">
          <p className="mb-2.5 text-[12.5px] text-slate-500">Gere o QR e mande ao cliente: ao pagar, o acesso é liberado sozinho.</p>
          <Suspense fallback={<div className="h-64" />}><PixTab client={client} color={color} onDone={onSaved} compacto /></Suspense>
        </Cartao>
      </div>

      <div ref={refLancar} className="scroll-mt-4">
        <Cartao titulo="Já recebeu? Lançar pagamento" icone={Receipt} cor={color} className="h-full p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!valido) return;
              lancar.mutate({ amount: cortesia ? 0 : v, paid_at: data, method: metodo, months: meses, base, note: obs.trim() || undefined, valid_until: nova ?? undefined });
            }}
            id="form-lancar"
            className="space-y-2.5"
          >
            <div>
              <Label>Forma de pagamento</Label>
              <div className="grid grid-cols-4 gap-1.5">
                {FORMAS.map((m) => <Chip key={m} on={metodo === m} onClick={() => setMetodo(m)} color={color} testId={`pay-method-${m}`} className="h-8 px-1 text-xs">{m}</Chip>)}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Valor recebido</Label>
                <label className={cn("flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 focus-within:border-slate-400", cortesia && "bg-slate-50")}>
                  <span className="text-sm font-semibold text-slate-400">R$</span>
                  <input data-testid="pay-amount-input" inputMode="decimal" value={cortesia ? "0,00" : valor} disabled={cortesia}
                    onChange={(e) => { setValor(e.target.value); setMexeu(true); }} className="tnum w-full bg-transparent text-base font-bold text-slate-900 outline-none" />
                </label>
              </div>
              <div>
                <Label>Data do pagamento</Label>
                <input data-testid="pay-date-input" type="date" value={data} max={hoje} onChange={(e) => setData(e.target.value || hoje)}
                  className="tnum h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-slate-400" />
              </div>
            </div>
            <div>
              <Label>Período pago</Label>
              <div className="grid grid-cols-4 gap-2">
                {PERIODOS.map((n) => <Chip key={n} on={meses === n} onClick={() => escolherMeses(n)} color={color} testId={`pay-months-${n}`} className="h-8 px-1 text-xs">{n === 12 ? "1 ano" : `${n} ${n === 1 ? "mês" : "meses"}`}</Chip>)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-200">
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 text-sm font-semibold text-slate-900">
                  Estender a validade
                  {estender && client.valid_until
                    ? <span data-testid="pay-preview" className="tnum ml-2 text-[12.5px] font-normal text-slate-600">→ <b style={{ color }}>{nova ? dateBR(nova) : "—"}</b></span>
                    : <span className="ml-2 text-[11.5px] font-normal text-slate-500">{client.valid_until ? "desligado" : "sem validade cadastrada"}</span>}
                </p>
                <Toggle on={estender && !!client.valid_until} onChange={() => setEstender(!estender)} color={color} testId="pay-estender" disabled={!client.valid_until} />
              </div>
              {estender && client.valid_until && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {([{ v: "pagamento", t: "Do pagamento", d: dateBR(data) }, { v: "licenca", t: "Do vencimento", d: dateBR(client.valid_until) }] as const).map((o) => (
                    <button key={o.v} type="button" data-testid={`pay-base-${o.v}`} onClick={() => setBase(o.v)}
                      className={cn("tnum flex items-center justify-between gap-2 rounded-lg border bg-white px-2.5 py-1.5 text-left text-[12px] transition-[border-color,box-shadow] duration-150", base === o.v ? "border-transparent" : "border-slate-200 hover:border-slate-300")}
                      style={base === o.v ? { boxShadow: `0 0 0 2px ${color}` } : undefined}>
                      <b className="font-semibold text-slate-900">{o.t}</b><span className="text-slate-500">{o.d}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Observação (opcional)</Label>
              <input value={obs} onChange={(e) => setObs(e.target.value)} maxLength={255} placeholder="Ex.: pago no balcão"
                className="h-9 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400" />
            </div>
          </form>
        </Cartao>
      </div>
    </div>

    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white/95 px-6 py-3.5 backdrop-blur">
      <p data-testid="pay-resumo" className="tnum min-w-0 text-[13px] text-slate-600">
        <b className="text-slate-900">{cortesia ? "Cortesia" : brl(v > 0 ? v : 0)}</b> · {metodo} · {meses === 1 ? "1 mês" : meses === 12 ? "1 ano" : `${meses} meses`}
        {nova ? <> · validade → <b style={{ color }}>{dateBR(nova)}</b></> : null}
      </p>
      <div className="ml-auto"><BotaoSalvar testId="pay-submit-button" form="form-lancar" color={color} disabled={!valido} estado={lancar.isPending ? "salvando" : feito ? "ok" : "idle"}
        rotulo={<><Receipt className="size-4" /> Lançar {cortesia ? "cortesia" : brl(v > 0 ? v : 0)}</>} /></div>
    </div>
    </div>
  );
}

/* ───────────────────────────── A ficha ───────────────────────────── */

function Editor({ client, abrirEm }: { client: Client; abrirEm: AbaCliente }) {
  const qc = useQueryClient();
  const meta = SYSTEM_BY_NAME[client.system];
  const [tab, setTab] = useState<AbaCliente>(abrirEm);
  const [foco, setFoco] = useState<Foco>(null);
  const [active, setActive] = useState(client.status !== "cancelado");
  const [internal, setInternal] = useState(client.internal);
  const [status, setStatus] = useState(client.status);
  const lic = useMemo(() => situacaoLicenca(client.valid_until), [client.valid_until]);

  const patch = useMutation({
    mutationFn: (body: ClientUpdate) => apiPatch<Client>(`/clients/${client.id}`, body),
    onSuccess: (c) => {
      void refrescar(qc);
      setStatus(c.status);
      setActive(c.status !== "cancelado");
      setInternal(c.internal);
    },
    onError: (e) => {
      toast.error("Não foi possível atualizar", { description: e instanceof Error ? e.message : undefined });
      setActive(client.status !== "cancelado");
      setInternal(client.internal);
    },
  });

  const toggleActive = () => {
    const next = !active;
    setActive(next);
    patch.mutate({ status: next ? "ativo" : "cancelado" }, { onSuccess: () => toast.success(next ? "Empresa ativada" : "Empresa inativada") });
  };
  const toggleInternal = () => {
    const next = !internal;
    setInternal(next);
    patch.mutate({ internal: next }, { onSuccess: () => toast.success(next ? "Conta interna ligada — sem cobrança" : "Conta interna desligada") });
  };
  const ir = (a: AbaCliente, f: Foco = null) => { setFoco(f); setTab(a); };
  const voltar = () => { setFoco(null); setTab("resumo"); };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="ficha-scroll">
      <div className="relative shrink-0 overflow-hidden px-6 py-4" style={{ background: `linear-gradient(120deg, ${meta.soft} 0%, #ffffff 65%)` }}>
        <div className="pointer-events-none absolute -top-16 right-24 size-44 rounded-full blur-2xl" style={{ backgroundColor: `${meta.color}22` }} />
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-3 pr-8">
          <ClientAvatar logo={client.logo} name={client.name} size={48} />
          <div className="min-w-0 flex-1 basis-60">
            <SheetTitle data-testid="client-sheet-name" className="truncate text-lg leading-tight font-bold text-slate-900">{client.name}</SheetTitle>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <Documento valor={client.document} />
              <SystemPill system={client.system} />
              <StatusBadge status={status} />
              {internal && <span data-testid="internal-badge" className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-indigo-700">Conta interna</span>}
              <SheetDescription className="truncate text-xs text-slate-500">{client.city}</SheetDescription>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="rounded-2xl bg-white/90 px-3 py-1.5 ring-1 ring-slate-200/80">
              <label className="flex items-center justify-between gap-3 py-0.5" title={active ? "Acesso liberado ao sistema" : "Fora das contas e da lista"}>
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"><Power className={cn("size-3.5", active ? "text-emerald-600" : "text-slate-400")} />{active ? "Ativa" : "Inativa"}</span>
                <Toggle on={active} onChange={toggleActive} color="#10b981" testId="toggle-active" disabled={patch.isPending} />
              </label>
              <label className="flex items-center justify-between gap-3 py-0.5" title="Uso próprio, sem cobrança">
                <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"><Building className={cn("size-3.5", internal ? "text-indigo-600" : "text-slate-400")} />Conta interna</span>
                <Toggle on={internal} onChange={toggleInternal} color="#6366f1" testId="toggle-internal" disabled={patch.isPending} />
              </label>
            </div>
            <div data-testid="license-chip" className={cn("hidden shrink-0 rounded-2xl px-3.5 py-2 text-right ring-1 sm:block", lic.tom === "ruim" ? "bg-red-50 ring-red-200" : lic.tom === "aviso" ? "bg-amber-50 ring-amber-200" : "bg-white/80 ring-slate-200")}>
              <p className="text-[11px] text-slate-500">Licença até</p>
              <p className={cn("tnum text-base font-bold", lic.tom === "ruim" ? "text-red-600" : "text-slate-900")}>{dateBR(client.valid_until)}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="sticky top-0 z-20 flex shrink-0 gap-1 overflow-x-auto border-y border-slate-100 bg-white px-4 py-2 [scrollbar-width:none]">
        {([
          { v: "resumo", label: "Resumo", icon: LayoutDashboard },
          { v: "assinatura", label: "Licença", icon: Sparkles },
          { v: "pagamento", label: "Pagamento", icon: Receipt },
        ] as const).map((t) => (
          <button key={t.v} data-testid={`edit-tab-${t.v}`} onClick={() => ir(t.v)}
            className={cn("flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-[background-color,color] duration-150",
              tab === t.v ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800")}>
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-1 flex-col">
        {tab === "resumo" ? <Resumo client={client} color={meta.color} ir={ir} />
          : tab === "assinatura" ? <SubscriptionTab client={client} color={meta.color} onSaved={voltar} />
          : <PagamentoTab client={client} color={meta.color} foco={foco} onSaved={voltar} />}
      </div>
    </div>
  );
}

/** A ficha do cliente: um painel que abre pela direita (a lista continua ao lado) com tudo num lugar só. */
export default function EditSubscriptionDialog({ client, onClose, abrirEm = "resumo" }: { client: Client | null; onClose: () => void; abrirEm?: AbaCliente }) {
  return (
    <Sheet open={client !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <SheetContent data-testid="edit-subscription-dialog" className="w-full gap-0 overflow-hidden p-0 data-[side=right]:sm:max-w-[1040px]">
        {client && <Editor key={`${client.id}:${abrirEm}`} client={client} abrirEm={abrirEm} />}
      </SheetContent>
    </Sheet>
  );
}
