// O código de barras do boleto lido de uma foto. Sem servidor e sem
// biblioteca: o boleto usa o "2 de 5 intercalado" (ITF) com 44 dígitos, um
// formato simples o bastante para ler aqui, e os dígitos verificadores dizem
// se a leitura está certa. Leitura que não fecha o dígito é descartada.
//
// Como lê: traça várias linhas retas pela imagem (deitadas, em pé e um pouco
// tortas), acha onde passa de claro para escuro e mede a largura de cada
// barra e espaço. No ITF cada dígito tem 5 barras (ou 5 espaços), 2 largas e
// 3 finas; as 2 mais largas de cada grupo são as largas, então a escala da
// foto não importa. Só vale o código que aparecer igual em duas linhas.

// 1 = largo. Índice = dígito.
const PADROES = ["00110", "10001", "01001", "11000", "00101", "10100", "01100", "00011", "10010", "01010"];

/** Módulo 10 do boleto: pesos 2 e 1 da direita para a esquerda, somando os algarismos de cada produto. */
function mod10(numero: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i--) {
    const p = Number(numero[i]) * peso;
    soma += p > 9 ? p - 9 : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

/** Soma do módulo 11: pesos de 2 a 9 da direita para a esquerda. */
function soma11(numero: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i--) {
    soma += Number(numero[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  return soma;
}

/** Dígito geral do boleto bancário (posição 5). */
function dvBanco(semDv: string): number {
  const r = 11 - (soma11(semDv) % 11);
  return r === 0 || r === 10 || r === 11 ? 1 : r;
}

/** Dígito de conta de consumo e tributo (começam por 8): módulo 10 ou 11, conforme o 3º número. */
function dvArrecadacao(numero: string, modulo11: boolean): number {
  if (!modulo11) return mod10(numero);
  const r = soma11(numero) % 11;
  return r === 0 || r === 1 ? 0 : 11 - r;
}

/** O código de barras (44 números) confere com o dígito verificador? */
export function barrasValidas(b: string): boolean {
  if (!/^\d{44}$/.test(b)) return false;
  if (b[0] === "8") {
    if (!"6789".includes(b[2])) return false;
    return dvArrecadacao(b.slice(0, 3) + b.slice(4), b[2] === "8" || b[2] === "9") === Number(b[3]);
  }
  return dvBanco(b.slice(0, 4) + b.slice(5)) === Number(b[4]);
}

/**
 * A linha digitável (47 números no boleto, 48 nas contas de consumo) do
 * código de barras, como no papel. null se o código não fecha o dígito.
 */
export function linhaDoCodigoDeBarras(b: string): string | null {
  if (!barrasValidas(b)) return null;
  if (b[0] === "8") {
    const modulo11 = b[2] === "8" || b[2] === "9";
    return [0, 11, 22, 33]
      .map((i) => b.slice(i, i + 11))
      .map((bloco) => bloco + dvArrecadacao(bloco, modulo11))
      .join("");
  }
  const campos = [b.slice(0, 4) + b.slice(19, 24), b.slice(24, 34), b.slice(34, 44)];
  return campos.map((c) => c + mod10(c)).join("") + b[4] + b.slice(5, 19);
}

// ── Leitura da imagem ─────────────────────────────────────────────────────

/** Dígito de 5 larguras (barras ou espaços), ou -1. */
function digito(l: number[]): number {
  const ordem = [...l].sort((a, b) => b - a);
  // tem que haver um salto entre as 2 largas e as 3 finas. Em foto pequena
  // (WhatsApp, ~1600 pixels) a larga chega a medir só 1,3 vez a fina; o
  // dígito verificador do boleto recusa qualquer número trocado.
  if (ordem[1] < 1.2 * ordem[2]) return -1;
  const corte = (ordem[1] + ordem[2]) / 2;
  return PADROES.indexOf(l.map((x) => (x > corte ? "1" : "0")).join(""));
}

/** Os 44 dígitos a partir da barra `i`, ou null. */
function decodificar(larg: number[], i: number): string | null {
  // início (4 finas) + 22 pares de dígitos (10 cada) + fim (larga, fina, fina)
  if (i + 227 > larg.length) return null;
  // testes baratos primeiro: quase toda posição falha aqui. Barra com barra e
  // espaço com espaço: na foto borrada a tinta engorda as barras.
  const [a, b, c, d] = [larg[i], larg[i + 1], larg[i + 2], larg[i + 3]];
  if (Math.max(a, c) > 1.6 * Math.min(a, c) || Math.max(b, d) > 1.6 * Math.min(b, d)) return null;
  if (Math.max(a, b, c, d) > 2.5 * Math.min(a, b, c, d)) return null;
  const [larga, f1, f2] = [larg[i + 224], larg[i + 225], larg[i + 226]];
  if (larga < 1.5 * f1 || larga < 1.5 * f2) return null;
  const fina = (a + b + c + d) / 4;
  let numeros = "";
  for (let p = 0; p < 22; p++) {
    const base = i + 4 + p * 10;
    const barras = [0, 2, 4, 6, 8].map((k) => larg[base + k]);
    const espacos = [1, 3, 5, 7, 9].map((k) => larg[base + k]);
    // nenhum elemento muito menor que a barra fina do início (ruído)
    if (Math.min(...barras, ...espacos) < 0.4 * fina) return null;
    const x = digito(barras);
    const y = digito(espacos);
    if (x < 0 || y < 0) return null;
    numeros += `${x}${y}`;
  }
  return barrasValidas(numeros) ? numeros : null;
}

/** Larguras de barras e espaços ao longo de um perfil de claridade; `escuro` diz a cor do primeiro. */
function elementos(perfil: Float32Array): { larg: number[]; escuroPrimeiro: boolean } {
  const n = perfil.length;
  // limiar local: média móvel numa janela larga (várias barras)
  const janela = Math.max(20, Math.round(n / 30));
  const acum = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) acum[k + 1] = acum[k] + perfil[k];
  const limiar = (k: number) => {
    const a = Math.max(0, k - janela);
    const b = Math.min(n, k + janela + 1);
    return (acum[b] - acum[a]) / (b - a);
  };
  const larg: number[] = [];
  let escuro = perfil[0] < limiar(0);
  const escuroPrimeiro = escuro;
  let ultimaBorda = 0;
  for (let k = 1; k < n; k++) {
    const t = limiar(k);
    const agora = perfil[k] < t;
    if (agora === escuro) continue;
    // borda entre k-1 e k, com fração pela interpolação
    const v0 = perfil[k - 1] - t;
    const v1 = perfil[k] - t;
    const borda = k - 1 + (v0 === v1 ? 0.5 : v0 / (v0 - v1));
    larg.push(borda - ultimaBorda);
    ultimaBorda = borda;
    escuro = agora;
  }
  return { larg, escuroPrimeiro };
}

/**
 * Outra leitura do mesmo perfil, pelos picos: cada barra é um vale e cada
 * espaço um pico, e a borda fica no meio do caminho entre os dois. Pega o
 * espaço fino entre duas barras largas quando a foto está borrada e ele nem
 * chega a ficar claro de verdade (o limiar da média não vê).
 */
function elementosPorPicos(perfil: Float32Array, fracao: number): { larg: number[]; escuroPrimeiro: boolean } {
  const n = perfil.length;
  let min = 255;
  let max = 0;
  for (let k = 0; k < n; k++) {
    min = Math.min(min, perfil[k]);
    max = Math.max(max, perfil[k]);
  }
  const delta = (max - min) * fracao;
  // vales e picos alternados, com histerese de `delta` para não pegar ruído
  const extremos: number[] = [];
  let subindo = perfil[1] >= perfil[0];
  let candidato = 0;
  for (let k = 1; k < n; k++) {
    if (subindo ? perfil[k] > perfil[candidato] : perfil[k] < perfil[candidato]) candidato = k;
    else if (Math.abs(perfil[k] - perfil[candidato]) > delta) {
      extremos.push(candidato);
      subindo = !subindo;
      candidato = k;
    }
  }
  // o último pico (a margem clara depois do código) não tem queda depois para se confirmar
  if (extremos.length && Math.abs(perfil[candidato] - perfil[extremos[extremos.length - 1]]) > delta)
    extremos.push(candidato);
  if (extremos.length < 3) return { larg: [], escuroPrimeiro: true };
  // borda entre um vale e um pico: onde o perfil cruza a média dos dois
  const bordas: number[] = [];
  for (let e = 0; e + 1 < extremos.length; e++) {
    const a = extremos[e];
    const b = extremos[e + 1];
    const meio = (perfil[a] + perfil[b]) / 2;
    let k = a;
    while (k < b && (perfil[k + 1] - meio) * (perfil[a] - meio) > 0) k++;
    const v0 = perfil[k] - meio;
    const v1 = perfil[k + 1] - meio;
    bordas.push(k + (v0 === v1 ? 0.5 : v0 / (v0 - v1)));
  }
  const larg: number[] = [];
  for (let e = 1; e < bordas.length; e++) larg.push(bordas[e] - bordas[e - 1]);
  // o primeiro elemento medido fica entre a 1ª e a 2ª borda: o do 2º extremo
  const escuroPrimeiro = perfil[extremos[1]] < perfil[extremos[0]];
  return { larg, escuroPrimeiro };
}

/** Procura o código numa sequência de larguras, nos dois sentidos. */
function procurar(larg: number[], escuroPrimeiro: boolean): string | null {
  for (const sentido of [larg, [...larg].reverse()]) {
    // o primeiro elemento do sentido invertido é escuro se o número de elementos e a cor batem
    const primeiroEscuro = sentido === larg ? escuroPrimeiro : escuroPrimeiro === (larg.length % 2 === 1);
    for (let i = primeiroEscuro ? 0 : 1; i < sentido.length; i += 2) {
      const lido = decodificar(sentido, i);
      if (lido) return lido;
    }
  }
  return null;
}

/**
 * Lê o código de barras de um boleto numa imagem em tons de cinza (0 a 255,
 * uma posição por pixel). Devolve os 44 números conferidos, ou null.
 */
export function lerBarras(cinza: ArrayLike<number>, largura: number, altura: number): string | null {
  const pixel = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const i = y0 * largura + x0;
    const a = cinza[i];
    const b = x0 + 1 < largura ? cinza[i + 1] : a;
    const c = y0 + 1 < altura ? cinza[i + largura] : a;
    const d = x0 + 1 < largura && y0 + 1 < altura ? cinza[i + largura + 1] : c;
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };

  const cx = largura / 2;
  const cy = altura / 2;
  const raio = Math.hypot(largura, altura) / 2;
  const vistos = new Map<string, number>();
  // deitado e em pé primeiro; depois um pouco tortos, de 2 em 2 graus (a
  // linha precisa correr dentro da faixa do código, que é baixa e comprida)
  const angulos = [0, 90];
  for (let a = 2; a <= 12; a += 2) angulos.push(-a, a, 90 - a, 90 + a);
  // pelo limiar; pelos picos com folga (não pega ruído de foto ampliada) e,
  // se nada, pelos picos mais finos (pega o espaço fino da foto pequena)
  const medidas = [
    elementos,
    (p: Float32Array) => elementosPorPicos(p, 0.12),
    (p: Float32Array) => elementosPorPicos(p, 0.07),
  ];
  const valores = new Float32Array(2 * Math.ceil(raio) + 2);
  for (const graus of angulos) {
    const r = (graus * Math.PI) / 180;
    const dx = Math.cos(r);
    const dy = Math.sin(r);
    const passo = Math.max(2, raio / 90);
    for (let desvio = -raio; desvio <= raio; desvio += passo) {
      // a linha: centro + desvio na normal, percorrida na direção (dx, dy)
      const ox = cx - dy * desvio;
      const oy = cy + dx * desvio;
      let n = 0;
      for (let t = -raio; t <= raio; t++) {
        const x = ox + dx * t;
        const y = oy + dy * t;
        if (x < 0 || y < 0 || x > largura - 1 || y > altura - 1) continue;
        valores[n++] = pixel(x, y);
      }
      if (n < 300) continue;
      const perfil = valores.subarray(0, n);
      let lido: string | null = null;
      for (const medir of medidas) {
        const { larg, escuroPrimeiro } = medir(perfil);
        if (larg.length >= 227) lido = procurar(larg, escuroPrimeiro);
        if (lido) break;
      }
      if (!lido) continue;
      const vezes = (vistos.get(lido) ?? 0) + 1;
      if (vezes >= 2) return lido;
      vistos.set(lido, vezes);
    }
  }
  return null;
}
