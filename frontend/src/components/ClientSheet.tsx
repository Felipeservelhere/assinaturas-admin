import { useQuery } from "@tanstack/react-query";
import { Pencil, Mail, Phone, MapPin, CalendarDays, Briefcase, Calculator } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { brl, dateBR, SYSTEM_BY_NAME } from "@/lib/systems";
import { StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import { useAccountants, useReps } from "@/lib/lookups";
import type { Client, Payment } from "@/lib/types";

export default function ClientSheet({
  client,
  onClose,
  onEdit,
}: {
  client: Client | null;
  onClose: () => void;
  onEdit: (c: Client) => void;
}) {
  const { data: payments, isLoading, isError } = useQuery({
    queryKey: ["client-payments", client?.id],
    queryFn: () => apiGet<Payment[]>(`/clients/${client!.id}/payments`),
    enabled: client !== null,
  });
  const color = client ? SYSTEM_BY_NAME[client.system].color : undefined;
  const reps = useReps();
  const accs = useAccountants();
  const paidTotal = (payments ?? []).filter((p) => p.status === "pago").reduce((a, p) => a + p.amount, 0);

  return (
    <Sheet open={client !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <SheetContent data-testid="client-sheet" className="w-full overflow-y-auto sm:max-w-lg">
        {client && (
          <>
            <div className="h-1.5 w-full" style={{ backgroundColor: color }} />
            <SheetHeader>
              <div className="flex items-center gap-2"><SystemPill system={client.system} /><StatusBadge status={client.status} /></div>
              <div className="flex items-center gap-3">
                <ClientAvatar logo={client.logo} name={client.name} size={48} />
                <SheetTitle data-testid="client-sheet-name" className="text-xl">{client.name}</SheetTitle>
              </div>
              <SheetDescription>{client.document} · cliente desde {dateBR(client.created_at)}</SheetDescription>
            </SheetHeader>
            <div className="space-y-6 px-4 pb-8">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground uppercase">Plano</p>
                  <p className="mt-0.5 font-semibold">{client.plan}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground uppercase">Mensalidade</p>
                  <p data-testid="client-sheet-amount" className="tnum mt-0.5 font-semibold">{brl(client.amount)}</p>
                </div>
                <div className="rounded-lg border p-3">
                  <p className="text-[11px] text-muted-foreground uppercase">Vencimento</p>
                  <p data-testid="client-sheet-due-day" className="mt-0.5 font-semibold">Dia {client.due_day}</p>
                </div>
              </div>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li className="flex items-center gap-2"><Mail className="size-4" />{client.email || "—"}</li>
                <li className="flex items-center gap-2"><Phone className="size-4" />{client.phone || "—"}</li>
                <li className="flex items-center gap-2"><MapPin className="size-4" />{client.city || "—"}</li>
                <li className="flex items-center gap-2"><CalendarDays className="size-4" />Pagamento via {client.method}</li>
                <li data-testid="client-sheet-rep" className="flex items-center gap-2"><Briefcase className="size-4" />Representante: <b className="text-slate-700">{client.rep_id ? (reps.byId[client.rep_id]?.name ?? "—") : "—"}</b></li>
                <li data-testid="client-sheet-accountant" className="flex items-center gap-2"><Calculator className="size-4" />Contador: <b className="text-slate-700">{client.accountant_id ? (accs.byId[client.accountant_id]?.name ?? "—") : "—"}</b></li>
              </ul>
              <Button data-testid="client-sheet-edit-button" className="w-full" onClick={() => onEdit(client)}>
                <Pencil className="size-4" /> Ajustar valor / vencimento
              </Button>
              <div>
                <div className="mb-2 flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold">Histórico de cobranças</h3>
                  <span className="tnum text-xs text-muted-foreground">Total pago {brl(paidTotal)}</span>
                </div>
                <div className="divide-y rounded-lg border">
                  {isLoading && <p className="p-4 text-sm text-muted-foreground">Carregando…</p>}
                  {isError && <p className="p-4 text-sm text-muted-foreground">Histórico indisponível no momento.</p>}
                  {!isError && payments?.length === 0 && <p className="p-4 text-sm text-muted-foreground">Nenhuma cobrança.</p>}
                  {!isError && payments?.map((p) => (
                    <div key={p.id} data-testid={`client-payment-row-${p.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                      <div>
                        <p className="font-medium">Ref. {p.reference.slice(5)}/{p.reference.slice(0, 4)}</p>
                        <p className="text-xs text-muted-foreground">Vence {dateBR(p.due_date)}{p.paid_at ? ` · pago ${dateBR(p.paid_at)}` : ""}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="tnum font-medium">{brl(p.amount)}</span>
                        <StatusBadge status={p.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
