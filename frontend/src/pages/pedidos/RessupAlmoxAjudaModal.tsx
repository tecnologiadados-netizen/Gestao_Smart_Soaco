import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type RessupAlmoxAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'ciclo',
    titulo: 'Ciclo da análise',
    oQueE:
      'Cada análise passa por status: em processamento → processado → concluído.',
    comoLe:
      'Em processamento você edita sugestão (qtde/data). Após processar, abre a etapa de aprovação. Concluído fica somente leitura. Histórico lista snapshots gravados.',
  },
  {
    id: 'saldo',
    titulo: 'Saldo projetado e cobertura',
    oQueE:
      'Saldo projetado = −Empenho + Solicitação + Estoque atual + PC Pend + Pré Compra + Pré Entrada. Cobertura = saldo ÷ CM (se CM = 0, o divisor usa 0,01). Pré Entrada entra como PC Pend: material a caminho que ainda não entrou no estoque.',
    comoLe:
      'Saldo baixo ou cobertura curta indica prioridade de compra. Compare com CM e com o dia da compra recorrente do item. Quando o PC Pend zera após a pré-entrada, o saldo/cobertura continuam refletindo o material a chegar via Pré Entrada.',
  },
  {
    id: 'empenho',
    titulo: 'Qtde Emp / empenho líquido',
    oQueE:
      'Mesma regra da Consulta de Estoque: empenho líquido = Σ max(0, nec×open − nec×estoque do mesmo PA) + venda direta. O estoque de um produto acabado só abate a demanda desse PA — não zera a necessidade de outro.',
    comoLe:
      'Clique em Empenho ou PC Pend: a soma do modal deve ser igual à célula. O flag “considerar requisições” altera o que entra no empenho. Se a planilha de pendente componente mostrar o bruto (sem abater estoque de PA), o valor da grade pode ser menor — mas não deve zerar enquanto houver demanda sem cobertura no próprio PA.',
  },
  {
    id: 'pre-entrada',
    titulo: 'Pré-entrada no saldo projetado',
    oQueE:
      'A quantidade em documento IMPORTAÇÃO DE XML - PRÉ ENTRADA (tipo 46 MT.ND ou tipo 189 MT.D), ligada a item Liberado ou Atendido parcialmente, continua compondo o saldo projetado e a cobertura como material a caminho (e deixa de contar no PC Pend). Item Atendido totalmente não entra nessa parcela. Ela não é exibida em uma coluna própria na grade.',
    comoLe:
      'Quando o documento deixa as movimentações de pré-entrada (46 MT.ND e 189 MT.D), ou já existe uma entrada efetivada com o mesmo número fiscal, a quantidade deixa de compor essa parcela do saldo projetado. Consulte Materiais a chegar para analisar os documentos de pré-entrada.',
  },
  {
    id: 'sug-aprov',
    titulo: 'Sugestão × aprovação',
    oQueE:
      'Qtde/Data Sugestão são editáveis em processamento. Campos de Aprovação só após processar; há atalho para copiar Sug → Aprov.',
    comoLe:
      'Trabalhe a sugestão com base no saldo/cobertura; na aprovação confirme ou ajuste. Observações por coluna (ícone) registram justificativas sem poluir a grade.',
  },
  {
    id: 'filtros',
    titulo: 'Filtros e dia da compra',
    oQueE:
      'Filtros por código, descrição, coleta e dia da semana da compra, além do flag de requisições. Snapshot mescla API com edições do usuário.',
    comoLe:
      'Nome da coleta e Dia da compra são seleção exata da lista: a grade traz apenas as opções marcadas, sem correspondência parcial pelo nome. Código e descrição continuam como busca de texto (aceitam % para refinar). Use o dia da compra para montar a lista do dia. Ao reabrir um histórico, a tela pode reconsultar o ERP e mesclar com o que você já editou.',
  },
  {
    id: 'integridade',
    titulo: 'Integridade grade = modal',
    oQueE:
      'Padrão de consultas em cascata: grade enxuta + detalhe lazy da mesma fonte SQL/regra.',
    comoLe:
      'Nunca trate o modal como “amostra”: se o número da grade e a soma do detalhe divergirem, há bug — a regra exige igualdade. No modal de Pré Compra, clique no código da coluna SC para abrir essa solicitação (usuário, emissão, necessidade e saldo).',
  },
];

export default function RessupAlmoxAjudaModal({ aberto, onClose }: RessupAlmoxAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler o Ressuprimento Almox"
      subtitulo="Ciclo da análise, saldo, cobertura, sugestão e aprovação."
      introducao="Análise de ressuprimento do almox com snapshot gravável. A grade consolida necessidade e disponibilidade; clique nas células analíticas para o detalhe completo da mesma regra."
      secoes={SECOES}
      tituloId="ressup-almox-ajuda-titulo"
    />
  );
}
