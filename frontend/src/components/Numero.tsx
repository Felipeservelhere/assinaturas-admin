import { useEffect, useRef, useState } from "react";

/** Número que "conta" até o valor novo (como nos cartões da Visão Geral). Respeita "reduzir movimento". */
export function Numero({ valor, formato, ms = 650 }: { valor: number; formato: (n: number) => string; ms?: number }) {
  const [v, setV] = useState(valor);
  const de = useRef(valor);
  useEffect(() => {
    const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduzir || de.current === valor) { de.current = valor; setV(valor); return; }
    const ini = de.current, t0 = performance.now();
    let raf = 0;
    const passo = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3); // desacelera no fim
      const atual = ini + (valor - ini) * e;
      de.current = atual;
      setV(atual);
      if (k < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [valor, ms]);
  return <>{formato(v)}</>;
}
