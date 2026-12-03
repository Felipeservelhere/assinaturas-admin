// Answers the CS Hub screens' endpoints (/dashboard, /clients, /fechamento, ...) from the REAL
// CSAdmin API, translating its JSON into the shapes in lib/types.ts. Screens keep calling
// apiGet("/clients") and never know which backend is behind it.
//
// Read-only for now: anything that would write to the real panel throws a clear message.
import { queryClient } from "./queryClient";
import { linkPainel, phpGet, phpPost } from "./csadmin";
import { casaBusca, filtrarBusca } from "./busca";
import { ApiError } from "./errors";
import type {
  AccountantWithClients, Client, ClientStatus, Dashboard, Fechamento, Finance, Inadimplente, LinhaPagamento,
  LinhaRepresentante, LinhaSistema, NaoRenovou, Renovacao, Payment, PaymentMethod, PaymentOrigin, RepresentativeStats, RevenueReport,
  Summary, SystemName,
} from "./types";

// ---------------------------------------------------------------- formatos do CSAdmin
type SisId = "csgourmet" | "csemite" | "csemp";
interface Empresa {
  sistema: SisId; id: number; chave: string; nome: string; razaoSocial: string | null; documento: string | null;
  cidade: string | null; uf: string | null; email: string | null; telefone: string | null; validade: string | null;
  ativo: boolean; mensalidade: number | null; criado_em: string | null;
  extras?: {
    tem_logo?: boolean; tier?: string | null; tipo?: string | null; tipo_cliente?: string | null;
    plano?: string | null; ciclo?: string | null; representante_id?: number | null; representante_nome?: string | null;
    representante_comissao?: number | null; teste?: boolean; inativo_manual?: boolean; inativo_auto?: boolean;
    em_trial?: boolean; trial_ate?: string | null; developer?: boolean; sombra_de?: string | null; so_api?: boolean; csemite_vinculo?: string | null;
  };
}
interface PagamentoPhp {
  sistema: SisId; empresa_id: number; empresa_nome: string; tem_logo?: boolean; valor: number; valor_liquido: number | null; quando: string;
  gateway?: "mercadopago" | "sicoob"; comprovante?: string | null; manual?: boolean; manual_id?: number;
  metodo?: string; metodo_rotulo?: string; meses?: number; observacao?: string | null; lancado_por?: string | null;
  origem?: "manual" | "boleto_auto"; como_mp?: boolean;
}
interface LinhaPhp {
  cidade?: string | null; uf?: string | null;
  sistema: SisId; empresa_id: number; empresa_nome: string; tem_logo?: boolean; representante_id: number | null; representante_nome: string;
  plano: string | null; quando: string; valor_bruto: number; valor_liquido: number; liquido_estimado: boolean;
  comissao_pct: number | null; comissao_valor: number | null; fica: number; manual: boolean; lancado_a_mao: boolean;
  metodo_rotulo: string | null; origem: "manual" | "boleto_auto"; gateway: "mercadopago" | "sicoob" | null;
}
interface FinanceiroPhp {
  linhas: LinhaPhp[]; taxa_pix: number; representantes: { id: number; nome: string }[]; planos: string[];
  inadimplentes: { sistema: SisId; empresa_id: number; empresa_nome: string; cidade: string | null; validade: string | null; mensalidade: number | null }[];
}
interface Vendedor { id: number; nome: string; comissao_pct: number | null }
interface ClienteContadorPhp {
  id: number; chave: string; nome: string; documento: string | null; cidade: string | null; uf: string | null;
  parceiro_api?: boolean; parceiro?: string | null;
  cobranca?: { situacao: string; valor: number | null; vence_em: string | null; dias: number | null };
}
interface ContadorPhp {
  id: number; nome: string; email: string | null; interna: boolean; mensalidade_padrao: number | null;
  clientes: ClienteContadorPhp[];
}

const NOME: Record<SisId, SystemName> = { csgourmet: "CSGourmet", csemite: "CSEmite", csemp: "CSEmp" };
const ID: Record<SystemName, SisId> = { CSGourmet: "csgourmet", CSEmite: "csemite", CSEmp: "csemp" };
const SYSTEMS: SystemName[] = ["CSGourmet", "CSEmp", "CSEmite"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// ---------------------------------------------------------------- datas
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoje = () => iso(new Date());
const ultimoDia = (y: number, m: number) => new Date(y, m, 0).getDate(); // m: 1-12
const somaMes = (y: number, m: number, n: number): [number, number] => {
  const t = y * 12 + (m - 1) + n;
  return [Math.floor(t / 12), (t % 12) + 1];
};
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
const round2 = (v: number) => Math.round(v * 100) / 100;

function periodo(preset: string, month?: string | null, start?: string | null, end?: string | null): { s: string; e: string; rotulo: string } {
  const t = new Date();
  const y = t.getFullYear(), m = t.getMonth() + 1;
  const mesInteiro = (yy: number, mm: number) => ({ s: `${yy}-${pad(mm)}-01`, e: `${yy}-${pad(mm)}-${pad(ultimoDia(yy, mm))}`, rotulo: `${MESES[mm - 1]}/${yy}` });
  if (preset === "mes" && month) { const [yy, mm] = month.split("-").map(Number); return mesInteiro(yy, mm); }
  if (preset === "mes_passado") { const [yy, mm] = somaMes(y, m, -1); return mesInteiro(yy, mm); }
  if (preset === "3_meses") { const [yy, mm] = somaMes(y, m, -2); return { s: `${yy}-${pad(mm)}-01`, e: hoje(), rotulo: "últimos 3 meses" }; }
  if (preset === "este_ano") return { s: `${y}-01-01`, e: hoje(), rotulo: `ano de ${y}` };
  if (preset === "custom" && start && end) {
    const [a, b] = start <= end ? [start, end] : [end, start];
    const br = (d: string) => d.split("-").reverse().join("/");
    return { s: a, e: b, rotulo: `${br(a)} a ${br(b)}` };
  }
  return mesInteiro(y, m);
}

// ---------------------------------------------------------------- dados base: cache "mostra já, atualiza por trás"
// As APIs do painel são pesadas (cada chamada abre os bancos dos 3 produtos). Então: a resposta
// fica em memória e no sessionStorage da aba; quem pede de novo recebe NA HORA o que já tem, e se
// estiver velho (> FRESCO) o painel é consultado por trás. Quando chega diferente, as telas se
// refazem sozinhas. Some ao sair (limparCache) e ao fechar a aba.
const FRESCO = 60_000;
const PREFIXO = "cshub:php:";
const mem = new Map<string, { t: number; v: unknown }>();
const voando = new Map<string, Promise<unknown>>();

function lerSessao(k: string): { t: number; v: unknown } | undefined {
  try {
    const s = sessionStorage.getItem(PREFIXO + k);
    return s ? JSON.parse(s) : undefined;
  } catch { return undefined; }
}
function gravarSessao(k: string, e: { t: number; v: unknown }) {
  try { sessionStorage.setItem(PREFIXO + k, JSON.stringify(e)); } catch { /* cheio: fica só na memória */ }
}
export function limparCache() {
  mem.clear();
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith(PREFIXO)).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* ok */ }
}
/** Depois de gravar algo no painel: descarta o que ficou velho e refaz as telas. */
export function descartar(...chaves: string[]) {
  for (const k of [...mem.keys()]) if (chaves.some((c) => k.startsWith(c))) mem.delete(k);
  try {
    Object.keys(sessionStorage).filter((k) => chaves.some((c) => k.startsWith(PREFIXO + c))).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* ok */ }
}

const refazerTelas = () => queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "sessao" });

function buscar<T>(k: string, fn: () => Promise<T>, primeira: boolean): Promise<T> {
  const ja = voando.get(k);
  if (ja) return ja as Promise<T>;
  const p = fn()
    .then((v) => {
      const antes = mem.get(k);
      const e = { t: Date.now(), v };
      mem.set(k, e);
      gravarSessao(k, e);
      if (!primeira && antes && JSON.stringify(antes.v) !== JSON.stringify(v)) void refazerTelas();
      return v;
    })
    .finally(() => voando.delete(k));
  voando.set(k, p);
  return p;
}

function swr<T>(k: string, fn: () => Promise<T>, fresco = FRESCO): Promise<T> {
  let e = mem.get(k);
  if (!e) { e = lerSessao(k); if (e) mem.set(k, e); }
  if (e) {
    if (Date.now() - e.t > fresco) void buscar(k, fn, false).catch(() => { /* fica o que tinha */ });
    return Promise.resolve(e.v as T);
  }
  return buscar(k, fn, true);
}

// tabela de preços por nível do CSGourmet (vem junto com a lista de empresas)
const TAB_SAVE = "cshub:tabela-csg";
let tabelaCsg: Record<string, number> = (() => { try { return JSON.parse(sessionStorage.getItem(TAB_SAVE) ?? "{}"); } catch { return {}; } })();
const empresas = () =>
  swr("empresas", () => phpGet<{ empresas: Empresa[]; tabelas_precos?: { csgourmet?: Record<string, number> } }>("empresas.php").then((r) => {
    tabelaCsg = r.tabelas_precos?.csgourmet ?? tabelaCsg;
    try { sessionStorage.setItem(TAB_SAVE, JSON.stringify(tabelaCsg)); } catch { /* ok */ }
    return r.empresas.filter((e) => !e.extras?.sombra_de);
  }));
const pagamentos = () => swr("pagamentos", () => phpGet<{ pagamentos: PagamentoPhp[] }>("pagamentos.php").then((r) => r.pagamentos));
const vendedores = () => swr("vendedores", () => phpGet<{ vendedores: Vendedor[] }>("vendedores.php").then((r) => r.vendedores), 5 * 60_000);
const financeiro = (p: Record<string, string>) => {
  const k = "financeiro:" + new URLSearchParams(Object.entries(p).sort()).toString();
  return swr(k, () => phpGet<FinanceiroPhp>("financeiro.php", p));
};
/** Últimos 12 meses fechados + o atual: base de tendência, receita e indicadores. */
const historico = () => {
  const t = new Date();
  const [y, m] = somaMes(t.getFullYear(), t.getMonth() + 1, -12);
  return financeiro({ de: `${y}-${pad(m)}-01`, ate: hoje() });
};
/** Sem a permissão "receita" o painel recusa o financeiro: as telas seguem sem os valores recebidos. */
const historicoOuVazio = () => historico().catch((e) => {
  if (e instanceof ApiError && e.status === 403) return { linhas: [], taxa_pix: 0.0099, representantes: [], planos: [], inadimplentes: [] } as FinanceiroPhp;
  throw e;
});

/** Período que o Financeiro abre: até o dia 10, o mês passado (é quando se fecha o mês anterior). */
export function presetInicialFinanceiro(): "este_mes" | "mes_passado" {
  return new Date().getDate() <= 10 ? "mes_passado" : "este_mes";
}

/** Chamado quando o app fica ocioso: busca antes o que as telas vão pedir. */
export function aquecerDados(receita: boolean) {
  void empresas().catch(() => {});
  void vendedores().catch(() => {});
  if (!receita) return;
  void pagamentos().catch(() => {});
  const { s, e } = periodo(presetInicialFinanceiro());
  void financeiro({ de: s, ate: e }).catch(() => {});
  void historico().catch(() => {});
}

// ---------------------------------------------------------------- traduções
const interna = (e: Empresa) => !!(e.extras?.teste || e.extras?.developer);

const CICLO_ROTULO: Record<string, string> = { mensal: "Mensal", trimestral: "Trimestral", semestral: "Semestral", anual: "Anual", trial: "Teste grátis" };
const TIER_ROTULO: Record<string, string> = { basico: "Básico", premium: "Pro", avancado: "Avançado" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/**
 * O plano de verdade, como o painel entende: no CSGourmet é o nível (Básico, Premium, Avançado) + o ciclo;
 * no CSEmite e no CSEmp não existe nível, só o ciclo (mensal, anual…). Teste grátis e parceiro aparecem como tal.
 */
function planoDe(e: Empresa): string {
  const x = e.extras ?? {};
  if (x.em_trial || x.ciclo === "trial") return "Teste grátis";
  if (String(x.tipo ?? "").toLowerCase() === "parceiro") return "Parceiro";
  const ciclo = CICLO_ROTULO[String(x.ciclo ?? "")] ?? (x.ciclo ? cap(String(x.ciclo)) : "Mensal");
  const tier = e.sistema === "csgourmet" && x.tier ? (TIER_ROTULO[String(x.tier).toLowerCase()] ?? cap(String(x.tier))) : null;
  return tier ? `${tier} · ${ciclo}` : ciclo;
}
/** Logo da empresa servida pelo painel (logo-empresa.php), só quando ela tem uma. */
const logoDe = (sistema: SisId, id: number, tem?: boolean) =>
  tem ? linkPainel(`api/logo-empresa.php?sistema=${sistema}&id=${id}`) : null;
function situacao(e: Empresa): ClientStatus {
  if (!e.ativo) return "cancelado";
  if (e.validade && e.validade < hoje()) return "atrasado";
  return "ativo";
}
const cidade = (c: string | null, uf: string | null) => [c, uf].filter(Boolean).join("/");

function cliente(e: Empresa): Client {
  return {
    id: e.chave, name: e.nome, document: e.documento ?? "", email: e.email ?? "", phone: e.telefone ?? "",
    city: cidade(e.cidade, e.uf), system: NOME[e.sistema], plan: planoDe(e), amount: e.mensalidade ?? 0,
    due_day: e.validade ? Number(e.validade.slice(8, 10)) : 0, method: "Pix", status: situacao(e),
    created_at: (e.criado_em ?? "").slice(0, 10), canceled_at: null,
    rep_id: e.extras?.representante_id ? String(e.extras.representante_id) : null, accountant_id: null,
    internal: interna(e), trial: !!e.extras?.em_trial, valid_until: e.validade,
    logo: logoDe(e.sistema, e.id, e.extras?.tem_logo),
    billing: billingDe(e),
  };
}

const CICLOS_COBRANCA = ["mensal", "trimestral", "semestral", "anual"];
/** O que dá para mudar no plano: CSGourmet = tipo + nível + ciclo; CSEmite = tipo (tabela/combinado); CSEmp = só o valor. */
function billingDe(e: Empresa): Client["billing"] {
  const x = e.extras ?? {};
  if (e.sistema === "csgourmet") {
    const ciclo = String(x.ciclo ?? "");
    return { tipo: x.tipo_cliente === "antigo" ? "combinado" : "tabela", tier: x.tier ? String(x.tier).toLowerCase() : "premium",
      ciclo: CICLOS_COBRANCA.includes(ciclo) ? ciclo : "mensal", tabela: tabelaCsg };
  }
  if (e.sistema === "csemite") return { tipo: String(x.tipo ?? "").toLowerCase() === "parceiro" ? "combinado" : "tabela", tier: null, ciclo: null, tabela: {} };
  return undefined;
}

/** Como o pagamento entrou — mesma regra do painel atual (app/pagamentos-origem.js). */
function origemDe(p: { origem?: string; manual?: boolean; lancado_a_mao?: boolean; gateway?: string | null }): PaymentOrigin {
  if (p.origem === "boleto_auto") return "boleto_auto";
  if (p.manual || p.lancado_a_mao) return "manual";
  if (p.gateway === "sicoob") return "pix_auto";
  return "mercado_pago";
}
const METODO: Record<string, PaymentMethod> = {
  pix: "Pix", boleto: "Boleto", cartao: "Cartão", dinheiro: "Dinheiro", transferencia: "Transferência",
  cortesia: "Cortesia", mercadopago: "Mercado Pago", outro: "Outro",
};
function metodoDe(p: PagamentoPhp, origem: PaymentOrigin): PaymentMethod {
  if (origem === "pix_auto") return "Pix";
  if (origem === "boleto_auto") return "Boleto";
  if (origem === "mercado_pago") return "Mercado Pago";
  return METODO[p.metodo ?? ""] ?? "Outro";
}

function pagamento(p: PagamentoPhp, i: number): Payment {
  const origin = origemDe(p);
  return {
    id: p.manual_id ? `m${p.manual_id}` : `${p.sistema}:${p.empresa_id}:${p.quando}:${i}`,
    client_id: `${p.sistema}:${p.empresa_id}`, client_name: p.empresa_nome, system: NOME[p.sistema], plan: "",
    amount: p.valor, reference: p.quando.slice(0, 7), due_date: p.quando.slice(0, 10), paid_at: p.quando.slice(0, 10),
    method: metodoDe(p, origin), status: "pago", origin, net_amount: p.valor_liquido, months: p.meses ?? 1,
    note: p.observacao ?? "", posted_by: p.lancado_por ?? null, receipt: linkPainel(p.comprovante), canceled: false,
    logo: logoDe(p.sistema, p.empresa_id, p.tem_logo),
    manual_id: p.manual_id ?? null,
  };
}

// ---------------------------------------------------------------- endpoints
const filtroSistema = <T extends { system: SystemName }>(rows: T[], s: string | null) =>
  s && SYSTEMS.includes(s as SystemName) ? rows.filter((r) => r.system === s) : rows;

async function listarClientes(q: URLSearchParams): Promise<Client[]> {
  let rows = filtroSistema((await empresas()).map(cliente), q.get("system"));
  // contas internas só aparecem em Assinaturas & Clientes, e só com o toggle ligado lá
  if (q.get("internas") !== "1") rows = rows.filter((c) => !c.internal);
  const st = q.get("status"), rep = q.get("rep_id"), busca = q.get("q") ?? "";
  if (st) rows = rows.filter((c) => c.status === st);
  if (rep) rows = rows.filter((c) => (rep === "loja" ? !c.rep_id : c.rep_id === rep));
  // busca tolerante (sem acento, com erro de digitação, em qualquer ordem): lib/busca.ts
  if (busca.trim()) rows = filtrarBusca(rows, busca, (c) => `${c.name} ${c.document} ${c.city}`);
  return rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

async function listarPagamentos(q: URLSearchParams): Promise<Payment[]> {
  const [pags, emps] = await Promise.all([pagamentos(), empresas()]);
  let rows = filtroSistema(pags.map(pagamento), q.get("system"));
  {
    const internas = new Set(emps.filter(interna).map((e) => e.chave));
    rows = rows.filter((p) => !internas.has(p.client_id));
  }
  const st = q.get("status"), mt = q.get("method"), busca = q.get("q") ?? "";
  if (st) rows = rows.filter((p) => p.status === st);
  if (mt) rows = rows.filter((p) => p.method === mt);
  if (busca.trim()) rows = rows.filter((p) => casaBusca(p.client_name, busca));
  return rows;
}

function resumo(cs: Client[], recebidoMes: number): Summary {
  const base = cs.filter((c) => !c.internal && !c.trial);
  const vivos = base.filter((c) => c.status !== "cancelado");
  const atrasados = base.filter((c) => c.status === "atrasado");
  const mrr = round2(vivos.reduce((a, c) => a + c.amount, 0));
  const cancel = base.length - vivos.length;
  const mesAtual = hoje().slice(0, 7);
  return {
    mrr, arr: round2(mrr * 12), active_count: vivos.length, overdue_count: atrasados.length,
    overdue_amount: round2(atrasados.reduce((a, c) => a + c.amount, 0)), canceled_count: cancel,
    avg_ticket: vivos.length ? round2(mrr / vivos.length) : 0,
    churn_rate: base.length ? round2((cancel / base.length) * 100) : 0,
    default_rate: vivos.length ? round2((atrasados.length / vivos.length) * 100) : 0,
    received_month: round2(recebidoMes), expected_month: mrr,
    new_this_month: base.filter((c) => c.created_at.slice(0, 7) === mesAtual).length,
  };
}

const daSistema = (l: { sistema: SisId }, s: string | null) => !s || NOME[l.sistema] === s;

async function painel(q: URLSearchParams): Promise<Dashboard> {
  const s = q.get("system");
  const [cs, hist, pags] = await Promise.all([listarClientes(new URLSearchParams(s ? { system: s } : {})), historicoOuVazio(), pagamentos().catch(() => [] as PagamentoPhp[])]);
  const internasChaves = new Set((await empresas()).filter(interna).map((e) => e.chave));
  const linhas = hist.linhas.filter((l) => daSistema(l, s));
  const t = new Date();
  const mesAtual = hoje().slice(0, 7);
  const recebidoMes = linhas.filter((l) => l.quando.slice(0, 7) === mesAtual).reduce((a, l) => a + l.valor_bruto, 0);
  const summary = resumo(cs, recebidoMes);
  const cobraveis = cs.filter((c) => !c.internal && !c.trial && c.status !== "cancelado" && c.valid_until);
  const emDia = cobraveis.filter((c) => c.status === "ativo").length;
  const paid_rate = cobraveis.length ? round2((emDia / cobraveis.length) * 100) : 100;

  const trend = Array.from({ length: 12 }, (_, k) => {
    const [y, m] = somaMes(t.getFullYear(), t.getMonth() + 1, k - 11);
    const ref = `${y}-${pad(m)}`;
    const fim = `${ref}-${pad(ultimoDia(y, m))}`;
    return {
      month: ref, label: `${MES_CURTO[m - 1]}/${String(y).slice(2)}`,
      revenue: round2(linhas.filter((l) => l.quando.slice(0, 7) === ref).reduce((a, l) => a + l.valor_bruto, 0)),
      active: cs.filter((c) => !c.internal && c.status !== "cancelado" && (c.created_at || "0000") <= fim).length,
      paid_rate, overdue: 0,
    };
  });

  const alertas: Payment[] = cs
    .filter((c) => c.status === "atrasado" && !c.internal && !c.trial)
    .sort((a, b) => (a.valid_until ?? "").localeCompare(b.valid_until ?? ""))
    .slice(0, 6)
    .map((c) => ({
      id: `alerta:${c.id}`, client_id: c.id, client_name: c.name, system: c.system, plan: c.plan, amount: c.amount,
      reference: (c.valid_until ?? "").slice(0, 7), due_date: c.valid_until ?? "", paid_at: null, method: c.method,
      status: "atrasado", origin: "manual", net_amount: null, months: 1, note: "", posted_by: null, receipt: null, canceled: false,
    }));

  return {
    today: hoje(), summary,
    by_system: SYSTEMS.filter((n) => !s || n === s).map((n) => {
      const x = cs.filter((c) => c.system === n && !c.internal && !c.trial);
      return {
        system: n, mrr: round2(x.filter((c) => c.status !== "cancelado").reduce((a, c) => a + c.amount, 0)),
        active: x.filter((c) => c.status !== "cancelado").length, overdue: x.filter((c) => c.status === "atrasado").length,
        canceled: x.filter((c) => c.status === "cancelado").length,
      };
    }),
    // últimos 8 que entraram (sem contas internas)
    recent_payments: filtroSistema(pags.map(pagamento), s).filter((p) => !internasChaves.has(p.client_id)).slice(0, 8),
    alerts: alertas, trend, paid_rate,
    recent_clients: [...cs].filter((c) => c.created_at).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)
      .map((c) => ({ ...c, next_due: c.valid_until ?? "" })),
  };
}

const ROTULO_ORIGEM: Record<PaymentOrigin, string> = {
  pix_auto: "Pix automático", mercado_pago: "Mercado Pago", boleto_auto: "Boleto automático", manual: "Lançado à mão",
};

async function receita(q: URLSearchParams): Promise<RevenueReport> {
  const s = q.get("system");
  const per = (q.get("period") ?? "30d") as RevenueReport["period"];
  const dias = { "7d": 7, "30d": 30, "90d": 90, "1a": 365 }[per] ?? 30;
  const ini = new Date(); ini.setDate(ini.getDate() - (dias - 1));
  const de = iso(ini);
  const linhas = (await historicoOuVazio()).linhas.filter((l) => daSistema(l, s) && l.quando.slice(0, 10) >= de);
  const points: { label: string; value: number }[] = [];
  let acc = 0;
  if (per === "1a") {
    const t = new Date();
    for (let k = 11; k >= 0; k--) {
      const [y, m] = somaMes(t.getFullYear(), t.getMonth() + 1, -k);
      const ref = `${y}-${pad(m)}`;
      acc += linhas.filter((l) => l.quando.slice(0, 7) === ref).reduce((a, l) => a + l.valor_bruto, 0);
      points.push({ label: `${MES_CURTO[m - 1]}/${String(y).slice(2)}`, value: round2(acc) });
    }
  } else {
    for (let i = 0; i < dias; i++) {
      const d = new Date(ini); d.setDate(ini.getDate() + i);
      const dia = iso(d);
      acc += linhas.filter((l) => l.quando.slice(0, 10) === dia).reduce((a, l) => a + l.valor_bruto, 0);
      points.push({ label: `${dia.slice(8, 10)}/${dia.slice(5, 7)}`, value: round2(acc) });
    }
  }
  const total = round2(linhas.reduce((a, l) => a + l.valor_bruto, 0));
  // "Como entrou" sem Mercado Pago; o lançado à mão aparece dividido pela forma que foi lançada.
  const grupos = new Map<string, number>();
  for (const l of linhas) {
    const o = origemDe(l);
    if (o === "mercado_pago") continue;
    const rotulo = o === "manual" ? `À mão · ${l.metodo_rotulo || "Outro"}` : ROTULO_ORIGEM[o];
    if (/mercado ?pago/i.test(rotulo)) continue;
    grupos.set(rotulo, (grupos.get(rotulo) ?? 0) + l.valor_bruto);
  }
  const totalFormas = [...grupos.values()].reduce((a, v) => a + v, 0);
  const methods = [...grupos.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([method, v]) => ({ method, amount: round2(v), share: totalFormas ? round2((v / totalFormas) * 100) : 0 }));
  // por sistema (todo o recebido no período, de qualquer forma)
  const systems = SYSTEMS.map((n) => {
    const amount = round2(linhas.filter((l) => NOME[l.sistema] === n).reduce((a, l) => a + l.valor_bruto, 0));
    return { method: n, amount, share: total ? round2((amount / total) * 100) : 0 };
  }).filter((x) => x.amount > 0);
  return { period: per, total, points, methods, systems };
}

async function fechamento(q: URLSearchParams): Promise<Fechamento> {
  const { s, e, rotulo } = periodo(q.get("preset") ?? "este_mes", q.get("month"), q.get("start"), q.get("end"));
  const sys = q.get("system"), rep = q.get("rep"), plano = q.get("plan"), origem = q.get("origem") ?? "pix_auto";
  // Uma consulta só por período+sistema; representante e plano filtram aqui no navegador, então
  // trocar esses filtros é instantâneo. Só a lista de inadimplentes precisa do painel filtrado.
  const params: Record<string, string> = { de: s, ate: e };
  if (sys && sys in ID) params.sistema = ID[sys as SystemName];
  const repParam = rep ? (rep === "loja" ? "__loja__" : rep) : null;
  const [fin, vend, finRep, emps] = await Promise.all([
    financeiro(params),
    vendedores(),
    repParam ? financeiro({ ...params, representante: repParam }) : Promise.resolve(null),
    empresas().catch(() => [] as Empresa[]),
  ]);
  // o plano de cada linha é o REAL da empresa (nível + ciclo no CSGourmet; só o ciclo nos outros)
  const planoPorEmpresa = new Map(emps.map((x) => [x.chave, planoDe(x)]));
  const planoDaLinha = (l: LinhaPhp) => planoPorEmpresa.get(`${l.sistema}:${l.empresa_id}`) ?? "—";
  const planosDoPeriodo = [...new Set(fin.linhas.map(planoDaLinha).filter((p) => p !== "—"))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const lista: LinhaPagamento[] = fin.linhas
    .filter((l) => !rep || (rep === "loja" ? !l.representante_id : String(l.representante_id) === rep))
    .filter((l) => !plano || planoDaLinha(l) === plano)
    .map((l, i) => {
      const o = origemDe(l);
      return {
        id: `${l.sistema}:${l.empresa_id}:${l.quando}:${i}`, empresa_id: `${l.sistema}:${l.empresa_id}`, empresa_nome: l.empresa_nome,
        sistema: NOME[l.sistema], plano: planoDaLinha(l), quando: l.quando, origem: o,
        metodo: (o === "manual" ? (l.metodo_rotulo ?? "Manual") : o === "pix_auto" ? "Pix" : o === "boleto_auto" ? "Boleto" : "Mercado Pago") as PaymentMethod,
        bruto: l.valor_bruto, liquido: l.valor_liquido, liquido_estimado: l.liquido_estimado, comissao: l.comissao_valor ?? 0,
        fica: l.fica, representante_id: l.representante_id ? String(l.representante_id) : null, representante_nome: l.representante_nome,
        logo: logoDe(l.sistema, l.empresa_id, l.tem_logo),
        cidade: cidade(l.cidade ?? null, l.uf ?? null),
        comissao_pct: l.comissao_pct,
      };
    })
    .filter((l) => origem === "todos" || l.origem === origem)
    .sort((a, b) => b.quando.localeCompare(a.quando));

  const soma = (it: LinhaPagamento[]) => ({
    bruto: round2(it.reduce((a, i) => a + i.bruto, 0)), liquido: round2(it.reduce((a, i) => a + i.liquido, 0)),
    comissao: round2(it.reduce((a, i) => a + i.comissao, 0)), fica: round2(it.reduce((a, i) => a + i.fica, 0)), pagamentos: it.length,
  });

  const pctDe = new Map(vend.map((v) => [String(v.id), (v.comissao_pct ?? 0) / 100]));
  const chaves = rep ? [rep === "loja" ? null : rep] : [...new Set([...vend.map((v) => String(v.id)), ...lista.map((l) => l.representante_id)])];
  if (!rep && !chaves.includes(null)) chaves.push(null);
  const por_representante: LinhaRepresentante[] = chaves.map((k) => {
    const it = lista.filter((l) => l.representante_id === k);
    const nome = k === null ? "Loja (Calory)" : (vend.find((v) => String(v.id) === k)?.nome ?? it[0]?.representante_nome ?? "Representante");
    return {
      representante_id: k, nome, regiao: k === null ? "Vendas diretas" : "Representante",
      percentual: k === null ? 0 : (pctDe.get(k) ?? 0), ...soma(it), clientes_pagantes: new Set(it.map((i) => i.empresa_id)).size,
    };
  }).sort((a, b) => b.liquido - a.liquido);

  const por_sistema: LinhaSistema[] = SYSTEMS.filter((n) => !sys || n === sys).map((n) => ({ sistema: n, ...soma(lista.filter((l) => l.sistema === n)) }));

  const inadimplentes: Inadimplente[] = finRep
    ? finRep.inadimplentes.map((i) => ({
      empresa_id: `${i.sistema}:${i.empresa_id}`, empresa_nome: i.empresa_nome, sistema: NOME[i.sistema], plano: "—", cidade: i.cidade ?? "",
      mensalidade: i.mensalidade ?? 0, validade: i.validade,
    }))
    : [];

  const tot = soma(lista);
  return {
    hoje: hoje(), periodo: { inicio: s, fim: e, rotulo },
    totais: { ...tot, estimados: lista.filter((l) => l.liquido_estimado).length },
    por_representante, por_sistema, lista, inadimplentes, taxa_estimada: fin.taxa_pix ?? 0.0099, planos: planosDoPeriodo,
  };
}

async function representantes(q: URLSearchParams): Promise<RepresentativeStats[]> {
  const s = q.get("system");
  const [vend, cs] = await Promise.all([vendedores(), listarClientes(new URLSearchParams(s ? { system: s } : {}))]);
  return vend.map((v) => {
    const meus = cs.filter((c) => c.rep_id === String(v.id) && !c.internal);
    const vivos = meus.filter((c) => c.status !== "cancelado");
    const atras = meus.filter((c) => c.status === "atrasado");
    const rate = (v.comissao_pct ?? 0) / 100;
    const mrr = round2(vivos.reduce((a, c) => a + c.amount, 0));
    const by_system: Partial<Record<SystemName, number>> = {};
    for (const c of meus) by_system[c.system] = (by_system[c.system] ?? 0) + 1;
    return {
      id: String(v.id), name: v.nome, email: "", phone: "", region: "", commission_rate: rate,
      clients: meus.length, active: vivos.length, overdue: atras.length, mrr,
      overdue_amount: round2(atras.reduce((a, c) => a + c.amount, 0)), commission: round2(mrr * rate), by_system,
    };
  });
}

const SITUACAO: Record<string, ClientStatus> = { vencido: "atrasado", vence_breve: "ativo", em_dia: "ativo", trial: "ativo", sem_prazo: "ativo", sem_cobranca: "ativo" };

async function contadores(q: URLSearchParams): Promise<AccountantWithClients[]> {
  const busca = q.get("q") ?? "";
  const [r, todas] = await Promise.all([swr("contadores", () => phpGet<{ contadores: ContadorPhp[]; aguardando_escritorio?: ClienteContadorPhp[] }>("contadores.php")), empresas().catch(() => [] as Empresa[])]);
  // A carteira do escritório vem do CSEmite, onde um cliente do CSGourmet/CSEmp é só um registro "sombra". A empresa de
  // verdade é achada pela ligação (csemite_vinculo) ou pelo CNPJ, para mostrar o sistema, o plano e a validade certos.
  const dig = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
  const porChave = new Map(todas.map((e) => [e.chave, e]));
  const porVinculo = new Map(todas.filter((e) => e.extras?.csemite_vinculo).map((e) => [String(e.extras!.csemite_vinculo), e]));
  const porDoc = new Map<string, Empresa>();
  for (const e of todas) {
    const d = dig(e.documento);
    if (d && (!porDoc.has(d) || e.sistema !== "csemite")) porDoc.set(d, e);
  }
  const sis = q.get("system");
  const montar = (c: { id: string; interna: boolean; clientes: ClienteContadorPhp[] }): Client[] => c.clientes.map((x): Client => {
    // Empresa de parceiro (ex.: Empresarial): não é cliente de nenhum sistema da Calory; vive só aqui, com a logo da Calory.
    if (x.parceiro_api) {
      return {
        id: x.chave, name: x.nome, document: x.documento ?? "", email: "", phone: "", city: cidade(x.cidade, x.uf),
        system: "CSEmite", plan: "—", amount: 0, due_day: 0, method: "Pix", status: "ativo", created_at: "", canceled_at: null, rep_id: null,
        accountant_id: c.id === "aguardando" ? null : c.id, internal: false, trial: false, valid_until: null,
        via_parceiro: true, parceiro: x.parceiro ?? null,
      };
    }
    const real = porChave.get(x.chave) ?? porVinculo.get(x.chave) ?? porDoc.get(dig(x.documento));
    if (real) return { ...cliente(real), accountant_id: c.id };
    return {
      id: x.chave, name: x.nome, document: x.documento ?? "", email: "", phone: "", city: cidade(x.cidade, x.uf),
      system: "CSEmite", plan: "—", amount: x.cobranca?.valor ?? 0, due_day: 0, method: "Pix",
      status: SITUACAO[x.cobranca?.situacao ?? ""] ?? "ativo", created_at: "", canceled_at: null, rep_id: null,
      accountant_id: c.id, internal: c.interna, trial: x.cobranca?.situacao === "trial", valid_until: x.cobranca?.vence_em ?? null,
    };
  }).filter((x) => !sis || x.system === sis || !!x.via_parceiro);
  const lista: AccountantWithClients[] = r.contadores
    .filter((c) => !busca.trim() || casaBusca(c.nome, busca))
    .map((c) => {
      const clients = montar({ id: String(c.id), interna: c.interna, clientes: c.clientes });
      return {
        id: String(c.id), name: c.nome, document: "", contact: "", email: c.email ?? "", phone: "", city: "",
        mrr: round2(clients.reduce((a, x) => a + x.amount, 0)), overdue: clients.filter((x) => x.status === "atrasado").length, clients,
      };
    });
  // Empresas de parceiro que ainda não abriram o link de nenhum escritório: um grupo à parte, no fim da lista.
  const clientsEspera = montar({ id: "aguardando", interna: false, clientes: r.aguardando_escritorio ?? [] })
    .filter((x) => !busca.trim() || casaBusca(x.name, busca));
  if (clientsEspera.length) {
    lista.push({ id: "aguardando", name: "Aguardando escritório", document: "", contact: "", email: "", phone: "", city: "", mrr: 0, overdue: 0, clients: clientsEspera, waiting: true });
  }
  return lista;
}

/**
 * Quem pagou no mês anterior e ainda não pagou neste. Considera qualquer forma de entrada (Pix, boleto, à mão…):
 * a pergunta é "esse cliente já renovou?". Fora: contas internas, em teste grátis e inativas.
 */
async function renovacao(q: URLSearchParams): Promise<Renovacao> {
  const mes = /^\d{4}-\d{2}$/.test(q.get("mes") ?? "") ? (q.get("mes") as string) : hoje().slice(0, 7);
  const [y, m] = mes.split("-").map(Number);
  const [ya, ma] = somaMes(y, m, -1);
  const ant = `${ya}-${pad(ma)}`;
  const sis = q.get("system"), rep = q.get("rep");
  const [pags, emps] = await Promise.all([pagamentos(), empresas()]);
  const porChave = new Map(emps.map((e) => [e.chave, e]));
  const ultimoAnt = new Map<string, PagamentoPhp>();
  const pagouMes = new Set<string>();
  for (const p of pags) {
    const k = `${p.sistema}:${p.empresa_id}`;
    const e = porChave.get(k);
    if (!e || interna(e) || (sis && NOME[p.sistema] !== sis)) continue;
    const ref = p.quando.slice(0, 7);
    if (ref === mes) pagouMes.add(k);
    else if (ref === ant) {
      const a = ultimoAnt.get(k);
      if (!a || p.quando > a.quando) ultimoAnt.set(k, p);
    }
  }
  const t = hoje();
  const pendentes: NaoRenovou[] = [];
  let pagaram = 0, renovaram = 0;
  for (const [k, p] of ultimoAnt) {
    const e = porChave.get(k)!;
    if (e.extras?.em_trial || !e.ativo) continue;
    const repId = e.extras?.representante_id ? String(e.extras.representante_id) : null;
    if (rep && (rep === "loja" ? repId : repId !== rep)) continue;
    pagaram++;
    if (pagouMes.has(k)) { renovaram++; continue; }
    pendentes.push({
      empresa_id: k, nome: e.nome, sistema: NOME[e.sistema], plano: planoDe(e), cidade: cidade(e.cidade, e.uf),
      logo: logoDe(e.sistema, e.id, e.extras?.tem_logo), representante_id: repId,
      representante_nome: e.extras?.representante_nome ?? "Loja (Calory)", pago_em: p.quando.slice(0, 10), valor_pago: p.valor,
      mensalidade: e.mensalidade ?? 0, validade: e.validade,
      dias_atraso: e.validade && e.validade < t ? diasEntre(e.validade, t) : 0, telefone: e.telefone ?? "", email: e.email ?? "",
    });
  }
  // quem já está vencido primeiro (o mais antigo no topo), depois quem ainda está no prazo
  pendentes.sort((a, b) => b.dias_atraso - a.dias_atraso || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    mes, mes_anterior: ant, rotulo_mes: `${MESES[m - 1]}/${y}`, rotulo_anterior: `${MESES[ma - 1]}/${ya}`,
    pagaram_anterior: pagaram, renovaram, pendentes, valor_em_aberto: round2(pendentes.reduce((a, x) => a + (x.mensalidade || x.valor_pago), 0)),
  };
}

async function indicadores(q: URLSearchParams): Promise<Finance> {
  const s = q.get("system");
  const [cs, hist] = await Promise.all([listarClientes(new URLSearchParams(s ? { system: s } : {})), historicoOuVazio()]);
  const linhas = hist.linhas.filter((l) => daSistema(l, s));
  const t = new Date();
  const mesAtual = hoje().slice(0, 7);
  const summary = resumo(cs, linhas.filter((l) => l.quando.slice(0, 7) === mesAtual).reduce((a, l) => a + l.valor_bruto, 0));

  const mrr_history = Array.from({ length: 12 }, (_, k) => {
    const [y, m] = somaMes(t.getFullYear(), t.getMonth() + 1, k - 11);
    const ref = `${y}-${pad(m)}`;
    const doMes = linhas.filter((l) => l.quando.slice(0, 7) === ref);
    const por = (n: SystemName) => round2(doMes.filter((l) => NOME[l.sistema] === n).reduce((a, l) => a + l.valor_bruto, 0));
    const total = round2(doMes.reduce((a, l) => a + l.valor_bruto, 0));
    return { month: ref, label: `${MES_CURTO[m - 1]}/${String(y).slice(2)}`, CSGourmet: por("CSGourmet"), CSEmp: por("CSEmp"), CSEmite: por("CSEmite"), total, received: total };
  });

  const base = cs.filter((c) => !c.internal && !c.trial);
  const churn = SYSTEMS.filter((n) => !s || n === s).map((n) => {
    const x = base.filter((c) => c.system === n);
    const canc = x.filter((c) => c.status === "cancelado");
    return { system: n, churn_rate: x.length ? round2((canc.length / x.length) * 100) : 0, canceled: canc.length, lost_mrr: round2(canc.reduce((a, c) => a + c.amount, 0)) };
  });

  const atrasados = base.filter((c) => c.status === "atrasado" && c.valid_until);
  const delinquency = ([["1–30 dias", 1, 30], ["31–60 dias", 31, 60], ["61–90 dias", 61, 90], ["+90 dias", 91, 1e9]] as const).map(([bucket, lo, hi]) => {
    const it = atrasados.filter((c) => { const d = diasEntre(c.valid_until!, hoje()); return d >= lo && d <= hi; });
    return { bucket, count: it.length, amount: round2(it.reduce((a, c) => a + c.amount, 0)) };
  });

  const [y6, m6] = somaMes(t.getFullYear(), t.getMonth() + 1, -6);
  const novos = base.filter((c) => c.created_at >= `${y6}-${pad(m6)}-01` && c.status !== "cancelado").reduce((a, c) => a + c.amount, 0);
  const mrr = summary.mrr || 1;
  const growth = novos / 6 / mrr;
  const mchurn = summary.churn_rate / 100 / 6;
  const projection = Array.from({ length: 6 }, (_, i) => {
    const k = i + 1;
    const [py, pm] = somaMes(t.getFullYear(), t.getMonth() + 1, k);
    const proj = summary.mrr * (1 + growth - mchurn) ** k;
    return {
      month: `${py}-${pad(pm)}`, label: `${MES_CURTO[pm - 1]}/${String(py).slice(2)}`, projected: round2(proj),
      optimistic: round2(summary.mrr * (1 + growth * 1.5 - mchurn * 0.5) ** k),
      pessimistic: round2(summary.mrr * (1 + growth * 0.5 - mchurn * 1.5) ** k),
      expected_cash: round2(proj * (1 - summary.default_rate / 100)),
    };
  });

  return { today: hoje(), summary, mrr_history, projection, churn, delinquency, growth_rate: round2(growth * 100), monthly_churn: round2(mchurn * 100) };
}

async function pagamentosDoCliente(id: string): Promise<Payment[]> {
  const [sis, emp] = id.split(":");
  return (await pagamentos()).filter((p) => p.sistema === sis && String(p.empresa_id) === emp).map(pagamento);
}

// ---------------------------------------------------------------- escrita
const SO_LEITURA = "Isto ainda não é salvo por aqui: use o painel atual para esta alteração.";

/** Troca a validade da licença no produto certo — as mesmas ações que a ficha do painel usa. */
async function salvarValidade(chave: string, data: string) {
  const [sis, idTxt] = chave.split(":");
  const id = Number(idTxt);
  if (data !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new ApiError(400, null, "Data inválida.");
  if (sis === "csgourmet") await phpPost("acoes-csgourmet.php", { acao: "validade", empresa_id: id, validade: data });
  else if (sis === "csemite") await phpPost("acoes-csemite.php", { acao: "assinatura", empresa_id: id, assinatura_ate: data });
  else if (sis === "csemp") await phpPost("acoes-csemp.php", { acao: "assinatura", empresa_id: id, assinatura_ate: data });
  else throw new ApiError(400, null, "Sistema desconhecido.");
}

/** Inativar, conta interna (teste) e representante: moram na tabela `marcacoes` do próprio painel (api/marcar.php). */
async function salvarMarcacao(chave: string, body: Record<string, unknown>) {
  const [sis, idTxt] = chave.split(":");
  const m: Record<string, unknown> = { sistema: sis, id: Number(idTxt) };
  if (body.status === "cancelado") m.inativo = true;
  else if (body.status === "ativo") m.inativo = false;
  if (typeof body.internal === "boolean") m.teste = body.internal;
  if (typeof body.rep_id === "string") m.representante_id = body.rep_id === "" ? null : Number(body.rep_id);
  if (Object.keys(m).length > 2) await phpPost("marcar.php", m);
}

/**
 * Plano e mensalidade, do jeito que o painel atual grava:
 *  - CSGourmet: ação "billing" (tipo tabela/combinado, nível, ciclo e, no combinado, o valor);
 *  - CSEmite: ação "assinatura" (tipo cliente/parceiro e mensalidade combinada);
 *  - CSEmp: só a mensalidade.
 */
async function salvarPlano(chave: string, body: Record<string, unknown>) {
  const [sis, idTxt] = chave.split(":");
  const id = Number(idTxt);
  const valor = typeof body.amount === "number" ? body.amount : undefined;
  if (valor !== undefined && !(valor >= 0)) throw new ApiError(400, null, "Valor inválido.");
  const tipo = body.plan_tipo as "tabela" | "combinado" | undefined;
  const tier = typeof body.plan_tier === "string" ? body.plan_tier : undefined;
  const ciclo = typeof body.plan_ciclo === "string" ? body.plan_ciclo : undefined;
  if (valor === undefined && !tipo && !tier && !ciclo) return;
  const atual = (await empresas()).find((e) => e.chave === chave);
  const b = atual ? billingDe(atual) : undefined;
  if (sis === "csemp") {
    if (valor !== undefined) await phpPost("acoes-csemp.php", { acao: "assinatura", empresa_id: id, mensalidade: valor });
  } else if (sis === "csemite") {
    const payload: Record<string, unknown> = { acao: "assinatura", empresa_id: id };
    const t = tipo ?? b?.tipo ?? "tabela";
    if (tipo) payload.tipo = tipo === "combinado" ? "parceiro" : "cliente";
    if (valor !== undefined && t === "combinado") payload.mensalidade = valor;
    if (Object.keys(payload).length > 2) await phpPost("acoes-csemite.php", payload);
  } else if (sis === "csgourmet") {
    const t = tipo ?? b?.tipo ?? "tabela";
    const payload: Record<string, unknown> = {
      acao: "billing", empresa_id: id, tipo_cliente: t === "combinado" ? "antigo" : "novo",
      plano_tier: tier ?? b?.tier ?? "premium", plano: ciclo ?? b?.ciclo ?? "mensal",
    };
    if (t === "combinado") payload.mensalidade_personalizada = valor ?? atual?.mensalidade ?? 0;
    await phpPost("acoes-csgourmet.php", payload);
  }
}

async function atualizarCliente(chave: string, body: Record<string, unknown>): Promise<Client> {
  // contador ainda não se salva por aqui (fica no painel atual)
  const outros = Object.keys(body).filter((k) => !["valid_until", "status", "internal", "rep_id", "amount", "plan_tipo", "plan_tier", "plan_ciclo"].includes(k));
  if (outros.length) throw new ApiError(405, null, SO_LEITURA);
  await salvarPlano(chave, body);
  if (typeof body.valid_until === "string") await salvarValidade(chave, body.valid_until);
  await salvarMarcacao(chave, body);
  // relê do painel para a tela mostrar o que ficou gravado de verdade
  descartar("empresas");
  const atual = (await empresas()).find((e) => e.chave === chave);
  if (!atual) throw new ApiError(404, null, "Empresa não encontrada depois de salvar.");
  return cliente(atual);
}

const METODO_CHAVE: Record<string, string> = {
  Pix: "pix", Boleto: "boleto", Dinheiro: "dinheiro", "Cartão": "cartao", "Transferência": "transferencia",
  Cortesia: "cortesia", "Mercado Pago": "mercadopago", Outro: "outro",
};

/** Lança um pagamento recebido (pagamentos-manuais.php) e, se pedido, já estende a validade — igual à ficha do painel. */
async function lancarPagamento(chave: string, b: Record<string, unknown>): Promise<{ client: Client; settled: number; valid_until: string }> {
  const [sis, idTxt] = chave.split(":");
  const metodo = METODO_CHAVE[String(b.method)] ?? "outro";
  const payload: Record<string, unknown> = {
    acao: "lancar", sistema: sis, empresa_id: Number(idTxt), metodo, meses: b.months, pago_em: b.paid_at,
    valor: metodo === "cortesia" ? 0 : b.amount, observacao: typeof b.note === "string" ? b.note : "",
  };
  if (typeof b.net === "number" && b.net > 0) payload.valor_liquido = b.net;
  await phpPost("pagamentos-manuais.php", payload);
  // o pagamento já entrou; se a validade falhar, o erro aparece e dá para ajustar na aba Licença
  if (typeof b.valid_until === "string" && b.valid_until) await salvarValidade(chave, b.valid_until);
  descartar("pagamentos", "financeiro", "empresas");
  const atual = (await empresas()).find((e) => e.chave === chave);
  if (!atual) throw new ApiError(404, null, "Empresa não encontrada depois de lançar.");
  return { client: cliente(atual), settled: 0, valid_until: atual.validade ?? "" };
}

/** Cancela um pagamento LANÇADO À MÃO (não apaga: sai das contas). Automáticos não se cancelam. */
async function cancelarPagamento(id: string): Promise<{ ok: true }> {
  const p = (await pagamentos()).find((x, i) => pagamento(x, i).id === id);
  if (!p) throw new ApiError(404, null, "Pagamento não encontrado. Atualize a página.");
  const o = origemDe(p);
  if (o !== "manual" || !p.manual_id) throw new ApiError(400, null, "Só dá para cancelar pagamento lançado à mão; os automáticos não.");
  await phpPost("pagamentos-manuais.php", { acao: "cancelar", id: p.manual_id });
  descartar("pagamentos", "financeiro", "empresas");
  return { ok: true };
}

/** O sininho: licenças vencidas, que vencem em 7 dias e o que entrou sozinho (Pix/boleto automático). */
export interface Avisos {
  vencidas: { client: Client; dias: number }[];
  vencendo: { client: Client; dias: number }[];
  entradas: Payment[];
}
async function avisos(): Promise<Avisos> {
  const h = hoje();
  const cs = (await empresas()).map(cliente).filter((c) => !c.internal && !c.trial && c.status !== "cancelado" && c.valid_until);
  const dias = (c: Client) => diasEntre(h, c.valid_until!);
  const vencidas = cs.filter((c) => dias(c) < 0).map((client) => ({ client, dias: -dias(client) })).sort((a, b) => a.dias - b.dias);
  const vencendo = cs.filter((c) => dias(c) >= 0 && dias(c) <= 7).map((client) => ({ client, dias: dias(client) })).sort((a, b) => a.dias - b.dias);
  // sem a permissão "receita" o painel não mostra pagamentos: o sininho fica só com as licenças
  const pags = await pagamentos().catch(() => [] as PagamentoPhp[]);
  const internas = new Set((await empresas()).filter(interna).map((e) => e.chave));
  const entradas = pags.map(pagamento)
    .filter((p) => (p.origin === "pix_auto" || p.origin === "boleto_auto") && !internas.has(p.client_id))
    .slice(0, 12);
  return { vencidas, vencendo, entradas };
}

/** Topo do app: só o que precisa (MRR e atrasadas) — sem esperar o financeiro pesado. */
async function resumoTopo(): Promise<{ mrr: number; overdue_count: number }> {
  const cs = (await empresas()).map(cliente).filter((c) => !c.internal && !c.trial);
  const vivos = cs.filter((c) => c.status !== "cancelado");
  return { mrr: round2(vivos.reduce((a, c) => a + c.amount, 0)), overdue_count: cs.filter((c) => c.status === "atrasado").length };
}

// ---------------------------------------------------------------- roteador
export async function route<T>(method: string, path: string, body?: unknown): Promise<T> {
  const url = new URL(path, "http://x");
  const q = url.searchParams;
  const p = url.pathname;
  if (method === "PATCH") {
    const m = p.match(/^\/clients\/([^/]+)$/);
    if (m) return (await atualizarCliente(decodeURIComponent(m[1]), (body ?? {}) as Record<string, unknown>)) as T;
  }
  if (method === "POST") {
    const m = p.match(/^\/payments\/([^/]+)\/cancel$/);
    if (m) return (await cancelarPagamento(decodeURIComponent(m[1]))) as T;
    const mp = p.match(/^\/clients\/([^/]+)\/manual-payment$/);
    if (mp) return (await lancarPagamento(decodeURIComponent(mp[1]), (body ?? {}) as Record<string, unknown>)) as T;
  }
  if (method === "GET" && p === "/shell") return (await resumoTopo()) as T;
  if (method === "GET" && p === "/avisos") return (await avisos()) as T;
  if (method !== "GET") throw new ApiError(405, null, SO_LEITURA);
  const r = await (async () => {
    if (p === "/dashboard") return painel(q);
    if (p === "/revenue") return receita(q);
    if (p === "/clients") return listarClientes(q);
    if (p === "/payments") return listarPagamentos(q);
    if (p === "/fechamento") return fechamento(q);
    if (p === "/renovacao") return renovacao(q);
    if (p === "/finance") return indicadores(q);
    if (p === "/representatives") return representantes(q);
    if (p === "/accountants") return contadores(q);
    const m = p.match(/^\/clients\/(.+)\/payments$/);
    if (m) return pagamentosDoCliente(decodeURIComponent(m[1]));
    throw new ApiError(404, null, `Rota ${p} não existe no painel.`);
  })();
  return r as T;
}

