/*
 * Busca "do jeito que a pessoa digita": sem acento, maiúscula ou ordem das palavras, e tolerante
 * a erro de digitação — "emprio" acha "Empório Massas", "masas emporio" também, "pizaria bela"
 * acha "Pizzaria Bella", e CNPJ/CPF casa só pelos números.
 *
 * Cada palavra digitada precisa casar com alguma palavra do texto, por um destes caminhos:
 *   1. começo ou pedaço da palavra ("emp" → "empório"), ou abreviação ("wl" → "wilian");
 *   2. as letras na ordem, com no máximo 2 sobrando no meio ("emprio" → "emporio");
 *   3. até 1 erro (palavras curtas) ou 2 erros (7+ letras): letra trocada, a mais, a menos ou
 *      duas vizinhas invertidas ("emporoi" → "emporio").
 */

export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const digitos = (s: string) => s.replace(/\D/g, "");

/** Distância de edição com transposição (Damerau), parando cedo quando passa do limite. */
function distancia(a: string, b: string, limite: number): number {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  const m = a.length, n = b.length;
  let ant2: number[] = [], ant: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let menor = i;
    for (let j = 1; j <= n; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, ant2[j - 2] + 1);
      cur[j] = v;
      if (v < menor) menor = v;
    }
    if (menor > limite) return limite + 1;
    ant2 = ant; ant = cur;
  }
  return ant[n];
}

/** As letras de `q` aparecem na ordem em `w`, com no máximo `folga` letras extras entre elas. */
function emOrdem(q: string, w: string, folga = 2): boolean {
  if (q.length < 3) return false;
  let i = 0, pulos = 0;
  for (let j = 0; j < w.length && i < q.length; j++) {
    if (w[j] === q[i]) i++;
    else if (i > 0) pulos++;
  }
  return i === q.length && pulos <= folga;
}

/** Abreviação: mesma primeira letra e as outras na ordem, em qualquer distância ("wl" → "wilian"). */
function abreviacao(q: string, w: string): boolean {
  if (q.length < 2 || q[0] !== w[0] || q.length > w.length) return false;
  let i = 1;
  for (let j = 1; j < w.length && i < q.length; j++) if (w[j] === q[i]) i++;
  return i === q.length;
}

/** Uma palavra digitada casa com uma palavra do texto? */
function palavraCasa(q: string, w: string): boolean {
  if (w.includes(q)) return true;
  if (abreviacao(q, w)) return true;
  if (q.length >= 3 && emOrdem(q, w)) return true;
  if (q.length < 4) return false;
  const limite = q.length >= 7 ? 2 : 1;
  // compara com a palavra inteira e com o começo dela (quem digita costuma parar no meio)
  if (distancia(q, w, limite) <= limite) return true;
  return w.length > q.length && distancia(q, w.slice(0, q.length), limite) <= limite;
}

/** O texto casa com a busca? (todas as palavras digitadas precisam casar) */
export function casaBusca(texto: string, busca: string): boolean {
  const q = normalizar(busca);
  if (!q) return true;
  // CNPJ/CPF/telefone: só números
  const qd = digitos(busca);
  if (qd.length >= 4 && qd.length === busca.replace(/[\s./-]/g, "").length && digitos(texto).includes(qd)) return true;
  const palavras = normalizar(texto).split(" ");
  const junto = palavras.join("");
  // iniciais das palavras: "wl" acha "Wagner Lima"
  const iniciais = palavras.map((w) => w[0] ?? "").join("");
  return q.split(" ").every((t) => junto.includes(t) || (t.length >= 2 && /^[a-z]+$/.test(t) && iniciais.includes(t)) || palavras.some((w) => palavraCasa(t, w)));
}

/** Filtra e põe primeiro o que casa "mais direto" (começo do nome > pedaço > com erro). */
export function filtrarBusca<T>(itens: T[], busca: string, texto: (x: T) => string): T[] {
  if (!normalizar(busca)) return itens;
  const q = normalizar(busca);
  const nota = (x: T) => {
    const t = normalizar(texto(x));
    return t.startsWith(q) ? 0 : t.includes(q) ? 1 : 2;
  };
  return itens.filter((x) => casaBusca(texto(x), busca)).map((x, i) => ({ x, i, n: nota(x) }))
    .sort((a, b) => a.n - b.n || a.i - b.i).map((o) => o.x);
}
