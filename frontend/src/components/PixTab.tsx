import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Check, Clock, Copy, Loader2, QrCode, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { brl, dateBR } from "@/lib/systems";
import { phpGet, phpPost } from "@/lib/csadmin";
import { descartar } from "@/lib/adapter";
import type { Client } from "@/lib/types";

/** O que o painel devolve (api/cobranca-pix-painel.php). */
interface Cobranca { id: string; status: string; valor: number; copia_e_cola?: string; expira_em?: string }
interface Situacao { status: "pendente" | "paga" | "expirada" | "cancelada"; valor_pago?: number | null; pago_em?: string | null; creditado: boolean; validade_nova: string | null; erro_credito: string | null }

const MESES = [1, 6, 12] as const; // o que a central Pix aceita
const fmt = (v: number) => v.toFixed(2).replace(".", ",");
const ler = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));

/** Validade que vai ficar, pela mesma regra do painel (igual ao boleto, em meses). */
function previsao(validade: string | null, meses: number): string | null {
  if (!validade) return null;
  const hoje = new Date().toISOString().slice(0, 10);
  const base = validade > hoje ? validade : hoje;
  const [y, m, d] = base.split("-").map(Number);
  const t = y * 12 + (m - 1) + meses;
  const ny = Math.floor(t / 12), nm = (t % 12) + 1;
  const ult = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, ult)).padStart(2, "0")}`;
}

function useContagem(ate?: string) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => { const i = window.setInterval(() => setAgora(Date.now()), 1000); return () => window.clearInterval(i); }, []);
  if (!ate) return null;
  const s = Math.max(0, Math.floor((Date.parse(ate) - agora) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Gera o Pix (QR Code + copia e cola) da mensalidade. Quando o cliente paga, o painel lança o pagamento,
 * estende a validade e reativa a empresa sozinho — esta tela só acompanha e comemora.
 */
export default function PixTab({ client, color, onDone, compacto = false }: { client: Client; color: string; onDone: () => void; compacto?: boolean }) {
  const qc = useQueryClient();
  const [sistema, empresaId] = client.id.split(":");
  const [meses, setMeses] = useState<number>(1);
  const [valor, setValor] = useState(fmt(client.amount || 0));
  const [mexeuValor, setMexeuValor] = useState(false);
  const [cob, setCob] = useState<Cobranca | null>(null);
  const [qr, setQr] = useState<string>("");
  const [copiado, setCopiado] = useState(false);
  const v = ler(valor);
  const nova = previsao(client.valid_until, meses);

  const escolher = (n: number) => { setMeses(n); if (!mexeuValor) setValor(fmt((client.amount || 0) * n)); };

  const gerar = useMutation({
    mutationFn: () => phpPost<Cobranca & { ok: true }>("cobranca-pix-painel.php", { acao: "criar", sistema, empresa_id: Number(empresaId), meses, valor: v }),
    onSuccess: (c) => setCob(c),
    onError: (e) => toast.error("Não foi possível gerar o Pix", { description: e instanceof Error ? e.message : undefined }),
  });

  useEffect(() => {
    if (!cob?.copia_e_cola) return;
    void QRCode.toDataURL(cob.copia_e_cola, { margin: 1, width: 560, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } }).then(setQr);
  }, [cob?.copia_e_cola]);

  // acompanha o pagamento a cada 4 s enquanto está pendente (o painel consulta o banco no máx. a cada 8 s)
  const sit = useQuery({
    queryKey: ["pix-painel", cob?.id],
    enabled: !!cob,
    queryFn: () => phpGet<Situacao & { ok: true }>("cobranca-pix-painel.php", { id: cob!.id }),
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "pendente" && (q.state.data.status !== "paga" || q.state.data.creditado) ? false : 4000),
    placeholderData: undefined,
  });
  const s = sit.data;
  const pago = s?.status === "paga";
  const contagem = useContagem(cob?.expira_em);

  const avisou = useRef(false);
  useEffect(() => {
    if (pago && !avisou.current) {
      avisou.current = true;
      toast.success("Pix recebido!", { description: `${client.name} · ${brl(s?.valor_pago ?? cob?.valor ?? 0)}`, duration: 6000 });
    }
  }, [pago, client.name, s?.valor_pago, cob?.valor]);
  useEffect(() => {
    if (pago && s?.creditado) {
      descartar("empresas", "pagamentos", "financeiro");
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "sessao" });
    }
  }, [pago, s?.creditado, qc]);

  const copiar = async () => {
    if (!cob?.copia_e_cola) return;
    await navigator.clipboard.writeText(cob.copia_e_cola);
    setCopiado(true);
    window.setTimeout(() => setCopiado(false), 1800);
  };

  const resumo = useMemo(() => `${meses} ${meses === 1 ? "mês" : "meses"} · ${brl(v > 0 ? v : 0)}`, [meses, v]);

  // ---------- QR gerado (fica na tela enquanto espera e depois de pago, com o aviso) ----------
  if (cob) {
    const acabou = !pago && (s?.status === "expirada" || s?.status === "cancelada" || contagem === "0:00");
    return (
      <div data-testid={pago ? "pix-pago" : "pix-qr-bloco"} className={cn("grid grid-cols-1 gap-4", compacto ? "sm:grid-cols-[184px_1fr] sm:items-start" : "px-6 py-5 md:grid-cols-[260px_1fr] md:gap-6")}>
        <div className={cn("relative mx-auto grid place-items-center overflow-hidden rounded-2xl bg-white p-3 ring-1 transition-[box-shadow,opacity]", compacto ? "size-[184px] p-2" : "size-[260px]",
          pago ? "ring-2 ring-emerald-400" : "ring-slate-200", acabou && "opacity-30")}>
          {qr ? <img data-testid="pix-qr" src={qr} alt="QR Code do Pix" className={cn("size-full transition-[filter,opacity] duration-300", pago && "opacity-25 blur-[1px]")} /> : <Loader2 className="size-6 animate-spin text-slate-400" />}
          {pago && (
            <span className="absolute inset-0 grid place-items-center">
              <span className="relative grid size-24 place-items-center">
                <span className="salvo-onda absolute inset-0 rounded-full" style={{ backgroundColor: "#10b98133" }} />
                <span className="salvo-circulo grid size-20 place-items-center rounded-full bg-emerald-500 text-white shadow-lg">
                  <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path className="salvo-check" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                </span>
              </span>
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className={cn(!compacto && "text-center md:text-left")}>
            <p className="text-sm text-slate-500">Cobrança Pix · {resumo}</p>
            <p className="tnum text-2xl font-bold text-slate-900">{brl(pago ? (s?.valor_pago ?? cob.valor) : cob.valor)}</p>
          </div>
          {pago ? (
            <div data-testid="pix-aviso-pago" className="salvo-texto rounded-xl bg-emerald-50 px-3.5 py-2.5 ring-1 ring-emerald-200">
              <p className="flex items-center gap-2 text-[15px] font-bold text-emerald-800"><Check className="size-4" strokeWidth={3} /> Pix recebido!</p>
              {s?.creditado ? (
                <p className="mt-0.5 text-sm text-emerald-800/90">Acesso liberado{s.validade_nova ? <> até <b className="tnum">{dateBR(s.validade_nova)}</b></> : ""}.</p>
              ) : (
                <p className="mt-0.5 text-sm text-amber-700">O pagamento entrou. A liberação está sendo concluída{s?.erro_credito ? ` (${s.erro_credito})` : ""} — o painel tenta de novo sozinho a cada minuto.</p>
              )}
            </div>
          ) : acabou ? (
            <p className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800"><TriangleAlert className="size-4" /> Este Pix {s?.status === "cancelada" ? "foi cancelado pelo banco" : "expirou"}. Gere outro.</p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <span className="relative flex size-2.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" /></span>
              Aguardando o pagamento… <span className="tnum ml-auto flex items-center gap-1 text-slate-400"><Clock className="size-3.5" />expira em {contagem}</span>
            </p>
          )}
          <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <p className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Pix copia e cola</p>
            <p data-testid="pix-copia-cola" className={cn("font-mono text-[11px] break-all text-slate-700", compacto ? "line-clamp-2" : "line-clamp-3")}>{cob.copia_e_cola}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button data-testid="pix-copiar" onClick={copiar} disabled={acabou || pago} className="h-10 rounded-xl px-4 text-white" style={{ backgroundColor: color }}>
              {copiado ? <Check className="size-4" /> : <Copy className="size-4" />} {copiado ? "Copiado!" : "Copiar código"}
            </Button>
            {pago ? (
              <Button data-testid="pix-concluir" variant="outline" className="h-10 rounded-xl" onClick={onDone}>Concluir</Button>
            ) : (
              <Button variant="outline" className="h-10 rounded-xl" onClick={() => { setCob(null); setQr(""); }}>
                <RefreshCw className="size-4" /> Outro valor
              </Button>
            )}
          </div>
          {!pago && <p className="text-[11px] text-slate-500">Mande o QR ou o código para o cliente. Quando ele pagar, esta tela avisa e o acesso é liberado sozinho{nova ? ` (validade passa a ${dateBR(nova)})` : ""}.</p>}
        </div>
      </div>
    );
  }

  // ---------- montar a cobrança ----------
  if (compacto) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); if (v > 0) gerar.mutate(); }} className="space-y-2.5">
        <div className="grid grid-cols-[1fr_1fr] gap-3">
          <div>
            <p className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Valor do Pix</p>
            <label className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 focus-within:border-slate-400">
              <span className="text-sm font-semibold text-slate-400">R$</span>
              <input data-testid="pix-valor" inputMode="decimal" value={valor} onChange={(e) => { setValor(e.target.value); setMexeuValor(true); }} className="tnum w-full bg-transparent text-base font-bold text-slate-900 outline-none" />
            </label>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Período</p>
            <div className="grid grid-cols-3 gap-1.5">
              {MESES.map((n) => (
                <button key={n} type="button" data-testid={`pix-meses-${n}`} onClick={() => escolher(n)}
                  className={cn("h-10 rounded-xl text-xs font-semibold transition-[background-color,color] duration-150", meses === n ? "text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
                  style={meses === n ? { backgroundColor: color } : undefined}>
                  {n === 12 ? "1 ano" : `${n} ${n === 1 ? "mês" : "meses"}`}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="tnum text-[12px] text-slate-600">
          Mensalidade {brl(client.amount || 0)} × {meses} · validade <b>{dateBR(client.valid_until)}</b> → <b style={{ color }}>{nova ? dateBR(nova) : "sem data (não muda)"}</b>
        </p>
        <Button type="submit" data-testid="pix-gerar" disabled={!(v > 0) || gerar.isPending} className="h-10 w-full rounded-xl text-white hover:brightness-110" style={{ backgroundColor: color }}>
          {gerar.isPending ? <Loader2 className="size-4 animate-spin" /> : <QrCode className="size-4" />} {gerar.isPending ? "Gerando…" : `Gerar Pix de ${brl(v > 0 ? v : 0)}`}
        </Button>
        <p className="text-[11px] text-slate-400">Lança como Pix automático e libera o acesso. Igual ao boleto: soma ao vencimento; se já venceu, conta do dia do pagamento.</p>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (v > 0) gerar.mutate(); }} className={cn("grid grid-cols-1 gap-4", !compacto && "px-6 py-5 md:grid-cols-2 md:gap-5")}>
      <div className="space-y-4">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Período</p>
          <div className="grid grid-cols-3 gap-2">
            {MESES.map((n) => (
              <button key={n} type="button" data-testid={`pix-meses-${n}`} onClick={() => escolher(n)}
                className={cn("h-11 rounded-xl text-sm font-semibold transition-[background-color,color] duration-150", meses === n ? "text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}
                style={meses === n ? { backgroundColor: color } : undefined}>
                {n} {n === 1 ? "mês" : "meses"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Valor do Pix</p>
          <label className="flex h-12 items-center gap-2 rounded-xl border border-slate-200 px-4 focus-within:border-slate-400">
            <span className="font-semibold text-slate-400">R$</span>
            <input data-testid="pix-valor" inputMode="decimal" value={valor} onChange={(e) => { setValor(e.target.value); setMexeuValor(true); }} className="tnum w-full bg-transparent text-xl font-bold text-slate-900 outline-none" />
          </label>
          <p className="mt-1 text-[11px] text-slate-500">Mensalidade {brl(client.amount || 0)} × {meses}</p>
        </div>
      </div>
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
        <div className="space-y-2 text-sm">
          <p className="font-semibold text-slate-900">Quando o cliente pagar</p>
          <p className="text-slate-600">O painel lança o pagamento como <b>Pix automático</b>, estende a validade e libera o acesso — sem ninguém precisar fazer nada.</p>
          <p className="tnum text-slate-600">Validade: <b>{dateBR(client.valid_until)}</b> → <b style={{ color }}>{nova ? dateBR(nova) : "sem data (não muda)"}</b></p>
          <p className="text-[11px] text-slate-400">Igual ao boleto: soma ao vencimento atual; se já venceu, conta do dia do pagamento.</p>
        </div>
        <Button type="submit" data-testid="pix-gerar" disabled={!(v > 0) || gerar.isPending} className="h-11 rounded-xl text-white hover:brightness-110" style={{ backgroundColor: color }}>
          {gerar.isPending ? <Loader2 className="size-4 animate-spin" /> : <QrCode className="size-4" />} {gerar.isPending ? "Gerando…" : `Gerar Pix de ${brl(v > 0 ? v : 0)}`}
        </Button>
      </div>
    </form>
  );
}
