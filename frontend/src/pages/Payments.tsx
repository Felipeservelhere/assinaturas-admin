import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, CheckCircle2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiGet, apiPost } from "@/lib/api";
import { brl, dateBR, useSystemScope } from "@/lib/systems";
import { EmptyRow, PageHeader, StatusBadge, SystemPill } from "@/components/cs";
import ExportMenu from "@/components/ExportMenu";
import { ClientAvatar } from "@/components/ClientAvatar";
import type { Payment, ReminderResult } from "@/lib/types";

const STATUS_OPTS: Record<string, string> = { todos: "Todos os status", pago: "Pago", pendente: "Pendente", atrasado: "Em atraso" };
const METHOD_OPTS: Record<string, string> = { todos: "Todas as formas", Pix: "Pix", Boleto: "Boleto", "Cartão": "Cartão" };

export default function Payments() {
  const [scope] = useSystemScope();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("todos");
  const [method, setMethod] = useState("todos");

  const params = new URLSearchParams();
  if (scope) params.set("system", scope);
  if (status !== "todos") params.set("status", status);
  if (method !== "todos") params.set("method", method);
  if (q.trim()) params.set("q", q.trim());
  const qs = params.toString();

  const { data, isError, isLoading } = useQuery({
    queryKey: ["payments", qs],
    queryFn: () => apiGet<Payment[]>(`/payments${qs ? `?${qs}` : ""}`),
  });
  const rows = isError ? [] : (data ?? []);
  const sum = (st: string) => rows.filter((p) => p.status === st).reduce((a, p) => a + p.amount, 0);

  const pay = useMutation({
    mutationFn: (id: string) => apiPost<Payment>(`/payments/${id}/pay`),
    onSuccess: (p) => {
      qc.invalidateQueries();
      toast.success("Pagamento confirmado", { description: `${p.client_name} · ${brl(p.amount)}` });
    },
    onError: () => toast.error("Não foi possível confirmar o pagamento"),
  });
  const remind = useMutation({
    mutationFn: (id: string) => apiPost<ReminderResult>(`/payments/${id}/remind`),
    onSuccess: (r) => toast.success(r.message, { description: "WhatsApp e e-mail (simulado)" }),
  });

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title={scope ? `Cobranças · ${scope}` : "Cobranças & Pagamentos"}
        subtitle="Cobranças recebidas, pendentes e em atraso de todos os assinantes."
        actions={<ExportMenu system={scope} datasets={["pagamentos"]} />}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { k: "pago", label: "Recebido", cls: "text-emerald-700" },
          { k: "pendente", label: "A receber", cls: "text-amber-700" },
          { k: "atrasado", label: "Em atraso", cls: "text-red-700" },
        ].map((x) => (
          <div key={x.k} data-testid={`payments-total-${x.k}`} className="rounded-3xl border border-slate-200/80 bg-white px-5 py-4">
            <p className="text-xs font-medium text-muted-foreground uppercase">{x.label}</p>
            <p className={`tnum mt-1 text-xl font-semibold ${x.cls}`}>{brl(sum(x.k))}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input data-testid="payments-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente…" className="h-9 pl-9" />
        </div>
        <Select value={status} onValueChange={(v: string) => setStatus(v)}>
          <SelectTrigger data-testid="payments-status-filter" className="h-9 w-full md:w-44"><SelectValue>{(v) => STATUS_OPTS[v as string]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(STATUS_OPTS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={method} onValueChange={(v: string) => setMethod(v)}>
          <SelectTrigger data-testid="payments-method-filter" className="h-9 w-full md:w-44"><SelectValue>{(v) => METHOD_OPTS[v as string]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(METHOD_OPTS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr className="h-10 text-left">
                <th className="px-5 font-medium">Cliente</th>
                <th className="px-3 font-medium">Sistema</th>
                <th className="px-3 font-medium">Ref.</th>
                <th className="px-3 font-medium">Vencimento</th>
                <th className="px-3 font-medium">Pago em</th>
                <th className="px-3 font-medium">Forma</th>
                <th className="px-3 font-medium">Status</th>
                <th className="px-3 text-right font-medium">Valor</th>
                <th className="px-5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading && <EmptyRow cols={9} text="Carregando pagamentos…" />}
              {!isLoading && rows.length === 0 && <EmptyRow cols={9} text="Nenhum pagamento encontrado." />}
              {rows.map((p) => (
                <tr key={p.id} data-testid={`payment-row-${p.id}`} className="h-11 transition-colors hover:bg-slate-50">
                  <td className="px-5 py-2">
                    <span className="flex items-center gap-3">
                      <ClientAvatar name={p.client_name} size={34} />
                      <span className="font-medium">{p.client_name}<span className="block text-xs font-normal text-muted-foreground">{p.plan}</span></span>
                    </span>
                  </td>
                  <td className="px-3"><SystemPill system={p.system} /></td>
                  <td className="tnum px-3 text-muted-foreground">{p.reference.slice(5)}/{p.reference.slice(2, 4)}</td>
                  <td className="tnum px-3">{dateBR(p.due_date)}</td>
                  <td className="tnum px-3 text-muted-foreground">{dateBR(p.paid_at)}</td>
                  <td className="px-3 text-muted-foreground">{p.method}</td>
                  <td className="px-3"><StatusBadge status={p.status} /></td>
                  <td className="tnum px-3 text-right font-semibold">{brl(p.amount)}</td>
                  <td className="px-5">
                    {p.status !== "pago" ? (
                      <div className="flex justify-end gap-1.5">
                        <Button size="icon-sm" variant="ghost" title="Enviar lembrete" data-testid={`payment-remind-${p.id}`} onClick={() => remind.mutate(p.id)}>
                          <BellRing className="size-4" />
                        </Button>
                        <Button size="sm" variant="outline" data-testid={`payment-mark-paid-${p.id}`} disabled={pay.isPending} onClick={() => pay.mutate(p.id)}>
                          <CheckCircle2 className="size-3.5" /> Dar baixa
                        </Button>
                      </div>
                    ) : (
                      <span className="block text-right text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
