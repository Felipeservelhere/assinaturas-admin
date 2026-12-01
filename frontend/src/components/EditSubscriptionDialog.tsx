import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiPatch } from "@/lib/api";
import { brl, PLANS } from "@/lib/systems";
import { SystemPill } from "@/components/cs";
import type { Client, ClientStatus, ClientUpdate } from "@/lib/types";

const STATUS_LABEL: Record<ClientStatus, string> = { ativo: "Ativo", atrasado: "Em atraso", cancelado: "Cancelado" };

function EditForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const qc = useQueryClient();
  const [plan, setPlan] = useState(client.plan);
  const [amount, setAmount] = useState(client.amount.toFixed(2).replace(".", ","));
  const [dueDay, setDueDay] = useState(String(client.due_day));
  const [status, setStatus] = useState<ClientStatus>(client.status);

  const parsed = Number(amount.replace(/\./g, "").replace(",", "."));
  const day = Number(dueDay);
  const valid = parsed > 0 && day >= 1 && day <= 31 && plan.trim().length > 0;
  const diff = valid ? parsed - client.amount : 0;

  const save = useMutation({
    mutationFn: (body: ClientUpdate) => apiPatch<Client>(`/clients/${client.id}`, body),
    onSuccess: (c) => {
      qc.invalidateQueries();
      toast.success("Assinatura atualizada", { description: `${c.name}: ${brl(c.amount)} · vence todo dia ${c.due_day}` });
      onDone();
    },
    onError: () => toast.error("Não foi possível salvar as alterações"),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        save.mutate({ plan: plan.trim(), amount: parsed, due_day: day, status });
      }}
      className="space-y-4"
    >
      <div className="space-y-1.5">
        <Label>Plano</Label>
        <Select value={plan} onValueChange={(v: string) => {
          setPlan(v);
          const p = PLANS[client.system].find((x) => x.name === v);
          if (p) setAmount(p.amount.toFixed(2).replace(".", ","));
        }}>
          <SelectTrigger data-testid="edit-plan-select" className="w-full">
            <SelectValue>{(v) => v as string}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Array.from(new Set([client.plan, ...PLANS[client.system].map((p) => p.name)])).map((p) => (
              <SelectItem key={p} value={p}>{p}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="edit-amount">Valor mensal (R$)</Label>
          <Input id="edit-amount" data-testid="edit-amount-input" inputMode="decimal" className="tnum" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-due">Dia do vencimento</Label>
          <Input id="edit-due" data-testid="edit-due-day-input" type="number" min={1} max={31} className="tnum" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Status da assinatura</Label>
        <Select value={status} onValueChange={(v: string) => setStatus(v as ClientStatus)}>
          <SelectTrigger data-testid="edit-status-select" className="w-full">
            <SelectValue>{(v) => STATUS_LABEL[v as ClientStatus]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(STATUS_LABEL) as ClientStatus[]).map((s) => (
              <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div data-testid="edit-impact" className="rounded-lg border bg-muted/50 px-4 py-3 text-sm">
        <div className="flex justify-between"><span className="text-muted-foreground">Valor atual</span><span className="tnum">{brl(client.amount)}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Novo valor</span><span className="tnum font-semibold">{valid ? brl(parsed) : "—"}</span></div>
        <div className="mt-1 flex justify-between border-t pt-1">
          <span className="text-muted-foreground">Impacto no MRR</span>
          <span className={`tnum font-semibold ${diff > 0 ? "text-emerald-700" : diff < 0 ? "text-red-700" : ""}`}>
            {diff > 0 ? "+" : ""}{brl(diff)}
          </span>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" data-testid="edit-cancel-button" onClick={onDone}>Cancelar</Button>
        <Button type="submit" data-testid="edit-save-button" disabled={!valid || save.isPending}>
          {save.isPending ? "Salvando…" : "Salvar alterações"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function EditSubscriptionDialog({ client, onClose }: { client: Client | null; onClose: () => void }) {
  return (
    <Dialog open={client !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent data-testid="edit-subscription-dialog" className="sm:max-w-md">
        {client && (
          <>
            <DialogHeader>
              <div className="mb-1"><SystemPill system={client.system} /></div>
              <DialogTitle>Ajustar assinatura</DialogTitle>
              <DialogDescription>{client.name} · {client.document}</DialogDescription>
            </DialogHeader>
            <EditForm key={client.id} client={client} onDone={onClose} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
