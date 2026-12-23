// Ícones de traço do painel, desenhados aqui (sem biblioteca) e herdando a cor
// do texto. Só os que o painel usa.

export type NomeIcone =
  | "inicio"
  | "cardapio"
  | "posts"
  | "caixinha"
  | "turno"
  | "carteira"
  | "adiantamento"
  | "holerite"
  | "acessos"
  | "registro"
  | "imprimir"
  | "seta"
  | "voltar"
  | "mais"
  | "equipe"
  | "calendario"
  | "operacao"
  | "estoque"
  | "cmv"
  | "contas"
  | "caixa"
  | "faturamento"
  | "moto"
  | "mesa"
  | "alerta"
  | "menu"
  | "fechar"
  | "sino"
  | "perfil";

const TRACOS: Record<NomeIcone, React.ReactNode> = {
  inicio: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M10 21v-6h4v6" />
    </>
  ),
  cardapio: (
    <>
      <path d="M5 3h11a3 3 0 0 1 3 3v15H8a3 3 0 0 1-3-3Z" />
      <path d="M5 18a3 3 0 0 1 3-3h11" />
      <path d="M9 7h6M9 10.5h4" />
    </>
  ),
  posts: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="9" cy="9" r="1.8" />
      <path d="m21 15-4.5-4.5L6 21" />
    </>
  ),
  caixinha: (
    <>
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="M17.6 10.4a5.5 5.5 0 1 1-7.2 7.2" />
      <path d="M7.7 6.8h1v3.6" />
    </>
  ),
  turno: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="m15.5 11 2.2 2.2L22 9" />
    </>
  ),
  carteira: (
    <>
      <path d="M18 7V4H6a2.5 2.5 0 0 0 0 5h14v11H6a2.5 2.5 0 0 1-2.5-2.5v-11" />
      <path d="M20 12.5h-4a2 2 0 0 0 0 4h4" />
    </>
  ),
  adiantamento: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M12 9v6M14.5 10.2c-.4-.7-1.3-1.2-2.5-1.2-1.4 0-2.5.7-2.5 1.6 0 2.3 5 1.1 5 3.3 0 .9-1.1 1.6-2.5 1.6-1.2 0-2.1-.5-2.5-1.2" />
    </>
  ),
  holerite: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 11h7M9 14.5h7M9 18h4" />
    </>
  ),
  acessos: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5" />
    </>
  ),
  registro: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  imprimir: (
    <>
      <path d="M7 8V3h10v5" />
      <rect x="3" y="8" width="18" height="9" rx="2" />
      <path d="M7 14h10v7H7z" />
    </>
  ),
  seta: <path d="M9 5l7 7-7 7" />,
  voltar: <path d="M15 5l-7 7 7 7" />,
  mais: <path d="M12 5v14M5 12h14" />,
  equipe: (
    <>
      <circle cx="8" cy="8" r="3" />
      <circle cx="16.5" cy="9" r="2.5" />
      <path d="M2.5 19a5.5 5.5 0 0 1 11 0M14 19a4.5 4.5 0 0 1 7.5-3.4" />
    </>
  ),
  calendario: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  operacao: (
    <>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.6 4.6a10.4 10.4 0 0 0 0 14.8M19.4 4.6a10.4 10.4 0 0 1 0 14.8" />
    </>
  ),
  estoque: (
    <>
      <path d="M3 8l9-5 9 5v8l-9 5-9-5Z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  cmv: (
    <>
      <path d="M11 4a8.5 8.5 0 1 0 9 9h-9Z" />
      <path d="M15 3.5A7 7 0 0 1 20.5 9H15Z" />
    </>
  ),
  contas: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  faturamento: (
    <>
      <path d="M3 17l5-5 4 3 8-8" />
      <path d="M15 7h5v5" />
      <path d="M3 21h18" />
    </>
  ),
  caixa: (
    <>
      <rect x="3" y="12" width="18" height="8" rx="2" />
      <path d="M5 12l1.5-5h11l1.5 5M12 7V4M8.5 4h7M10 16h4" />
    </>
  ),
  moto: (
    <>
      <circle cx="5.5" cy="17" r="3" />
      <circle cx="18.5" cy="17" r="3" />
      <path d="M8.5 17h6l3-6h-4l-2 3H7M14 6h3l1.5 5" />
    </>
  ),
  mesa: (
    <>
      <path d="M3 9h18M5 9v11M19 9v11M8 9V5h8v4" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  fechar: <path d="M6 6l12 12M18 6 6 18" />,
  sino: (
    <>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  perfil: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  alerta: (
    <>
      <path d="M12 3 2 20h20Z" />
      <path d="M12 10v4M12 17h.01" />
    </>
  ),
};

export default function Icone({ nome, className = "h-5 w-5" }: { nome: NomeIcone; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {TRACOS[nome]}
    </svg>
  );
}
