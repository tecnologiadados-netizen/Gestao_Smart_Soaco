import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type MateriaisAChegarAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'corte',
    titulo: 'O que entra no pipeline',
    oQueE:
      'A tela mostra só o material que ainda está a caminho da empresa. Cada produto é uma linha, e as quatro etapas são colunas do processo: Solicitado, Pré-compra, Comprado e Pré-entrada.',
    comoLe:
      'Se o produto não está em nenhuma das quatro etapas, ele não aparece. Entrada cujo documento já saiu das movimentações de pré-entrada (46 MT.ND e 189 MT.D) também não aparece: o material já entrou de fato. O tipo 189 continua pré-entrada, com o material já na empresa. Se o Nomus mantiver uma cópia no tipo 46, ela também deixa de contar quando já existe uma entrada efetivada com o mesmo número fiscal.',
    detalhes: [
      {
        titulo: 'Solicitado',
        texto:
          'Solicitação de compra no status Liberada, ainda sem pedido de compra vinculado, na parte que ainda não entrou em pré-compra. A quantidade é o que sobrou da solicitação.',
      },
      {
        titulo: 'Pré-compra',
        texto:
          'Cotação aberta vinculada à solicitação Liberada, antes do pedido ser emitido. Entram os status Preparação, Coleta de preços e Decisão de compra. A quantidade é a da solicitação coberta pela cotação, no máximo a quantidade solicitada. Se a cotação for menor, o restante continua em Solicitado. Cotação encerrada não conta nesta etapa.',
      },
      {
        titulo: 'Comprado',
        texto:
          'Pedido de compra em aberto, com saldo a receber. A solicitação de origem pode já estar Encerrada: o vínculo com o pedido é que mantém o item nesta etapa, não o status Liberada.',
      },
      {
        titulo: 'Pré-entrada',
        texto:
          'Documento vinculado ainda é IMPORTAÇÃO DE XML - PRÉ ENTRADA (tipo 46 MT.ND ou 189 MT.D), ligado a item Liberado ou Atendido parcialmente. O status na tela é um só: Pré-entrada. Item Atendido totalmente não entra nesta etapa. Entra mesmo quando o item do pedido não tem solicitação vinculada. Com o vínculo, a quantidade sai de Comprado para não duplicar.',
      },
    ],
  },
  {
    id: 'linha',
    titulo: 'Uma linha por produto',
    oQueE:
      'O mesmo produto pode ter quantidade em mais de uma etapa ao mesmo tempo. A linha continua única: cada quantidade fica na etapa correspondente.',
    comoLe:
      'Uma etapa vazia aparece tracejada. Clique na etapa preenchida para abrir o detalhe, com a cadeia do vínculo: solicitação, pré-compra, pedido e documento de pré-entrada, conforme a etapa. A soma das linhas do modal é a quantidade da etapa na linha. A data do cartão é a mais antiga ainda naquela etapa. Na pré-compra, essa data é a emissão da cotação. Na pré-entrada, é a emissão da NF.',
  },
  {
    id: 'documento',
    titulo: 'Pedido e pré-entrada completos',
    oQueE:
      'No detalhe de Comprado e de Pré-entrada, o número do pedido e o do documento são links. Eles abrem o documento inteiro. No pedido de compra, a coluna Status mostra a situação atual do item no Nomus; na pré-entrada, mostra onde o item está no caminho. O produto de onde você veio fica destacado com faixa azul e a etiqueta "Pesquisado", e a lista já rola até ele. No pedido, itens com data de entrega a atualizar mostram o prazo (Sem data, Atrasada ou Vence em X dias) e o botão Alterar data.',
    comoLe:
      'Dentro do documento, os números de pré-entrada (no pedido) e de pedido (na pré-entrada) também abrem o documento correspondente; o botão Voltar retorna ao anterior. "Filtrar a grade por este pedido/documento" fecha os modais e preenche o filtro da grade. "Ver na grade" filtra a grade pelo código do item. A coluna Em caminho é o que o item soma na etapa da grade, pela mesma regra da grade: saldo do pedido no Comprado e quantidade do documento tipo 46 na Pré-entrada.',
    detalhes: [
      {
        titulo: 'Comprado / Pré-entrada',
        texto:
          'Itens que estão na grade, com a mesma regra das etapas. O pedido é contado no Comprado só se tiver solicitação da empresa vinculada.',
      },
      {
        titulo: 'Em aberto, sem solicitação',
        texto:
          'Item do pedido com saldo a receber, mas sem solicitação da empresa. Não entra na grade; aparece aqui para completar o pedido.',
      },
      {
        titulo: 'Pré-entrada, pedido não atendido',
        texto:
          'Documento ainda é IMPORTAÇÃO DE XML - PRÉ ENTRADA (46), mas o item do pedido vinculado não está atendido totalmente (ou o item não tem pedido). Não entra na grade.',
      },
      {
        titulo: 'Recebido, Encerrado com saldo, Cancelado / corte',
        texto:
          'Itens que já saíram do caminho: material já entrou de fato, item encerrado sem receber tudo, ou item cancelado/cortado no pedido.',
      },
    ],
  },
  {
    id: 'datas-entrega',
    titulo: 'Datas de entrega a atualizar',
    oQueE:
      'Aba que lista os pedidos de compra cuja data de entrega precisa ser atualizada. A regra usa o status real do item no Nomus: entra o item Liberado ou Atendido parcialmente (com saldo a receber), ou Atendido totalmente mas com documento de entrada ainda em IMPORTAÇÃO DE XML - PRÉ ENTRADA (46). Liberado inclui o item cuja liberação já foi gravada, mesmo quando o código interno ainda é 3. Item Aguardando liberação não entra. Além disso, a data de entrega do item precisa estar atrasada, vazia ou vencer nos próximos 7 dias. Entra todo pedido de compra, com ou sem solicitação vinculada. Pedido com entrega além desses 7 dias não entra na lista normal.',
    comoLe:
      'Cada linha é um pedido: situação dos itens (liberados, parciais, pré-entrada), quantos itens estão a atualizar, a data de entrega mais antiga entre esses itens (ou "Sem data") e o prazo mais crítico (Sem data, Atrasada há X dias ou Vence em X dias). A lista vem com os sem data primeiro e depois os mais atrasados. Clique no pedido para abrir somente os itens com status aceito nesta aba: Liberado, Atendido parcialmente ou Atendido totalmente com pré-entrada vinculada. Os que estão na janela de prazo aparecem com destaque e o botão Alterar data, que usa a mesma alteração da tela de Integração (nova data, motivo e observação, com histórico). Depois de salvar, a lista se atualiza; se a nova data ficar a mais de 7 dias, o item sai dela.',
    detalhes: [
      {
        titulo: 'Busca forçada (fora da janela)',
        texto:
          'Se o pedido tem entrega além de 7 dias, ele não aparece na tabela. Pesquise o número do pedido ou o fornecedor: a tela avisa que o período está além do filtro e oferece Selecionar e forçar. Ao selecionar, o pedido entra pontualmente na tabela com a etiqueta Forçado, o histórico do pin é gravado e o modal libera Alterar data nos itens elegíveis. Depois de atualizar a data, a tabela volta a mostrar só o recorte normal (atrasado, sem data ou até 7 dias).',
      },
      {
        titulo: 'Permissões',
        texto:
          'A tela fica em Compras e tem três permissões próprias, marcadas no grupo de usuários: "Materiais a chegar — acesso à tela" abre a tela; "ver a guia Datas de entrega a atualizar" mostra esta aba; "alterar datas de entrega" mostra o botão Alterar data no pedido. Sem a permissão da guia, a aba não aparece. Sem a de alterar, o prazo continua visível no pedido, mas sem o botão.',
      },
      {
        titulo: 'Diferença para a etapa Comprado',
        texto:
          'A etapa Comprado da grade só conta pedido ligado a solicitação da empresa. A aba de datas olha todos os pedidos de compra, porque a data de entrega vale para qualquer item a receber.',
      },
    ],
  },
  {
    id: 'filtro',
    titulo: 'Filtros e datas',
    oQueE:
      'A lista abre com todos os produtos que estão em alguma etapa. Código ou descrição, solicitação, pré-compra, pedido de compra e documento são listas: abre, pesquisa e marca um ou mais. Abaixo ficam os filtros de data: emissão da solicitação, necessidade da solicitação, emissão da pré-compra, emissão do pedido e emissão da NF.',
    comoLe:
      'Lista sem marca significa todos. O que estiver marcado se combina: o produto precisa passar em todos os campos. No mesmo campo, basta um dos itens marcados. Na pesquisa da lista, o texto ignora acento e maiúsculas; % continua como curinga (CHAPA% começa com CHAPA). Código ou descrição pesquisa os dois. A solicitação vale nas quatro etapas; a pré-compra, só na Pré-compra; o pedido, em Comprado e Pré-entrada; o documento, só na Pré-entrada. Cada data abre um modal, com o período e a ordem. Crescente lista da data mais antiga para a mais recente. Decrescente faz o inverso. Produto sem data naquela etapa fica de fora do período.',
  },
];

export default function MateriaisAChegarAjudaModal({
  aberto,
  onClose,
}: MateriaisAChegarAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler Materiais a chegar"
      subtitulo="Solicitação, pedido e pré-entrada no mesmo fluxo"
      introducao="Compras e PCP usam esta tela para ver o que ainda vai chegar, inclusive quando a pré-entrada já encerrou o pedido de compra, e para manter em dia a data de entrega dos pedidos."
      secoes={SECOES}
      tituloId="acompanhamento-solicitacao-ajuda-titulo"
    />
  );
}
