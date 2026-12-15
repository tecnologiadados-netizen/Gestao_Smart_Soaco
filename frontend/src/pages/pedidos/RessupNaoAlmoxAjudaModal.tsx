import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type RessupNaoAlmoxAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'diff',
    titulo: 'Diferença vs Ressup Almox',
    oQueE:
      'Mesmo ciclo de análise (processamento → processado → concluído), mas o escopo é por coletas de não-almox (exclui/destaca setor de almox secundário etc.) e não usa filtro “dia da compra”.',
    comoLe:
      'Escolha coletas/códigos do escopo de fábrica (não almox). Exportações PDF/Excel seguem as colunas dessa visão.',
  },
  {
    id: 'cobertura',
    titulo: 'Cobertura por VM',
    oQueE:
      'Cobertura = saldo projetado ÷ VM. Cobertura Sug e Nova Cobertura (após processado) recalculam somando qtde sugestão/aprovação.',
    comoLe:
      'Use VM (venda média) como ritmo de consumo. Ao sugerir/aprovar quantidade, confira se a nova cobertura fica no horizonte desejado.',
  },
  {
    id: 'estoque',
    titulo: 'Estoque exibido / em produção',
    oQueE:
      'O estoque da grade pode incorporar visão do modal (produção + pintado) e é preservado no re-filtro quando aplicável.',
    comoLe:
      'Não confunda estoque físico único com o valor efetivo usado no saldo: a tela pode misturar setores/produção conforme o código.',
  },
  {
    id: 'pintado',
    titulo: 'Código pintado',
    oQueE:
      'Catálogo mapeia código → código pintado; isso impacta a busca de estoque e a leitura do item na grade.',
    comoLe:
      'Se o estoque “não bate” com o código digitado, verifique se há equivalente pintado — a consulta pode estar olhando o par mapeado.',
  },
  {
    id: 'saldo',
    titulo: 'Saldo projetado',
    oQueE:
      'Mesma ideia do Almox: −Empenho + Solicitação + Estoque efetivo + PC Pend + Pré Compra + Pré Entrada. Pré Entrada entra como PC Pend: material a caminho que ainda não entrou no estoque.',
    comoLe:
      'Vermelho/ruptura sinaliza prioridade. Clique em Empenho/PC Pend para validar a conta no modal (soma = célula). No modal de Pré Compra, clique no código da coluna SC para abrir essa solicitação (usuário, emissão, necessidade e saldo). Quando o PC Pend zera após a pré-entrada, o saldo/cobertura continuam refletindo o material a chegar via Pré Entrada.',
  },
  {
    id: 'empenho',
    titulo: 'Empenho e PC Pend',
    oQueE:
      'Cascata lazy com cache. No Almox/Consulta o líquido é por PA (estoque de um acabado só cobre a própria demanda). Aqui o abatimento usa a explosão de estoque no setor PA (escalar), depois soma a venda direta.',
    comoLe:
      'Novo Filtrar limpa o cache. Integridade inegociável: valor da grade = soma do detalhe.',
  },
  {
    id: 'pre-entrada',
    titulo: 'Pré-entrada no saldo projetado',
    oQueE:
      'A quantidade em documento IMPORTAÇÃO DE XML - PRÉ ENTRADA (tipo 46 MT.ND ou tipo 189 MT.D), ligada a item Liberado ou Atendido parcialmente, continua compondo o saldo projetado e a cobertura como material a caminho (e deixa de contar no PC Pend). Item Atendido totalmente não entra nessa parcela. Ela não é exibida em uma coluna própria na grade.',
    comoLe:
      'Quando o documento deixa as movimentações de pré-entrada (46 MT.ND e 189 MT.D), ou já existe uma entrada efetivada com o mesmo número fiscal, a quantidade deixa de compor essa parcela do saldo projetado. Consulte Materiais a chegar para analisar os documentos de pré-entrada.',
  },
];

export default function RessupNaoAlmoxAjudaModal({ aberto, onClose }: RessupNaoAlmoxAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler o Ressuprimento Não Almox"
      subtitulo="Escopo por coletas, cobertura por VM, estoque/pintado e cascata."
      introducao="Análise de ressuprimento fora do almox, com o mesmo ciclo de status do Almox, mas cobertura por VM e regras de estoque/código pintado próprias do escopo de fábrica."
      secoes={SECOES}
      tituloId="ressup-nao-almox-ajuda-titulo"
    />
  );
}
