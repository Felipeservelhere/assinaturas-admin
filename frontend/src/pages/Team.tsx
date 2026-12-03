import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgePercent, KeyRound, Lock, Plus, Search, ShieldCheck, Unlock, UserCog } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { brl } from "@/lib/systems";
import { phpGet, phpPost } from "@/lib/csadmin";
import { descartar } from "@/lib/adapter";
import { apiGet } from "@/lib/api";
import { useSessao } from "@/lib/session";
import { casaBusca } from "@/lib/busca";
import { PageHeader } from "@/components/cs";
import { PersonAvatar } from "@/components/ClientAvatar";
import type { RepresentativeStats } from "@/lib/types";

type Perm = "pagamentos" | "receita" | "historico" | "equipe";

/** Como o painel devolve cada pessoa (api/equipe.php). */
interface Membro {
  id: number; usuario: string; nome: string; email: string | null; papel: "dono" | "admin" | "operador";
  ativo: number | boolean; trocar_senha?: number | boolean; totp_ativo: number | boolean;
  vendedor: number | boolean; comissao_pct: string | number | null;
  bloqueado_minutos?: number; ultimo_acesso_em: string | null; criado_em: string;
  /** o que a pessoa pode de fato hoje */
  permissoes?: Partial<Record<Perm | "senhas", boolean>>;
  /** true = marcado na Equipe; false = ainda segue a lista padrão do painel */
  permissoes_marcadas?: boolean;
}

/** O perfil de acesso é o cargo da pessoa no painel. */
const PERFIS = [
  { v: "operador", l: "Operador", d: "Usa o painel no dia a dia" },
  { v: "admin", l: "Administrador", d: "Também redefine senhas" },
  { v: "dono", l: "Dono", d: "Tudo, inclusive gerenciar a equipe" },
] as const;
const PERFIL_COR: Record<string, string> = { dono: "bg-slate-900 text-white", admin: "bg-blue-50 text-blue-700", operador: "bg-slate-100 text-slate-600" };

const PERMS: { k: Perm; l: string; curto: string; d: string; cor: string }[] = [
  { k: "receita", l: "Receita e Financeiro", curto: "Receita", d: "Vê o que entrou: telas Pagamentos e Financeiro, faturamento no Início e relatórios.", cor: "#059669" },
  { k: "pagamentos", l: "Pagamentos e mensalidades", curto: "Pagamentos", d: "Vê mensalidades; lança, edita e cancela pagamentos; muda validade.", cor: "#2563eb" },
  { k: "historico", l: "Histórico de todos", curto: "Histórico", d: "Vê as ações de toda a equipe (sem isso, só as próprias).", cor: "#d97706" },
  { k: "equipe", l: "Gerenciar a equipe", curto: "Equipe", d: "Cadastra e edita pessoas e as permissões delas.", cor: "#7c3aed" },
];

const pctBR = (v: string | number | null | undefined) => Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

const quando = (s: string | null) => {
  if (!s) return "nunca entrou";
  const dias = Math.floor((Date.now() - Date.parse(s.replace(" ", "T"))) / 86_400_000);
  return dias <= 0 ? "entrou hoje" : dias === 1 ? "entrou ontem" : `entrou há ${dias} dias`;
};

function Campo({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

function Switch({ on, onChange, cor = "#2563eb", testId }: { on: boolean; onChange: () => void; cor?: string; testId?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-testid={testId} onClick={onChange}
      className="relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200" style={{ backgroundColor: on ? cor : "#cbd5e1" }}>
      <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-200", on && "translate-x-5")} />
    </button>
  );
}

const campo = "h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10";

/** Criar ou editar uma pessoa da equipe. */
function MembroDialog({ membro, aberto, onClose, euId, minhas }: {
  membro: Membro | null; aberto: boolean; onClose: () => void; euId: number; minhas: Partial<Record<string, boolean>>;
}) {
  const qc = useQueryClient();
  const novo = membro === null;
  const eu = membro?.id === euId;
  const [usuario, setUsuario] = useState(membro?.usuario ?? "");
  const [nome, setNome] = useState(membro?.nome ?? "");
  const [email, setEmail] = useState(membro?.email ?? "");
  const [papel, setPapel] = useState<Membro["papel"]>(membro?.papel ?? "operador");
  const [vendedor, setVendedor] = useState(!!Number(membro?.vendedor ?? 0));
  const [comissao, setComissao] = useState(membro?.comissao_pct != null ? pctBR(membro.comissao_pct) : "");
  const [senha, setSenha] = useState("");
  const [erros, setErros] = useState<string[]>([]);
  const [perms, setPerms] = useState<Record<Perm, boolean>>(() => ({
    pagamentos: !!membro?.permissoes?.pagamentos, receita: !!membro?.permissoes?.receita,
    historico: !!membro?.permissoes?.historico, equipe: !!membro?.permissoes?.equipe,
  }));

  /** Por que a chave está travada (ou null se pode mexer). Mesmas regras do painel. */
  const travaDe = (k: Perm): string | null => {
    if (eu) return "Você não muda as suas próprias permissões.";
    if (k === "equipe" && papel === "dono") return "Dono sempre gerencia a equipe.";
    if ((k === "receita" || k === "pagamentos") && !minhas[k]) return "Só quem tem essa permissão pode dar ou tirar.";
    return null;
  };

  const salvar = useMutation({
    mutationFn: async () => {
      const base = {
        nome: nome.trim(), email: email.trim(), papel, vendedor,
        comissao_pct: vendedor && comissao ? Number(comissao.replace(",", ".")) : null,
        // o painel ignora o que você não pode mudar; nas próprias, não manda
        ...(eu ? {} : { permissoes: perms }),
      };
      if (novo) await phpPost("equipe.php", { acao: "criar", usuario: usuario.trim().toLowerCase(), senha, ...base });
      else {
        await phpPost("equipe.php", { acao: "editar", id: membro.id, ...base });
        if (senha) await phpPost("equipe.php", { acao: "senha", id: membro.id, senha });
      }
    },
    onSuccess: () => {
      descartar("vendedores");
      void qc.invalidateQueries({ queryKey: ["equipe"] });
      void qc.invalidateQueries({ queryKey: ["representatives"] });
      toast.success(novo ? "Pessoa cadastrada" : "Alterações salvas", { description: nome });
      onClose();
    },
    onError: (e) => {
      const body = (e as { body?: { erros?: string[] } }).body;
      setErros(body?.erros ?? []);
      toast.error("Não foi possível salvar", { description: e instanceof Error ? e.message : undefined });
    },
  });

  const enviar = (ev: FormEvent) => { ev.preventDefault(); setErros([]); salvar.mutate(); };

  return (
    <Dialog open={aberto} onOpenChange={(o: boolean) => !o && !salvar.isPending && onClose()}>
      <DialogContent data-testid="membro-dialog" className="max-h-[92dvh] gap-0 overflow-y-auto rounded-3xl p-0 sm:max-w-[620px]">
        <form onSubmit={enviar}>
          <div className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-blue-50/70 to-white px-6 py-5">
            <PersonAvatar name={nome || "?"} size={48} />
            <div className="min-w-0">
              <DialogTitle className="truncate text-lg font-semibold">{novo ? "Nova pessoa na equipe" : nome}</DialogTitle>
              <DialogDescription className="text-xs text-slate-500">{novo ? "Acesso ao painel Calory" : `@${membro.usuario}`}</DialogDescription>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 px-6 py-5 sm:grid-cols-2">
            <Campo label="Nome"><input data-testid="membro-nome" className={campo} value={nome} onChange={(e) => setNome(e.target.value)} required /></Campo>
            {novo && (
              <Campo label="Usuário (login)" hint="letras, números, . _ -">
                <input data-testid="membro-usuario" className={campo} value={usuario} onChange={(e) => setUsuario(e.target.value)} required autoComplete="off" />
              </Campo>
            )}
            <Campo label="E-mail"><input className={campo} type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Campo>

            <div className="sm:col-span-2">
              <span className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Cargo (perfil de acesso)</span>
              <div className="grid grid-cols-3 gap-2">
                {PERFIS.map((p) => (
                  <button key={p.v} type="button" data-testid={`membro-perfil-${p.v}`} disabled={eu && p.v !== papel} onClick={() => setPapel(p.v)}
                    className={cn("rounded-xl border px-3 py-2 text-left transition-[border-color,box-shadow,background-color] duration-150 disabled:opacity-40",
                      papel === p.v ? "border-transparent bg-blue-50 shadow-[0_0_0_2px_#2563eb]" : "border-slate-200 hover:border-slate-300")}>
                    <span className="block text-[13px] font-semibold text-slate-900">{p.l}</span>
                    <span className="block text-[11px] leading-tight text-slate-500">{p.d}</span>
                  </button>
                ))}
              </div>
              {eu && <p className="mt-1 text-[11px] text-slate-400">Você não pode mudar o seu próprio perfil.</p>}
            </div>

            <div className="flex items-center gap-3 rounded-2xl bg-violet-50/70 px-4 py-3 sm:col-span-2">
              <BadgePercent className="size-5 text-violet-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">Representante (vendedor)</p>
                <p className="text-[11px] text-slate-500">Aparece no seletor de representante das empresas e ganha comissão sobre o líquido.</p>
              </div>
              {vendedor && (
                <label className="flex h-9 items-center gap-1 rounded-lg bg-white px-2 ring-1 ring-violet-200">
                  <input data-testid="membro-comissao" inputMode="decimal" value={comissao} onChange={(e) => setComissao(e.target.value)} className="tnum w-12 text-right text-sm font-semibold outline-none" placeholder="0" />
                  <span className="text-sm text-slate-400">%</span>
                </label>
              )}
              <Switch on={vendedor} onChange={() => setVendedor(!vendedor)} cor="#7c3aed" testId="membro-vendedor" />
            </div>

            <div className="sm:col-span-2">
              <span className="mb-1.5 flex items-center justify-between text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                Permissões
                {membro && !membro.permissoes_marcadas && <span className="tracking-normal normal-case text-slate-400">seguindo a lista padrão do painel</span>}
              </span>
              <div className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200">
                {PERMS.map((p) => {
                  const trava = travaDe(p.k);
                  const on = p.k === "equipe" && papel === "dono" ? true : perms[p.k];
                  return (
                    <div key={p.k} className={cn("flex items-center gap-3 px-4 py-2.5", trava && "opacity-60")} title={trava ?? undefined}>
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: on ? p.cor : "#cbd5e1" }} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900">{p.l}</p>
                        <p className="text-[11px] leading-snug text-slate-500">{trava ?? p.d}</p>
                      </div>
                      {trava && <Lock className="size-4 text-slate-300" />}
                      <Switch on={on} onChange={() => !trava && setPerms((x) => ({ ...x, [p.k]: !x[p.k] }))} cor={p.cor} testId={`membro-perm-${p.k}`} />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-2">
              <Campo label={novo ? "Senha inicial" : "Nova senha (opcional)"} hint="mínimo 14 caracteres, com maiúscula, minúscula, número e símbolo">
                <input data-testid="membro-senha" className={campo} type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required={novo} autoComplete="new-password" />
              </Campo>
              {erros.length > 0 && <ul className="mt-2 list-inside list-disc rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-700">{erros.map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-6 py-4">
            <Button type="button" variant="ghost" onClick={onClose} disabled={salvar.isPending}>Cancelar</Button>
            <Button type="submit" data-testid="membro-salvar" disabled={salvar.isPending} className="h-10 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#4f46e5] px-5 text-white hover:brightness-110">
              {salvar.isPending ? "Salvando…" : novo ? "Cadastrar" : "Salvar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Filtro = "todos" | "vendedores" | "inativos";
const passa = (m: Membro, f: Filtro) =>
  f === "todos" ? !!Number(m.ativo) : f === "vendedores" ? !!Number(m.vendedor) && !!Number(m.ativo) : !Number(m.ativo);

export default function Team() {
  const qc = useQueryClient();
  const sessao = useSessao().data;
  const podeGerir = !!sessao?.user?.permissoes?.equipe;
  const euId = sessao?.user?.id ?? 0;
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [editando, setEditando] = useState<Membro | null>(null);
  const [criando, setCriando] = useState(false);

  const { data, isLoading, isError, error } = useQuery({ queryKey: ["equipe"], queryFn: () => phpGet<{ usuarios: Membro[] }>("equipe.php").then((r) => r.usuarios) });
  const reps = useQuery({ queryKey: ["representatives", null], queryFn: () => apiGet<RepresentativeStats[]>("/representatives") });
  const carteira = useMemo(() => new Map((reps.data ?? []).map((r) => [r.id, r])), [reps.data]);

  const acao = useMutation({
    mutationFn: (b: Record<string, unknown>) => phpPost("equipe.php", b),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["equipe"] }); toast.success("Feito"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível"),
  });

  const todos = data ?? [];
  const rows = todos
    .filter((m) => passa(m, filtro))
    .filter((m) => !q.trim() || casaBusca(`${m.nome} ${m.usuario}`, q))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return (
    <div className="rise-in space-y-6">
      <PageHeader title="Equipe" subtitle="Quem acessa o painel: cargo (perfil de acesso), permissões e quem é representante (com comissão)."
        actions={podeGerir ? (
          <Button data-testid="membro-novo" onClick={() => setCriando(true)} className="h-10 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#4f46e5] px-4 text-white hover:brightness-110">
            <Plus className="size-4" /> Nova pessoa
          </Button>
        ) : undefined} />

      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white p-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou usuário…" className="h-9 pl-9" />
        </div>
        <div className="flex gap-1 rounded-xl bg-slate-100/90 p-0.5">
          {([["todos", "Ativos"], ["vendedores", "Representantes"], ["inativos", "Desativados"]] as const).map(([v, l]) => (
            <button key={v} data-testid={`equipe-filtro-${v}`} onClick={() => setFiltro(v)}
              className={cn("flex h-8 items-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium transition-colors", filtro === v ? "bg-white text-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.12)]" : "text-slate-500 hover:text-slate-900")}>
              {l}<span className="tnum text-[11px] text-slate-400">{todos.filter((m) => passa(m, v)).length}</span>
            </button>
          ))}
        </div>
      </div>

      {isError && <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">{error instanceof Error ? error.message : "Não foi possível carregar a equipe."}</p>}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {isLoading && [0, 1, 2].map((i) => <div key={i} className="shimmer h-44 rounded-3xl" />)}
        {rows.map((m) => {
          const ativo = !!Number(m.ativo);
          const bloqueado = (m.bloqueado_minutos ?? 0) > 0;
          const rep = carteira.get(String(m.id));
          return (
            <div key={m.id} data-testid={`membro-${m.usuario}`} role={podeGerir ? "button" : undefined} tabIndex={podeGerir ? 0 : undefined}
              onClick={() => podeGerir && setEditando(m)} onKeyDown={(e) => podeGerir && e.key === "Enter" && setEditando(m)}
              className={cn("group rounded-3xl border border-slate-200/80 bg-white p-5 transition-[transform,box-shadow,opacity] duration-200",
                podeGerir && "hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(15,23,42,0.4)]", !ativo && "opacity-55 grayscale-[60%]")}>
              <div className="flex items-start gap-3">
                <PersonAvatar name={m.nome} size={46} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-900">{m.nome}{m.id === euId && <span className="ml-1.5 text-[11px] font-normal text-slate-400">(você)</span>}</p>
                  <p className="truncate text-xs text-slate-500">@{m.usuario}{m.email ? ` · ${m.email}` : ""}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", PERFIL_COR[m.papel])}>{PERFIS.find((p) => p.v === m.papel)?.l}</span>
                    {!!Number(m.vendedor) && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">Representante · {pctBR(m.comissao_pct)}%</span>}
                    {PERMS.filter((p) => m.permissoes?.[p.k]).map((p) => (
                      <span key={p.k} title={p.d} className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: `${p.cor}14`, color: p.cor }}>{p.curto}</span>
                    ))}
                    {!!Number(m.totp_ativo) && <span title="Verificação em 2 etapas ligada" className="flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"><ShieldCheck className="size-3" />2FA</span>}
                    {bloqueado && <span className="flex items-center gap-0.5 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700"><Lock className="size-3" />bloqueado</span>}
                  </div>
                </div>
                {podeGerir && <UserCog className="size-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-600" />}
              </div>

              {rep && (
                <div className="tnum mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 px-3 py-2 text-center">
                  <div><p className="text-[10px] text-slate-500 uppercase">Clientes</p><p className="text-sm font-bold">{rep.active}</p></div>
                  <div><p className="text-[10px] text-slate-500 uppercase">Carteira</p><p className="text-sm font-bold">{brl(rep.mrr)}</p></div>
                  <div><p className="text-[10px] text-slate-500 uppercase">Em atraso</p><p className={cn("text-sm font-bold", rep.overdue ? "text-red-600" : "")}>{rep.overdue}</p></div>
                </div>
              )}

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <span>{ativo ? quando(m.ultimo_acesso_em) : "acesso desligado"}</span>
                {podeGerir && m.id !== euId && (
                  <span className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                    {bloqueado && (
                      <button data-testid={`membro-desbloquear-${m.usuario}`} onClick={() => acao.mutate({ acao: "desbloquear", id: m.id })} className="flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-red-700 hover:bg-red-50">
                        <Unlock className="size-3.5" /> Desbloquear
                      </button>
                    )}
                    <button data-testid={`membro-ativo-${m.usuario}`} onClick={() => acao.mutate({ acao: "ativo", id: m.id, ativo: !ativo })}
                      className={cn("flex items-center gap-1 rounded-lg px-2 py-1 font-semibold", ativo ? "text-slate-500 hover:bg-slate-100" : "text-emerald-700 hover:bg-emerald-50")}>
                      <KeyRound className="size-3.5" /> {ativo ? "Desligar acesso" : "Religar acesso"}
                    </button>
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {!isLoading && rows.length === 0 && <p className="col-span-full rounded-3xl border border-dashed border-slate-200 py-12 text-center text-sm text-slate-500">Ninguém aqui.</p>}
      </div>

      {(criando || editando) && (
        <MembroDialog key={editando?.id ?? "novo"} membro={editando} aberto onClose={() => { setCriando(false); setEditando(null); }}
          euId={euId} minhas={{ ...(sessao?.user?.permissoes ?? {}) }} />
      )}
    </div>
  );
}
