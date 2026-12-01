import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, ChevronDown, FileSpreadsheet, FileText, Mail, MapPin, Pencil, Phone, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { apiGet, apiPost } from "@/lib/api";
import { brl, useSystemScope } from "@/lib/systems";
import { useReps } from "@/lib/lookups";
import { PageHeader, StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar } from "@/components/ClientAvatar";
import { download, exportUrl } from "@/components/ExportMenu";
import EditSubscriptionDialog from "@/components/EditSubscriptionDialog";
import type { Accountant, AccountantCreate, AccountantWithClients, Client } from "@/lib/types";

const EMPTY: AccountantCreate = { name: "", document: "", contact: "", email: "", phone: "", city: "" };

function NewAccountantDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<AccountantCreate>(EMPTY);
  const create = useMutation({
    mutationFn: (b: AccountantCreate) => apiPost<Accountant>("/accountants", b),
    onSuccess: (a) => {
      qc.invalidateQueries();
      toast.success("Escritório cadastrado", { description: a.name });
      setF(EMPTY);
      onOpenChange(false);
    },
    onError: () => toast.error("Verifique os dados"),
  });
  const field = (k: keyof AccountantCreate, label: string, ph = "") => (
    <div className="space-y-1.5">
      <Label htmlFor={`acc-${k}`}>{label}</Label>
      <Input id={`acc-${k}`} data-testid={`new-accountant-${k}-input`} placeholder={ph} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <DialogContent data-testid="new-accountant-dialog" className="rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo escritório de contabilidade</DialogTitle>
          <DialogDescription>Depois, vincule clientes a ele em “Editar assinatura”.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (f.name.trim().length >= 2) create.mutate({ ...f, name: f.name.trim() }); }}>
          {field("name", "Nome do escritório", "Ex.: Contabilidade Alfa")}
          <div className="grid grid-cols-2 gap-3">
            {field("document", "CNPJ", "00.000.000/0000-00")}
            {field("contact", "Contador responsável")}
            {field("email", "E-mail")}
            {field("phone", "Telefone")}
          </div>
          {field("city", "Cidade/UF")}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" data-testid="new-accountant-submit-button" disabled={f.name.trim().length < 2 || create.isPending}>Cadastrar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function OfficeCard({ a, open, onToggle, onEdit }: { a: AccountantWithClients; open: boolean; onToggle: () => void; onEdit: (c: Client) => void }) {
  const [scope] = useSystemScope();
  const reps = useReps();
  return (
    <div data-testid={`accountant-card-${a.id}`} className="overflow-hidden rounded-3xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
      <button data-testid={`accountant-toggle-${a.id}`} onClick={onToggle} className="flex w-full flex-wrap items-center gap-4 p-5 text-left transition-colors duration-150 hover:bg-slate-50/60">
        <ClientAvatar name={`${a.name} escritório contab`} size={48} />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-slate-900">{a.name}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>{a.contact || "—"}</span>
            <span className="flex items-center gap-1"><MapPin className="size-3.5" />{a.city || "—"}</span>
            {a.phone && <span className="flex items-center gap-1"><Phone className="size-3.5" />{a.phone}</span>}
            {a.email && <span className="hidden items-center gap-1 md:flex"><Mail className="size-3.5" />{a.email}</span>}
          </p>
        </div>
        <div className="flex items-center gap-6">
          <div className="text-right"><p className="text-[11px] text-slate-500">Clientes</p><p className="tnum text-lg font-bold text-slate-900">{a.clients.length}</p></div>
          <div className="text-right"><p className="text-[11px] text-slate-500">MRR</p><p className="tnum text-lg font-bold text-slate-900">{brl(a.mrr)}</p></div>
          <div className="hidden text-right sm:block"><p className="text-[11px] text-slate-500">Em atraso</p><p className={cn("tnum text-lg font-bold", a.overdue ? "text-red-600" : "text-slate-300")}>{a.overdue}</p></div>
          <ChevronDown className={cn("size-5 text-slate-400 transition-transform duration-200", open && "rotate-180")} />
        </div>
      </button>
      {open && (
        <div className="rise-in border-t border-slate-100 px-5 pt-3 pb-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Clientes do escritório</p>
            <div className="flex gap-2">
              <Button size="xs" variant="outline" data-testid={`accountant-report-xlsx-${a.id}`} onClick={() => download(exportUrl("contador", "xlsx", scope, a.id))}><FileSpreadsheet className="size-3.5" /> Excel</Button>
              <Button size="xs" variant="outline" data-testid={`accountant-report-csv-${a.id}`} onClick={() => download(exportUrl("contador", "csv", scope, a.id))}><FileText className="size-3.5" /> CSV</Button>
            </div>
          </div>
          {a.clients.length === 0 && <p className="rounded-2xl bg-slate-50 py-8 text-center text-sm text-slate-500">Nenhum cliente vinculado {scope ? `no ${scope}` : ""}.</p>}
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
            {a.clients.map((c) => (
              <div key={c.id} data-testid={`accountant-client-${c.id}`} className="group flex items-center gap-3 rounded-2xl border border-slate-100 p-3 transition-[border-color,background-color] duration-150 hover:border-slate-200 hover:bg-slate-50/60">
                <ClientAvatar name={c.name} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{c.name}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <SystemPill system={c.system} />
                    <span className="truncate text-[11px] text-slate-500">{c.rep_id ? reps.byId[c.rep_id]?.name : "Sem representante"}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="tnum text-sm font-semibold text-slate-900">{brl(c.amount)}</p>
                  <div className="mt-1"><StatusBadge status={c.status} /></div>
                </div>
                <Button size="icon-sm" variant="ghost" title="Editar assinatura" data-testid={`accountant-client-edit-${c.id}`} onClick={() => onEdit(c)}>
                  <Pencil className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Accountants() {
  const [scope] = useSystemScope();
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const qs = new URLSearchParams();
  if (scope) qs.set("system", scope);
  if (q.trim()) qs.set("q", q.trim());
  const { data, isError, isLoading } = useQuery({
    queryKey: ["accountants", scope, q.trim()],
    queryFn: () => apiGet<AccountantWithClients[]>(`/accountants${qs.toString() ? `?${qs}` : ""}`),
  });
  const list = isError ? [] : (data ?? []);
  const linked = list.reduce((a, x) => a + x.clients.length, 0);
  const mrr = list.reduce((a, x) => a + x.mrr, 0);
  const expanded = openId ?? list[0]?.id ?? null;

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title="Contadores"
        subtitle="Escritórios de contabilidade parceiros e os clientes de cada um."
        actions={<Button data-testid="new-accountant-button" className="h-9 rounded-xl" onClick={() => setNewOpen(true)}><Plus className="size-4" /> Novo escritório</Button>}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: "Escritórios", value: String(list.length), icon: Building2, id: "accountants-count" },
          { label: "Clientes vinculados", value: String(linked), icon: Building2, id: "accountants-linked" },
          { label: "MRR via contadores", value: brl(mrr), icon: Building2, id: "accountants-mrr" },
        ].map((k) => (
          <div key={k.id} data-testid={k.id} className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
            <p className="text-sm text-slate-500">{k.label}</p>
            <p className="tnum mt-1 text-2xl font-bold text-slate-900">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="relative">
        <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-slate-400" />
        <Input data-testid="accountants-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar escritório…" className="h-11 rounded-2xl border-slate-200 bg-white pl-11 shadow-sm" />
      </div>

      <div className="space-y-3">
        {isLoading && [0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-3xl bg-white" />)}
        {!isLoading && list.length === 0 && <p className="rounded-3xl bg-white py-12 text-center text-sm text-slate-500">Nenhum escritório encontrado.</p>}
        {list.map((a) => (
          <OfficeCard key={a.id} a={a} open={expanded === a.id} onToggle={() => setOpenId(expanded === a.id ? "__none__" : a.id)} onEdit={setEditing} />
        ))}
      </div>

      <NewAccountantDialog open={newOpen} onOpenChange={setNewOpen} />
      <EditSubscriptionDialog client={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
