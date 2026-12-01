import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, Check, Minus, Plus, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { apiPatch } from "@/lib/api";
import { brl, PLANS, SYSTEM_BY_NAME } from "@/lib/systems";
import { useAccountants, useReps } from "@/lib/lookups";
import { StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import type { Client, ClientStatus, ClientUpdate } from "@/lib/types";

const STATUS_OPTS: { v: ClientStatus; label: string; dot: string; on: string }[] = [
  { v: "ativo", label: "Ativo", dot: "bg-emerald-500", on: "bg-emerald-50 text-emerald-700 ring-emerald-300" },
  { v: "atrasado", label: "Em atraso", dot: "bg-red-500", on: "bg-red-50 text-red-700 ring-red-300" },
  { v: "cancelado", label: "Cancelado", dot: "bg-slate-400", on: "bg-slate-100 text-slate-700 ring-slate-300" },
];
const DAYS = [1, 5, 10, 15, 20, 25];
const NONE = "__none__";
const fmtInput = (v: number) => v.toFixed(2).replace(".", ",");
const parseBRL = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</p>
        {aside}
      </div>
      {children}
    </div>
  );
}

function EditForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const qc = useQueryClient();
  const meta = SYSTEM_BY_NAME[client.system];
  const reps = useReps();
  const accs = useAccountants();
  const [plan, setPlan] = useState(client.plan);
  const [amount, setAmount] = useState(fmtInput(client.amount));
  const [day, setDay] = useState(client.due_day);
  const [status, setStatus] = useState<ClientStatus>(client.status);
  const [repId, setRepId] = useState(client.rep_id ?? NONE);
  const [accId, setAccId] = useState(client.accountant_id ?? NONE);

  const parsed = parseBRL(amount);
  const valid = parsed > 0 && day >= 1 && day <= 31;
  const diff = valid ? parsed - client.amount : 0;
  const plans = PLANS[client.system];

  const save = useMutation({
    mutationFn: (body: ClientUpdate) => apiPatch<Client>(`/clients/${client.id}`, body),
    onSuccess: (c) => {
      qc.invalidateQueries();
      toast.success("Assinatura atualizada", { description: `${c.name}: ${brl(c.amount)} · vence todo dia ${c.due_day}` });
      onDone();
    },
    onError: () => toast.error("Não foi possível salvar as alterações"),
  });

  const bump = (pctv: number) => setAmount(fmtInput(Math.max(0.01, Math.round(parsed * (1 + pctv / 100) * 100) / 100)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        save.mutate({ plan, amount: parsed, due_day: day, status, rep_id: repId === NONE ? "" : repId, accountant_id: accId === NONE ? "" : accId });
      }}
    >
      <div className="max-h-[62vh] space-y-6 overflow-y-auto px-6 py-5">
        <Section title="Plano">
          <div className="grid grid-cols-3 gap-2">
            {plans.map((p) => {
              const on = plan === p.name;
              return (
                <button
                  type="button"
                  key={p.name}
                  data-testid={`edit-plan-${p.name}`}
                  onClick={() => { setPlan(p.name); setAmount(fmtInput(p.amount)); }}
                  className={cn(
                    "relative rounded-2xl border p-3 text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5",
                    on ? "border-transparent bg-white" : "border-slate-200 bg-slate-50/60 hover:border-slate-300",
                  )}
                  style={on ? { boxShadow: `0 0 0 2px ${meta.color}, 0 10px 24px -14px ${meta.color}` } : undefined}
                >
                  {on && (
                    <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full text-white" style={{ backgroundColor: meta.color }}>
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  )}
                  <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                  <p className="tnum mt-0.5 text-xs text-slate-500">{brl(p.amount)}/mês</p>
                </button>
              );
            })}
          </div>
          {!plans.some((p) => p.name === plan) && <p className="mt-2 text-xs text-slate-500">Plano atual personalizado: <b>{plan}</b></p>}
        </Section>

        <Section
          title="Valor mensal"
          aside={
            <div className="flex gap-1">
              {[-10, -5, 5, 10].map((v) => (
                <button type="button" key={v} data-testid={`edit-bump-${v}`} onClick={() => bump(v)}
                  className="flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 transition-colors duration-150 hover:bg-slate-200">
                  {v > 0 ? <Plus className="size-3" /> : <Minus className="size-3" />}{Math.abs(v)}%
                </button>
              ))}
            </div>
          }
        >
          <label className="flex h-14 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 transition-[border-color,box-shadow] duration-150 focus-within:border-slate-400 focus-within:shadow-[0_0_0_4px_rgba(148,163,184,0.18)]">
            <span className="text-lg font-semibold text-slate-400">R$</span>
            <input
              data-testid="edit-amount-input"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="tnum w-full bg-transparent text-2xl font-bold tracking-tight text-slate-900 outline-none"
            />
            <span className="text-sm text-slate-400">/mês</span>
          </label>
        </Section>

        <Section title="Dia do vencimento">
          <div className="flex flex-wrap items-center gap-2">
            {DAYS.map((d) => (
              <button
                type="button"
                key={d}
                data-testid={`edit-day-${d}`}
                onClick={() => setDay(d)}
                className={cn(
                  "tnum size-11 rounded-xl text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-95",
                  day === d ? "text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
                style={day === d ? { backgroundColor: meta.color } : undefined}
              >
                {d}
              </button>
            ))}
            <span className="mx-1 text-xs text-slate-400">ou</span>
            <input
              data-testid="edit-due-day-input"
              type="number"
              min={1}
              max={31}
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
              className={cn("tnum h-11 w-20 rounded-xl border px-3 text-center text-sm font-semibold outline-none", DAYS.includes(day) ? "border-slate-200 text-slate-500" : "border-transparent text-white")}
              style={DAYS.includes(day) ? undefined : { backgroundColor: meta.color }}
            />
          </div>
        </Section>

        <Section title="Status">
          <div className="grid grid-cols-3 gap-2">
            {STATUS_OPTS.map((o) => (
              <button
                type="button"
                key={o.v}
                data-testid={`edit-status-${o.v}`}
                onClick={() => setStatus(o.v)}
                className={cn(
                  "flex h-10 items-center justify-center gap-2 rounded-xl text-sm font-medium ring-1 transition-[background-color,box-shadow] duration-150",
                  status === o.v ? o.on : "bg-white text-slate-500 ring-slate-200 hover:bg-slate-50",
                )}
              >
                <span className={cn("size-2 rounded-full", o.dot)} /> {o.label}
              </button>
            ))}
          </div>
        </Section>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Section title="Representante">
            <Select value={repId} onValueChange={(v: string) => setRepId(v)}>
              <SelectTrigger data-testid="edit-rep-select" className="h-11 w-full rounded-xl">
                <SelectValue>{(v) => (v === NONE ? "Sem representante" : (reps.byId[v as string]?.name ?? "—"))}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sem representante</SelectItem>
                {reps.list.map((r) => <SelectItem key={r.id} value={r.id}>{r.name} · {r.region}</SelectItem>)}
              </SelectContent>
            </Select>
          </Section>
          <Section title="Contador">
            <Select value={accId} onValueChange={(v: string) => setAccId(v)}>
              <SelectTrigger data-testid="edit-accountant-select" className="h-11 w-full rounded-xl">
                <SelectValue>{(v) => (v === NONE ? "Sem contador" : (accs.byId[v as string]?.name ?? "—"))}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sem contador</SelectItem>
                {accs.list.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Section>
        </div>
      </div>

      <div className="border-t border-slate-100 bg-slate-50/80 px-6 py-4">
        <div data-testid="edit-impact" className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200/70">
          <div className="flex items-center gap-3 text-sm">
            <span className="tnum text-slate-400 line-through decoration-slate-300">{brl(client.amount)}</span>
            <ArrowRight className="size-4 text-slate-400" />
            <span className="tnum text-lg font-bold text-slate-900">{valid ? brl(parsed) : "—"}</span>
          </div>
          <span
            className={cn(
              "tnum flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
              diff > 0 ? "bg-emerald-50 text-emerald-700" : diff < 0 ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500",
            )}
          >
            <Sparkles className="size-3.5" />
            {diff > 0 ? "+" : ""}{brl(diff)} MRR · {diff > 0 ? "+" : ""}{brl(diff * 12)}/ano
          </span>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" data-testid="edit-cancel-button" onClick={onDone}>Cancelar</Button>
          <Button
            type="submit"
            data-testid="edit-save-button"
            disabled={!valid || save.isPending}
            className="h-10 rounded-xl px-5 text-white shadow-md transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98]"
            style={{ backgroundColor: meta.color }}
          >
            {save.isPending ? "Salvando…" : "Salvar alterações"}
          </Button>
        </div>
      </div>
    </form>
  );
}

export default function EditSubscriptionDialog({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const meta = client ? SYSTEM_BY_NAME[client.system] : null;
  return (
    <Dialog open={client !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent data-testid="edit-subscription-dialog" className="gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-xl">
        {client && meta && (
          <>
            <div className="relative overflow-hidden px-6 pt-6 pb-5" style={{ background: `linear-gradient(135deg, ${meta.soft} 0%, #ffffff 75%)` }}>
              <div className="pointer-events-none absolute -top-16 -right-10 size-44 rounded-full blur-2xl" style={{ backgroundColor: `${meta.color}22` }} />
              <div className="relative flex items-center gap-4">
                <ClientAvatar name={client.name} size={56} />
                <div className="min-w-0">
                  <DialogTitle className="truncate text-xl font-semibold text-slate-900">{client.name}</DialogTitle>
                  <DialogDescription className="mt-0.5 text-xs text-slate-500">{client.document} · {client.city}</DialogDescription>
                  <div className="mt-2 flex items-center gap-2"><SystemPill system={client.system} /><StatusBadge status={client.status} /></div>
                </div>
              </div>
            </div>
            <EditForm key={client.id} client={client} onDone={onClose} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
