import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crown, FileSpreadsheet, FileText, MapPin, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { apiGet, apiPost } from "@/lib/api";
import { brl, scopeQuery, SYSTEMS, useSystemScope } from "@/lib/systems";
import { PageHeader, StatusBadge, SystemPill } from "@/components/cs";
import { ClientAvatar, PersonAvatar } from "@/components/ClientAvatar";
import { download, exportUrl } from "@/components/ExportMenu";
import ExportMenu from "@/components/ExportMenu";
import type { Client, Representative, RepresentativeCreate, RepresentativeStats } from "@/lib/types";

function NewRepDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<RepresentativeCreate>({ name: "", email: "", phone: "", region: "", commission_rate: 0.08 });
  const [rate, setRate] = useState("8");
  const create = useMutation({
    mutationFn: (b: RepresentativeCreate) => apiPost<Representative>("/representatives", b),
    onSuccess: (r) => {
      qc.invalidateQueries();
      toast.success("Representante cadastrado", { description: r.name });
      setF({ name: "", email: "", phone: "", region: "", commission_rate: 0.08 });
      onOpenChange(false);
    },
    onError: () => toast.error("Verifique os dados"),
  });
  const valid = f.name.trim().length >= 2 && Number(rate) >= 0 && Number(rate) <= 100;
  return (
    <Dialog open={open} onOpenChange={(o: boolean) => onOpenChange(o)}>
      <DialogContent data-testid="new-rep-dialog" className="rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Novo representante</DialogTitle>
          <DialogDescription>Cadastre quem atende e vende para os clientes.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (valid) create.mutate({ ...f, name: f.name.trim(), commission_rate: Number(rate) / 100 }); }}>
          <div className="space-y-1.5"><Label htmlFor="rep-name">Nome</Label><Input id="rep-name" data-testid="new-rep-name-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="rep-region">Região</Label><Input id="rep-region" data-testid="new-rep-region-input" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="rep-rate">Comissão (%)</Label><Input id="rep-rate" data-testid="new-rep-rate-input" type="number" value={rate} onChange={(e) => setRate(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="rep-email">E-mail</Label><Input id="rep-email" data-testid="new-rep-email-input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="rep-phone">Telefone</Label><Input id="rep-phone" data-testid="new-rep-phone-input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" data-testid="new-rep-submit-button" disabled={!valid || create.isPending}>Cadastrar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RepClientsSheet({ rep, onClose }: { rep: RepresentativeStats | null; onClose: () => void }) {
  const [scope] = useSystemScope();
  const { data, isError } = useQuery({
    queryKey: ["clients", `rep=${rep?.id}&${scope ?? ""}`],
    queryFn: () => apiGet<Client[]>(`/clients?rep_id=${rep!.id}${scope ? `&system=${scope}` : ""}`),
    enabled: rep !== null,
  });
  const rows = isError ? [] : (data ?? []);
  return (
    <Sheet open={rep !== null} onOpenChange={(o: boolean) => !o && onClose()}>
      <SheetContent data-testid="rep-sheet" className="w-full overflow-y-auto sm:max-w-lg">
        {rep && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <PersonAvatar name={rep.name} size={48} />
                <div>
                  <SheetTitle className="text-xl">{rep.name}</SheetTitle>
                  <SheetDescription>{rep.region} · comissão {(rep.commission_rate * 100).toFixed(0)}%</SheetDescription>
                </div>
              </div>
            </SheetHeader>
            <div className="space-y-2 px-4 pb-8">
              {rows.map((c) => (
                <div key={c.id} data-testid={`rep-client-${c.id}`} className="flex items-center gap-3 rounded-2xl border border-slate-100 p-3">
                  <ClientAvatar name={c.name} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{c.name}</p>
                    <div className="mt-1"><SystemPill system={c.system} /></div>
                  </div>
                  <div className="text-right">
                    <p className="tnum text-sm font-semibold">{brl(c.amount)}</p>
                    <div className="mt-1"><StatusBadge status={c.status} /></div>
                  </div>
                </div>
              ))}
              {rows.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Nenhum cliente.</p>}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default function Representatives() {
  const [scope] = useSystemScope();
  const [newOpen, setNewOpen] = useState(false);
  const [viewing, setViewing] = useState<RepresentativeStats | null>(null);
  const { data, isError, isLoading } = useQuery({
    queryKey: ["representatives", scope],
    queryFn: () => apiGet<RepresentativeStats[]>(`/representatives${scopeQuery(scope)}`),
  });
  const reps = [...(isError ? [] : (data ?? []))].sort((a, b) => b.mrr - a.mrr);
  const totalMrr = reps.reduce((a, r) => a + r.mrr, 0);
  const totalCommission = reps.reduce((a, r) => a + r.commission, 0);

  return (
    <div className="rise-in space-y-6">
      <PageHeader
        title="Representantes"
        subtitle="Carteira de clientes, receita e comissão de cada representante."
        actions={
          <>
            <ExportMenu system={scope} datasets={["representantes"]} label="Relatório geral" />
            <Button data-testid="new-rep-button" className="h-9 rounded-xl" onClick={() => setNewOpen(true)}><Plus className="size-4" /> Novo representante</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: "Representantes", value: String(reps.length), id: "reps-count" },
          { label: "MRR das carteiras", value: brl(totalMrr), id: "reps-mrr" },
          { label: "Comissões no mês", value: brl(totalCommission), id: "reps-commission" },
        ].map((k) => (
          <div key={k.id} data-testid={k.id} className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)]">
            <p className="text-sm text-slate-500">{k.label}</p>
            <p className="tnum mt-1 text-2xl font-bold text-slate-900">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {isLoading && [0, 1, 2].map((i) => <div key={i} className="h-64 animate-pulse rounded-3xl bg-white" />)}
        {reps.map((r, i) => {
          const total = Object.values(r.by_system).reduce((a, v) => a + (v ?? 0), 0) || 1;
          return (
            <div key={r.id} data-testid={`rep-card-${r.id}`} className="group relative overflow-hidden rounded-3xl bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.08)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-16px_rgba(15,23,42,0.2)]">
              {i === 0 && r.mrr > 0 && (
                <span className="absolute top-5 right-5 flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-700"><Crown className="size-3.5" /> Top carteira</span>
              )}
              <div className="flex items-center gap-3">
                <PersonAvatar name={r.name} size={52} />
                <div>
                  <p className="text-lg font-semibold text-slate-900">{r.name}</p>
                  <p className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="size-3.5" />{r.region || "—"} · {(r.commission_rate * 100).toFixed(0)}% comissão</p>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-3 gap-3">
                <div><p className="text-[11px] text-slate-500">MRR</p><p className="tnum text-base font-bold text-slate-900">{brl(r.mrr)}</p></div>
                <div><p className="text-[11px] text-slate-500">Comissão</p><p className="tnum text-base font-bold text-emerald-600">{brl(r.commission)}</p></div>
                <div><p className="text-[11px] text-slate-500">Em atraso</p><p className={`tnum text-base font-bold ${r.overdue_amount > 0 ? "text-red-600" : "text-slate-300"}`}>{brl(r.overdue_amount)}</p></div>
              </div>
              <div className="mt-5">
                <div className="mb-1.5 flex justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1"><Users className="size-3.5" />{r.active} ativos de {r.clients}</span>
                  <span>{r.overdue} em atraso</span>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
                  {SYSTEMS.map((s) => <span key={s.name} className="h-full transition-[width] duration-700" style={{ width: `${((r.by_system[s.name] ?? 0) / total) * 100}%`, backgroundColor: s.color }} />)}
                </div>
                <div className="mt-2 flex gap-3 text-[11px] text-slate-500">
                  {SYSTEMS.map((s) => <span key={s.name} className="flex items-center gap-1"><span className="size-1.5 rounded-full" style={{ backgroundColor: s.color }} />{s.name} {r.by_system[s.name] ?? 0}</span>)}
                </div>
              </div>
              <div className="mt-5 flex gap-2">
                <Button variant="outline" size="sm" className="flex-1 rounded-xl" data-testid={`rep-view-${r.id}`} onClick={() => setViewing(r)}>Ver carteira</Button>
                <Button variant="outline" size="sm" className="rounded-xl" title="Relatório Excel" data-testid={`rep-report-xlsx-${r.id}`} onClick={() => download(exportUrl("representante", "xlsx", scope, r.id))}><FileSpreadsheet className="size-4" /> Excel</Button>
                <Button variant="outline" size="sm" className="rounded-xl" title="Relatório CSV" data-testid={`rep-report-csv-${r.id}`} onClick={() => download(exportUrl("representante", "csv", scope, r.id))}><FileText className="size-4" /> CSV</Button>
              </div>
            </div>
          );
        })}
      </div>

      <NewRepDialog open={newOpen} onOpenChange={setNewOpen} />
      <RepClientsSheet rep={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
