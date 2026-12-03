import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, FileText, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { apiGet, apiPost } from "@/lib/api";
import { brl, dateBR, useSystemScope } from "@/lib/systems";
import { EmptyRow, PageHeader, SystemPill } from "@/components/cs";
import ExportMenu from "@/components/ExportMenu";
import { ClientAvatar } from "@/components/ClientAvatar";
import type { Payment, PaymentOrigin } from "@/lib/types";

const ORIGENS: { v: "todos" | PaymentOrigin; l: string }[] = [
  { v: "todos", l: "Todos" }, { v: "pix_auto", l: "Pix automático" }, { v: "boleto_auto", l: "Boleto automático" },
  { v: "manual", l: "Lançado à mão" }, { v: "mercado_pago", l: "Mercado Pago" },
];
const SELO: Record<PaymentOrigin, { l: string; cls: string }> = {
  pix_auto: { l: "Pix automático", cls: "bg-emerald-50 text-emerald-700" },
  boleto_auto: { l: "Automático · Boleto", cls: "bg-violet-50 text-violet-700" },
  manual: { l: "Manual", cls: "bg-amber-50 text-amber-700" },
  mercado_pago: { l: "Mercado Pago", cls: "bg-sky-50 text-sky-700" },
};

/** Pagamentos RECEBIDOS (o que entrou), do mais recente. Só os lançados à mão podem ser cancelados. */
export default function Payments() {
  const [scope] = useSystemScope();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [origem, setOrigem] = useState<"todos" | PaymentOrigin>("todos");
  const [cancelando, setCancelando] = useState<Payment | null>(null);

  const params = new URLSearchParams();
  if (scope) params.set("system", scope);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();

  const { data, isError, error, isLoading } = useQuery({
    queryKey: ["payments", qs],
    queryFn: () => apiGet<Payment[]>(`/payments${qs ? `?${qs}` : ""}`),
  });
  const todos = useMemo(() => (isError ? [] : (data ?? [])), [data, isError]);
  const rows = origem === "todos" ? todos : todos.filter((p) => p.origin === origem);
  const contagem = (o: "todos" | PaymentOrigin) => (o === "todos" ? todos.length : todos.filter((p) => p.origin === o).length);
  const bruto = rows.reduce((a, p) => a + p.amount, 0);
  const liquido = rows.reduce((a, p) => a + (p.net_amount ?? p.amount), 0);

  const cancelar = useMutation({
    mutationFn: (p: Payment) => apiPost<{ ok: true }>(`/payments/${encodeURIComponent(p.id)}/cancel`),
    onSuccess: (_r, p) => {
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "sessao" });
      setCancelando(null);
      toast.success("Pagamento cancelado", { description: `${p.client_name} · ${brl(p.amount)} saiu das contas` });
    },
    onError: (e) => toast.error("Não foi possível cancelar", { description: e instanceof Error ? e.message : undefined }),
  });

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title={scope ? `Pagamentos · ${scope}` : "Pagamentos recebidos"}
        subtitle="O que entrou: Pix automático, boleto automático, Mercado Pago e lançamentos à mão."
        actions={<ExportMenu system={scope} datasets={["pagamentos"]} />}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { k: "bruto", label: "Recebido", v: brl(bruto), cls: "text-emerald-700" },
          { k: "qtd", label: "Pagamentos", v: String(rows.length), cls: "text-slate-900" },
          // só o Mercado Pago tem taxa: o líquido aparece apenas quando é diferente
          bruto - liquido > 0.004
            ? { k: "taxas", label: "Taxas (Mercado Pago)", v: brl(bruto - liquido), cls: "text-slate-500" }
            : { k: "ticket", label: "Ticket médio", v: rows.length ? brl(bruto / rows.length) : "—", cls: "text-slate-900" },
        ].map((x) => (
          <div key={x.k} data-testid={`payments-total-${x.k}`} className="rounded-3xl border border-slate-200/80 bg-white px-5 py-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{x.label}</p>
            <p className={`tnum mt-1 text-xl font-semibold ${x.cls}`}>{isLoading ? "…" : x.v}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input data-testid="payments-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente…" className="h-9 pl-9" />
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100/90 p-0.5">
          {ORIGENS.map((o) => (
            <button key={o.v} data-testid={`payments-origem-${o.v}`} onClick={() => setOrigem(o.v)}
              className={cn("flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-150",
                origem === o.v ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-900")}>
              {o.l}<span className="tnum text-[11px] text-slate-400">{contagem(o.v)}</span>
            </button>
          ))}
        </div>
      </div>

      {isError && (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          {error instanceof Error ? error.message : "Não foi possível carregar os pagamentos."}
        </p>
      )}

      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr className="h-10 text-left">
                <th className="px-5 font-medium">Cliente</th>
                <th className="px-3 font-medium">Sistema</th>
                <th className="px-3 font-medium">Pago em</th>
                <th className="px-3 font-medium">Como entrou</th>
                <th className="px-3 text-right font-medium">Valor</th>
                <th className="px-5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading && <EmptyRow cols={6} text="Carregando pagamentos…" />}
              {!isLoading && rows.length === 0 && <EmptyRow cols={6} text="Nenhum pagamento encontrado." />}
              {rows.map((p) => {
                const podeCancelar = p.origin === "manual" && !!p.manual_id;
                return (
                  <tr key={p.id} data-testid={`payment-row-${p.id}`} className="h-12 transition-colors hover:bg-slate-50">
                    <td className="px-5 py-2">
                      <span className="flex items-center gap-3">
                        <ClientAvatar logo={p.logo} name={p.client_name} size={34} />
                        <span className="font-medium">{p.client_name}{p.posted_by && <span className="block text-xs font-normal text-muted-foreground">por {p.posted_by}</span>}</span>
                      </span>
                    </td>
                    <td className="px-3"><SystemPill system={p.system} /></td>
                    <td className="tnum px-3 whitespace-nowrap text-slate-600">{dateBR(p.paid_at)}</td>
                    <td className="px-3">
                      <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", SELO[p.origin].cls)}>
                        {SELO[p.origin].l}{p.origin === "manual" ? ` · ${p.method}` : ""}
                      </span>
                    </td>
                    <td className="tnum px-3 text-right whitespace-nowrap">
                      <span className="font-semibold">{brl(p.amount)}</span>
                      {p.net_amount != null && p.amount - p.net_amount > 0.004 && <span className="block text-[11px] text-slate-500">líquido {brl(p.net_amount)}</span>}
                    </td>
                    <td className="px-5">
                      <div className="flex justify-end gap-1.5">
                        {p.receipt && (
                          <a href={p.receipt} target="_blank" rel="noreferrer" title="Comprovante" className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
                            <FileText className="size-4" />
                          </a>
                        )}
                        {podeCancelar ? (
                          <Button size="sm" variant="outline" data-testid={`payment-cancel-${p.id}`} onClick={() => setCancelando(p)}
                            className="text-red-700 hover:bg-red-50 hover:text-red-800">
                            <Ban className="size-3.5" /> Cancelar
                          </Button>
                        ) : (
                          <span className="self-center text-[11px] text-slate-400" title="Pagamento automático não se cancela por aqui">automático</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={cancelando !== null} onOpenChange={(o: boolean) => !o && !cancelar.isPending && setCancelando(null)}>
        <DialogContent data-testid="cancel-dialog" className="rounded-3xl sm:max-w-[440px]">
          <DialogTitle className="text-lg font-semibold">Cancelar este pagamento?</DialogTitle>
          {cancelando && (
            <DialogDescription className="space-y-2 text-sm text-slate-600">
              <span className="block"><b className="text-slate-900">{cancelando.client_name}</b> · {brl(cancelando.amount)} · {cancelando.method} · {dateBR(cancelando.paid_at)}</span>
              <span className="block">Ele não é apagado: só sai das contas e dos relatórios, e fica registrado no histórico quem cancelou. A validade da licença não muda.</span>
            </DialogDescription>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCancelando(null)} disabled={cancelar.isPending}>Voltar</Button>
            <Button data-testid="cancel-confirm" onClick={() => cancelando && cancelar.mutate(cancelando)} disabled={cancelar.isPending}
              className="bg-red-600 text-white hover:bg-red-700">
              {cancelar.isPending ? "Cancelando…" : "Cancelar pagamento"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
