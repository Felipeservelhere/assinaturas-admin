import { useSyncExternalStore } from "react";

// "Mostrar contas internas" (teste/developer/uso próprio). Padrão: escondidas. Fica salvo no
// navegador e vale para o app todo; o adapter lê o valor em cada consulta.
const CHAVE = "cshub:mostrar-internas";
const ouvintes = new Set<() => void>();

let valor = (() => {
  try {
    return localStorage.getItem(CHAVE) === "1";
  } catch {
    return false;
  }
})();

export const mostrarInternas = () => valor;

export function setMostrarInternas(v: boolean) {
  valor = v;
  try {
    localStorage.setItem(CHAVE, v ? "1" : "0");
  } catch { /* modo privado: só nesta aba */ }
  ouvintes.forEach((f) => f());
}

export function useMostrarInternas(): [boolean, (v: boolean) => void] {
  const v = useSyncExternalStore(
    (f) => { ouvintes.add(f); return () => ouvintes.delete(f); },
    () => valor,
  );
  return [v, setMostrarInternas];
}
