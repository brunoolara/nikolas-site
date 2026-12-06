// O painel instalado no iPhone (tela de início), iOS 26: depois que o teclado
// abre e fecha, o iOS às vezes não devolve a tela inteira. A área onde ele
// prende o que é fixo fica deslocada mais ou menos a altura do teclado. Ao
// rolar, a cápsula de baixo sobe para o meio da tela e o cabeçalho verde some
// em cima, e fica assim até fechar o aplicativo (print do Bruno, 06/12/2026).
// É um bug do WebKit: depois do teclado, o visualViewport fica com o
// offsetTop e a height errados (fórum da Apple, thread 800125).
//
// O conserto mede quanto essa área saiu do lugar e devolve a diferença em
// duas variáveis CSS: --p-desvio-topo e --p-desvio-baixo. O painel.css usa as
// duas no cabeçalho, na cápsula, na barra de salvar e nas folhas. Só age no
// iPhone/iPad com o painel instalado, sem zoom e sem campo de texto em foco
// (com o teclado aberto, o iOS cuida). Fora desse caso as duas ficam em 0 e
// nada muda.

import { useEffect, type RefObject } from "react";

const SEM_TECLADO = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"]);

/** Um campo em foco que abre o teclado (ou a roleta do select). */
function abreTeclado(el: Element | null) {
  if (!el) return false;
  if (el instanceof HTMLInputElement) return !SEM_TECLADO.has(el.type);
  return el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable;
}

function painelInstaladoNoIOS() {
  const ios =
    /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const instalado =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && instalado;
}

/**
 * `sonda`: um elemento invisível com a classe .p-sonda (fixo, inset 0). Ele
 * ocupa a mesma área que o iOS usa para o que é fixo, então a altura dele é a
 * altura dessa área, mesmo quando ela não bate com a tela. Fica dentro do
 * .painel: filho direto do body o painel.css esconde.
 */
export function useTelaNoLugar(sonda: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const vv = window.visualViewport;
    const area = sonda.current;
    if (!vv || !area || !painelInstaladoNoIOS()) return;

    const raiz = document.documentElement;

    let topo = 0;
    let baixo = 0;
    let quadro = 0;

    const medir = () => {
      quadro = 0;
      let t = 0;
      let b = 0;
      if (!abreTeclado(document.activeElement) && Math.abs(vv.scale - 1) < 0.01) {
        // onde começa a tela de verdade, medido do alto da área fixa
        t = vv.offsetTop;
        // onde ela termina, menos onde termina a área fixa
        b = vv.offsetTop + window.innerHeight - area.offsetHeight;
      }
      t = Math.abs(t) < 1 ? 0 : Math.round(t);
      b = Math.abs(b) < 1 ? 0 : Math.round(b);
      if (t !== topo) {
        topo = t;
        if (t) raiz.style.setProperty("--p-desvio-topo", `${t}px`);
        else raiz.style.removeProperty("--p-desvio-topo");
      }
      if (b !== baixo) {
        baixo = b;
        if (b) raiz.style.setProperty("--p-desvio-baixo", `${b}px`);
        else raiz.style.removeProperty("--p-desvio-baixo");
      }
    };
    const pedir = () => {
      if (!quadro) quadro = requestAnimationFrame(medir);
    };

    const opcoes = { passive: true } as const;
    vv.addEventListener("resize", pedir, opcoes);
    vv.addEventListener("scroll", pedir, opcoes);
    window.addEventListener("scroll", pedir, opcoes);
    window.addEventListener("resize", pedir, opcoes);
    window.addEventListener("pageshow", pedir, opcoes);
    document.addEventListener("focusin", pedir, opcoes);
    document.addEventListener("focusout", pedir, opcoes);
    document.addEventListener("visibilitychange", pedir, opcoes);
    pedir();

    return () => {
      cancelAnimationFrame(quadro);
      vv.removeEventListener("resize", pedir);
      vv.removeEventListener("scroll", pedir);
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      window.removeEventListener("pageshow", pedir);
      document.removeEventListener("focusin", pedir);
      document.removeEventListener("focusout", pedir);
      document.removeEventListener("visibilitychange", pedir);
      raiz.style.removeProperty("--p-desvio-topo");
      raiz.style.removeProperty("--p-desvio-baixo");
    };
  }, [sonda]);
}
