import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiPost } from "@/lib/api";
import { PLANS, SYSTEMS } from "@/lib/systems";
import { useAccountants, useReps } from "@/lib/lookups";
import type { Client, ClientCreate, PaymentMethod, SystemName } from "@/lib/types";

const NONE = "__none__";

const METHODS: PaymentMethod[] = ["Pix", "Boleto", "Cartão"];

function NewClientForm({ defaultSystem, onDone }: { defaultSystem: SystemName; onDone: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<ClientCreate>({
    name: "", document: "", email: "", phone: "", city: "",
    system: defaultSystem, plan: PLANS[defaultSystem][0].name, amount: PLANS[defaultSystem][0].amount,
    due_day: 10, method: "Pix", rep_id: null, accountant_id: null,
  });
  const reps = useReps();
  const accs = useAccountants();
  const [amountText, setAmountText] = useState(f.amount.toFixed(2).replace(".", ","));
  const set = <K extends keyof ClientCreate>(k: K, v: ClientCreate[K]) => setF((p) => ({ ...p, [k]: v }));

  const amount = Number(amountText.replace(/\./g, "").replace(",", "."));
  const valid = f.name.trim().length >= 2 && amount > 0 && f.due_day >= 1 && f.due_day <= 31;

  const create = useMutation({
    mutationFn: (body: ClientCreate) => apiPost<Client>("/clients", body),
    onSuccess: (c) => {
      qc.invalidateQueries();
      toast.success("Cliente cadastrado", { description: `${c.name} · ${c.system} ${c.plan}` });
      onDone();
    },
    onError: () => toast.error("Verifique os dados do cliente"),
  });

  const pickPlan = (system: SystemName, plan: string) => {
    const p = PLANS[system].find((x) => x.name === plan) ?? PLANS[system][0];
    setF((prev) => ({ ...prev, system, plan: p.name }));
    setAmountText(p.amount.toFixed(2).replace(".", ","));
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) create.mutate({ ...f, name: f.name.trim(), amount });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="nc-name">Razão social / Nome</Label>
        <Input id="nc-name" data-testid="new-client-name-input" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex.: Pizzaria Forno a Lenha" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="nc-doc">CNPJ / CPF</Label>
          <Input id="nc-doc" data-testid="new-client-document-input" value={f.document} onChange={(e) => set("document", e.target.value)} placeholder="00.000.000/0000-00" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="nc-city">Cidade/UF</Label>
          <Input id="nc-city" data-testid="new-client-city-input" value={f.city} onChange={(e) => set("city", e.target.value)} placeholder="São Paulo/SP" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="nc-email">E-mail</Label>
          <Input id="nc-email" data-testid="new-client-email-input" value={f.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="nc-phone">Telefone</Label>
          <Input id="nc-phone" data-testid="new-client-phone-input" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Sistema</Label>
          <Select value={f.system} onValueChange={(v: string) => pickPlan(v as SystemName, "")}>
            <SelectTrigger data-testid="new-client-system-select" className="w-full"><SelectValue>{(v) => v as string}</SelectValue></SelectTrigger>
            <SelectContent>
              {SYSTEMS.map((s) => <SelectItem key={s.name} value={s.name}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Plano</Label>
          <Select value={f.plan} onValueChange={(v: string) => pickPlan(f.system, v)}>
            <SelectTrigger data-testid="new-client-plan-select" className="w-full"><SelectValue>{(v) => v as string}</SelectValue></SelectTrigger>
            <SelectContent>
              {PLANS[f.system].map((p) => <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="nc-amount">Valor (R$)</Label>
          <Input id="nc-amount" data-testid="new-client-amount-input" className="tnum" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="nc-due">Vencimento</Label>
          <Input id="nc-due" data-testid="new-client-due-day-input" type="number" min={1} max={31} value={f.due_day} onChange={(e) => set("due_day", Number(e.target.value))} />
        </div>
        <div className="space-y-1.5">
          <Label>Forma</Label>
          <Select value={f.method} onValueChange={(v: string) => set("method", v as PaymentMethod)}>
            <SelectTrigger data-testid="new-client-method-select" className="w-full"><SelectValue>{(v) => v as string}</SelectValue></SelectTrigger>
            <SelectContent>
              {METHODS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Representante</Label>
          <Select value={f.rep_id ?? NONE} onValueChange={(v: string) => set("rep_id", v === NONE ? null : v)}>
            <SelectTrigger data-testid="new-client-rep-select" className="w-full"><SelectValue>{(v) => (v === NONE ? "Sem representante" : (reps.byId[v as string]?.name ?? "—"))}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Sem representante</SelectItem>
              {reps.list.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Contador</Label>
          <Select value={f.accountant_id ?? NONE} onValueChange={(v: string) => set("accountant_id", v === NONE ? null : v)}>
            <SelectTrigger data-testid="new-client-accountant-select" className="w-full"><SelectValue>{(v) => (v === NONE ? "Sem contador" : (accs.byId[v as string]?.name ?? "—"))}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Sem contador</SelectItem>
              {accs.list.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" data-testid="new-client-cancel-button" onClick={onDone}>Cancelar</Button>
        <Button type="submit" data-testid="new-client-submit-button" disabled={!valid || create.isPending}>
          {create.isPending ? "Salvando…" : "Cadastrar cliente"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function NewClientDialog({
  open,
  onOpenChange,
  defaultSystem,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultSystem: SystemName | null;
}) {
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <DialogContent data-testid="new-client-dialog" className="rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo cliente</DialogTitle>
          <DialogDescription>Cadastre o assinante e defina plano, valor e vencimento.</DialogDescription>
        </DialogHeader>
        {open && <NewClientForm defaultSystem={defaultSystem ?? "CSGourmet"} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
