import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, BadgeCheck, Building, CalendarCheck2, Check, CreditCard, Minus, Plus, Power, Receipt, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { brl, dateBR, PLANS, SYSTEM_BY_NAME } from "@/lib/systems";
import { useAccountants, useReps } from "@/lib/lookups";
import { StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import type { Client, ClientUpdate, Dashboard, LicenseBase, ManualPayment, ManualPaymentResult, Payment, PaymentMethod } from "@/lib/types";

const DAYS = [1, 5, 10, 15, 20, 25];
const MONTHS = [1, 3, 6, 12];
const METHODS: PaymentMethod[] = ["Pix", "Boleto", "Cartão"];
const NONE = "__none__";
const fmtInput = (v: number) => v.toFixed(2).replace(".", ",");
const parseBRL = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));

/** Calendar math on user-entered dates (no "today" involved). */
function addMonthsISO(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{children}</p>;
}

function Toggle({ on, onChange, color, testId, disabled }: { on: boolean; onChange: () => void; color: string; testId: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-testid={testId}
      disabled={disabled}
      onClick={onChange}
      className="relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50"
      style={{ backgroundColor: on ? color : "#cbd5e1" }}
    >
      <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200", on && "translate-x-5")} />
    </button>
  );
}

function Chip({ on, onClick, color, children, testId, className }: { on: boolean; onClick: () => void; color: string; children: React.ReactNode; testId: string; className?: string }) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      className={cn("tnum h-10 rounded-xl px-3 text-sm font-semibold transition-[background-color,color,transform] duration-150 active:scale-95",
        on ? "text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200", className)}
      style={on ? { backgroundColor: color } : undefined}
    >
      {children}
    </button>
  );
}

function SubscriptionTab({ client, color, onDone }: { client: Client; color: string; onDone: () => void }) {
  const qc = useQueryClient();
  const reps = useReps();
  const accs = useAccountants();
  const plans = PLANS[client.system];
  const [plan, setPlan] = useState(client.plan);
  const [amount, setAmount] = useState(fmtInput(client.amount));
  const [day, setDay] = useState(client.due_day);
  const [repId, setRepId] = useState(client.rep_id ?? NONE);
  const [accId, setAccId] = useState(client.accountant_id ?? NONE);
  const parsed = parseBRL(amount);
  const valid = parsed > 0 && day >= 1 && day <= 31;
  const diff = valid ? parsed - client.amount : 0;

  const save = useMutation({
    mutationFn: (body: ClientUpdate) => apiPatch<Client>(`/clients/${client.id}`, body),
    onSuccess: (c) => {
      qc.invalidateQueries();
      toast.success("Assinatura atualizada", { description: `${c.name}: ${brl(c.amount)} · vence todo dia ${c.due_day}` });
      onDone();
    },
    onError: () => toast.error("Não foi possível salvar"),
  });
  const bump = (p: number) => setAmount(fmtInput(Math.max(0.01, Math.round(parsed * (1 + p / 100) * 100) / 100)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate({ plan, amount: parsed, due_day: day, rep_id: repId === NONE ? "" : repId, accountant_id: accId === NONE ? "" : accId });
      }}
    >
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 px-6 py-5 md:grid-cols-2">
        <div className="space-y-4">
          <div>
            <Label>Plano</Label>
            <div className="grid grid-cols-3 gap-2">
              {plans.map((p) => {
                const on = plan === p.name;
                return (
                  <button
                    type="button"
                    key={p.name}
                    data-testid={`edit-plan-${p.name}`}
                    onClick={() => { setPlan(p.name); setAmount(fmtInput(p.amount)); }}
                    className={cn("relative rounded-xl border px-2.5 py-2 text-left transition-[border-color,box-shadow] duration-150", on ? "border-transparent bg-white" : "border-slate-200 bg-slate-50/70 hover:border-slate-300")}
                    style={on ? { boxShadow: `0 0 0 2px ${color}` } : undefined}
                  >
                    {on && <Check className="absolute top-1.5 right-1.5 size-3.5" style={{ color }} strokeWidth={3} />}
                    <p className="text-[13px] font-semibold text-slate-900">{p.name}</p>
                    <p className="tnum text-[11px] text-slate-500">{brl(p.amount)}</p>
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label>Valor mensal</Label>
              <div className="mb-1.5 flex gap-1">
                {[-10, -5, 5, 10].map((v) => (
                  <button type="button" key={v} data-testid={`edit-bump-${v}`} onClick={() => bump(v)} className="flex items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600 hover:bg-slate-200">
                    {v > 0 ? <Plus className="size-2.5" /> : <Minus className="size-2.5" />}{Math.abs(v)}%
                  </button>
                ))}
              </div>
            </div>
            <label className="flex h-12 items-center gap-2 rounded-xl border border-slate-200 px-4 focus-within:border-slate-400">
              <span className="font-semibold text-slate-400">R$</span>
              <input data-testid="edit-amount-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="tnum w-full bg-transparent text-xl font-bold text-slate-900 outline-none" />
              <span className="text-xs text-slate-400">/mês</span>
            </label>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <Label>Dia do vencimento</Label>
            <div className="flex items-center gap-1.5">
              {DAYS.map((d) => <Chip key={d} on={day === d} onClick={() => setDay(d)} color={color} testId={`edit-day-${d}`} className="w-10 px-0">{d}</Chip>)}
              <input
                data-testid="edit-due-day-input" type="number" min={1} max={31} value={day} onChange={(e) => setDay(Number(e.target.value))}
                className={cn("tnum h-10 w-14 rounded-xl border text-center text-sm font-semibold outline-none", DAYS.includes(day) ? "border-slate-200 text-slate-500" : "border-transparent text-white")}
                style={DAYS.includes(day) ? undefined : { backgroundColor: color }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Representante</Label>
              <Select value={repId} onValueChange={(v: string) => setRepId(v)}>
                <SelectTrigger data-testid="edit-rep-select" className="h-10 w-full rounded-xl"><SelectValue>{(v) => (v === NONE ? "Nenhum" : (reps.byId[v as string]?.name ?? "—"))}</SelectValue></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Nenhum</SelectItem>
                  {reps.list.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Contador</Label>
              <Select value={accId} onValueChange={(v: string) => setAccId(v)}>
                <SelectTrigger data-testid="edit-accountant-select" className="h-10 w-full rounded-xl"><SelectValue>{(v) => (v === NONE ? "Nenhum" : (accs.byId[v as string]?.name ?? "—"))}</SelectValue></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Nenhum</SelectItem>
                  {accs.list.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-6 py-4">
        <div data-testid="edit-impact" className="flex items-center gap-3 text-sm">
          <span className="tnum text-slate-400 line-through">{brl(client.amount)}</span>
          <ArrowRight className="size-4 text-slate-400" />
          <span className="tnum text-lg font-bold text-slate-900">{valid ? brl(parsed) : "—"}</span>
          <span className={cn("tnum flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", diff > 0 ? "bg-emerald-50 text-emerald-700" : diff < 0 ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500")}>
            <Sparkles className="size-3.5" />{diff > 0 ? "+" : ""}{brl(diff * 12)}/ano
          </span>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" data-testid="edit-cancel-button" onClick={onDone}>Cancelar</Button>
          <Button type="submit" data-testid="edit-save-button" disabled={!valid || save.isPending} className="h-10 rounded-xl px-5 text-white hover:brightness-110" style={{ backgroundColor: color }}>
            {save.isPending ? "Salvando…" : "Salvar alterações"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function PaymentTab({ client, color, onDone }: { client: Client; color: string; onDone: () => void }) {
  const qc = useQueryClient();
  const dash = useQuery({ queryKey: ["dashboard", null], queryFn: () => apiGet<Dashboard>("/dashboard") });
  const hist = useQuery({ queryKey: ["client-payments", client.id], queryFn: () => apiGet<Payment[]>(`/clients/${client.id}/payments`) });
  const today = dash.data?.today ?? new Date().toISOString().slice(0, 10);
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(fmtInput(client.amount));
  const [touched, setTouched] = useState(false);
  const [paidAt, setPaidAt] = useState("");
  const [method, setMethod] = useState<PaymentMethod>(client.method);
  const [base, setBase] = useState<LicenseBase>("pagamento");
  const date = paidAt || today;
  const parsed = parseBRL(amount);
  const baseDate = base === "licenca" && client.valid_until ? client.valid_until : date;
  const newValid = addMonthsISO(baseDate, months);
  const open = (hist.data ?? []).filter((p) => p.status !== "pago").length;

  const pickMonths = (n: number) => {
    setMonths(n);
    if (!touched) setAmount(fmtInput(client.amount * n));
  };

  const post = useMutation({
    mutationFn: (body: ManualPayment) => apiPost<ManualPaymentResult>(`/clients/${client.id}/manual-payment`, body),
    onSuccess: (r) => {
      qc.invalidateQueries();
      toast.success("Pagamento lançado", { description: `${r.client.name} · licença válida até ${dateBR(r.valid_until)}${r.settled ? ` · ${r.settled} cobrança(s) quitada(s)` : ""}` });
      onDone();
    },
    onError: () => toast.error("Não foi possível lançar o pagamento"),
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (parsed > 0) post.mutate({ amount: parsed, paid_at: date, method, months, base }); }}>
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 px-6 py-5 md:grid-cols-2">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Valor recebido</Label>
              <label className="flex h-12 items-center gap-1.5 rounded-xl border border-slate-200 px-3 focus-within:border-slate-400">
                <span className="text-sm font-semibold text-slate-400">R$</span>
                <input data-testid="pay-amount-input" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setTouched(true); }} className="tnum w-full bg-transparent text-lg font-bold text-slate-900 outline-none" />
              </label>
            </div>
            <div>
              <Label>Data do pagamento</Label>
              <input data-testid="pay-date-input" type="date" value={date} onChange={(e) => setPaidAt(e.target.value)} className="tnum h-12 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-slate-400" />
            </div>
          </div>
          <div>
            <Label>Forma de pagamento</Label>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map((m) => <Chip key={m} on={method === m} onClick={() => setMethod(m)} color={color} testId={`pay-method-${m}`}>{m}</Chip>)}
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <Label>Período pago</Label>
            <div className="grid grid-cols-4 gap-2">
              {MONTHS.map((n) => <Chip key={n} on={months === n} onClick={() => pickMonths(n)} color={color} testId={`pay-months-${n}`}>{n} {n === 1 ? "mês" : "meses"}</Chip>)}
            </div>
          </div>
          <div>
            <Label>Validade conta a partir de</Label>
            <div className="grid grid-cols-2 gap-2">
              {([
                { v: "pagamento", t: "Data do pagamento", d: dateBR(date), icon: CreditCard },
                { v: "licenca", t: "Fim da licença atual", d: dateBR(client.valid_until), icon: CalendarCheck2 },
              ] as const).map((o) => {
                const on = base === o.v;
                return (
                  <button
                    type="button"
                    key={o.v}
                    data-testid={`pay-base-${o.v}`}
                    onClick={() => setBase(o.v)}
                    className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-[border-color,box-shadow] duration-150", on ? "border-transparent" : "border-slate-200 hover:border-slate-300")}
                    style={on ? { boxShadow: `0 0 0 2px ${color}` } : undefined}
                  >
                    <o.icon className="size-4 shrink-0" style={{ color: on ? color : "#94a3b8" }} />
                    <span>
                      <span className="block text-[13px] font-semibold text-slate-900">{o.t}</span>
                      <span className="tnum block text-[11px] text-slate-500">{o.d}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-6 py-4">
        <div data-testid="pay-preview" className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl text-white" style={{ backgroundColor: color }}><BadgeCheck className="size-5" /></span>
          <div className="text-sm">
            <p className="text-slate-500">Nova validade da licença</p>
            <p className="tnum font-bold text-slate-900">{dateBR(newValid)} <span className="font-normal text-slate-500">· quita até {Math.min(open, months)} cobrança(s) em aberto</span></p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
          <Button type="submit" data-testid="pay-submit-button" disabled={!(parsed > 0) || post.isPending} className="h-10 rounded-xl px-5 text-white hover:brightness-110" style={{ backgroundColor: color }}>
            <Receipt className="size-4" /> {post.isPending ? "Lançando…" : `Lançar ${brl(parsed > 0 ? parsed : 0)}`}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Editor({ client, onDone }: { client: Client; onDone: () => void }) {
  const qc = useQueryClient();
  const meta = SYSTEM_BY_NAME[client.system];
  const [tab, setTab] = useState<"assinatura" | "pagamento">("assinatura");
  const [active, setActive] = useState(client.status !== "cancelado");
  const [internal, setInternal] = useState(client.internal);
  const [status, setStatus] = useState(client.status);
  const expired = client.valid_until ? client.valid_until < (qc.getQueryData<Dashboard>(["dashboard", null])?.today ?? "") : false;

  const patch = useMutation({
    mutationFn: (body: ClientUpdate) => apiPatch<Client>(`/clients/${client.id}`, body),
    onSuccess: (c) => {
      qc.invalidateQueries();
      setStatus(c.status);
      setActive(c.status !== "cancelado");
      setInternal(c.internal);
    },
    onError: () => toast.error("Não foi possível atualizar"),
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

  return (
    <>
      <div className="relative overflow-hidden px-6 pt-5 pb-4" style={{ background: `linear-gradient(120deg, ${meta.soft} 0%, #ffffff 60%)` }}>
        <div className="pointer-events-none absolute -top-16 right-24 size-44 rounded-full blur-2xl" style={{ backgroundColor: `${meta.color}22` }} />
        <div className="relative flex flex-wrap items-center gap-4 pr-8">
          <ClientAvatar name={client.name} size={54} />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-xl font-semibold text-slate-900">{client.name}</DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-slate-500">{client.document} · {client.city}</DialogDescription>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <SystemPill system={client.system} />
              <StatusBadge status={status} />
              {internal && <span data-testid="internal-badge" className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">Conta interna</span>}
            </div>
          </div>
          <div data-testid="license-chip" className={cn("rounded-2xl px-4 py-2 text-right ring-1", expired ? "bg-red-50 ring-red-200" : "bg-white/80 ring-slate-200")}>
            <p className="text-[11px] text-slate-500">Licença válida até</p>
            <p className={cn("tnum text-base font-bold", expired ? "text-red-600" : "text-slate-900")}>{dateBR(client.valid_until)}</p>
          </div>
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-3">
          <div className="flex items-center gap-3 rounded-2xl bg-white/90 px-4 py-2.5 ring-1 ring-slate-200/80">
            <Power className={cn("size-4", active ? "text-emerald-600" : "text-slate-400")} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{active ? "Empresa ativa" : "Empresa inativa"}</p>
              <p className="truncate text-[11px] text-slate-500">{active ? "Acesso liberado ao sistema" : "Acesso bloqueado, fora do MRR"}</p>
            </div>
            <Toggle on={active} onChange={toggleActive} color="#10b981" testId="toggle-active" disabled={patch.isPending} />
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-white/90 px-4 py-2.5 ring-1 ring-slate-200/80">
            <Building className={cn("size-4", internal ? "text-indigo-600" : "text-slate-400")} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Conta interna</p>
              <p className="truncate text-[11px] text-slate-500">Uso próprio, sem cobrança</p>
            </div>
            <Toggle on={internal} onChange={toggleInternal} color="#6366f1" testId="toggle-internal" disabled={patch.isPending} />
          </div>
        </div>
      </div>

      <div className="flex gap-1 border-y border-slate-100 bg-white px-6 py-2">
        {([
          { v: "assinatura", label: "Assinatura", icon: Sparkles },
          { v: "pagamento", label: "Lançar pagamento", icon: Receipt },
        ] as const).map((t) => (
          <button
            key={t.v}
            data-testid={`edit-tab-${t.v}`}
            onClick={() => setTab(t.v)}
            className={cn("flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-[background-color,color] duration-150",
              tab === t.v ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800")}
          >
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === "assinatura"
        ? <SubscriptionTab client={client} color={meta.color} onDone={onDone} />
        : <PaymentTab client={client} color={meta.color} onDone={onDone} />}
    </>
  );
}

export default function EditSubscriptionDialog({ client, onClose }: { client: Client | null; onClose: () => void }) {
  return (
    <Dialog open={client !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent data-testid="edit-subscription-dialog" className="gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-[860px]">
        {client && <Editor key={client.id} client={client} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
