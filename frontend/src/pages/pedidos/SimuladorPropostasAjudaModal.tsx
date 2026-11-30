import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type SimuladorPropostasAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'o-que-e',
    titulo: 'O que é',
    oQueE:
      'Simula o efeito de uma ou mais propostas do Nomus sobre o estoque, como se elas já fossem demanda, sem gravar nada. A grade usa as mesmas colunas da Consulta de Estoque e soma a quantidade da proposta ao empenho.',
    comoLe:
      'A tela abre com o modal de filtros, só com o campo Proposta. Busque pelo código (ex.: CP 50085) ou pelo cliente — o % funciona como curinga — e selecione uma ou mais. Filtrar abre as perguntas de visualização e de empenho.',
  },
  {
    id: 'elegivel',
    titulo: 'O que entra da proposta',
    oQueE:
      'Entra a quantidade inteira do item que ainda não virou pedido de venda. Ficam de fora item rejeitado, item com status de pedido gerado e item que já tem pedido vinculado. Isso evita contar duas vezes o que a Consulta de Estoque já empenha.',
    comoLe:
      'Proposta sem item elegível não aparece na busca. Se a explosão BOM não tiver componente, a tela avisa para consultar os itens diretos.',
  },
  {
    id: 'visualizacao',
    titulo: 'Como ver e como empenhar',
    oQueE:
      'Itens diretos mostram os produtos das linhas da proposta. Componentes mostram só a explosão BOM. “Somente destas propostas” calcula o empenho só com essa demanda (piso por produto acabado). “Todos os pedidos do sistema” usa o empenho global da Consulta de Estoque e soma a proposta. Estoque, solicitação, pré-compra, pedido de compra e pré-entrada são sempre os do sistema.',
    comoLe:
      'Saldo projetado = estoque atual − empenho + solicitação + pré-compra + pedido de compra + pré-entrada. O toggle “Requisições de loja” inclui ou tira os pedidos requisitados, como na Consulta de Estoque, e refaz a grade na hora.',
  },
  {
    id: 'data',
    titulo: 'Data de produção no empenho',
    oQueE:
      'A proposta não tem data de produção no Nomus. Ao abrir o detalhe do empenho, informe uma data para cada proposta selecionada. Sem as datas o modal não abre. A data posiciona a proposta na mesma fila dos pedidos: o estoque de produto acabado cobre primeiro quem tem a data mais próxima. A proposta não é requisição, não é pedido de estoque e não é venda direta de pedido.',
    comoLe:
      'A linha da proposta fica destacada. A data muda quem recebe a cobertura no detalhe; o total da célula é o mesmo piso da Consulta de Estoque (bruto − estoque em PA) e continua igual à soma do modal. Dá para alterar as datas no próprio detalhe. Elas valem só nesta tela, até você trocar a consulta.',
  },
  {
    id: 'cascata',
    titulo: 'Grade e clique na célula',
    oQueE:
      'A grade traz os valores consolidados. O detalhe de estoque, solicitação, pré-compra, pedido de compra e pré-entrada é o mesmo da Consulta de Estoque e abre ao clicar. O detalhe fica em cache até um novo Consultar.',
    comoLe:
      'Valor de saldo projetado igual ou abaixo de zero fica em destaque. Pré-entrada com quantidade aparece em violeta. A soma do modal de empenho deve bater com a célula.',
  },
];

export default function SimuladorPropostasAjudaModal({ aberto, onClose }: SimuladorPropostasAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler o Simulador de Propostas"
      subtitulo="Propostas do Nomus somadas à Consulta de Estoque."
      introducao="Consulta em tempo real, sem gravar a proposta nem a data de produção. A grade mostra consolidados; o detalhe de cada célula abre ao clicar e deve bater com o valor da coluna."
      secoes={SECOES}
      tituloId="simulador-propostas-ajuda-titulo"
    />
  );
}
