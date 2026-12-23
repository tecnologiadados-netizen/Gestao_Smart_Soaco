import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type ConsultaEstoqueAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'cascata',
    titulo: 'Grade sintética e clique na célula',
    oQueE:
      'A grade traz só valores consolidados (estoque, empenho, SC, Pré Compra, PC, Pré Entrada e saldo projetado). O detalhe analítico abre sob demanda ao clicar na célula.',
    comoLe:
      'Clique na célula para ver o modal com a mesma regra/fonte do número da grade. O detalhe fica em cache até um novo “Filtrar/Consultar”; a soma do modal deve bater com a coluna. Pré Entrada mostra solicitação, pedido vinculado, documento, NF, fornecedor, emissão, situação e quantidade. No modal de Pré Compra, clique no código da coluna SC para abrir essa solicitação. O modal aberto pelo código do produto no pedido, no sequenciamento, no heatmap e no calendário usa esta mesma grade.',
  },
  {
    id: 'saldo',
    titulo: 'Saldo projetado',
    oQueE:
      'Indicador de disponibilidade líquida do item: estoque − empenho + solicitação + Pré Compra + pedido de compra + Pré Entrada.',
    comoLe:
      'Valor ≤ 0 fica em destaque (vermelho): há risco de ruptura se o empenho for consumido antes das entradas. Não é o estoque físico sozinho — já desconta o comprometido e soma entradas esperadas.',
  },
  {
    id: 'pre-entrada',
    titulo: 'Pedido de compra × Pré Entrada',
    oQueE:
      'Pedido compra mostra o saldo aberto do PC Liberado/Parcial sem pré-entrada vinculada. Pré Entrada só entra quando o item do pedido está Liberado ou Atendido parcialmente e tem documento IMPORTAÇÃO DE XML - PRÉ ENTRADA (tipo 46 MT.ND ou 189 MT.D) vinculado — nesse caso a quantidade sai do Pedido compra e aparece só em Pré Entrada. Item Atendido totalmente não entra em Pré Entrada, mesmo com pré-entrada criada. A cópia deixa de contar quando já existe uma entrada efetivada com o mesmo número fiscal.',
    comoLe:
      'A célula violeta evidencia material a caminho em PC ainda aberto com pré-entrada. Clique no valor para conferir o documento e o pedido vinculado. A soma das linhas do modal deve ser exatamente igual ao valor da grade. Não some Pedido compra + Pré Entrada do mesmo vínculo: a quantidade migra de uma coluna para a outra.',
  },
  {
    id: 'empenho',
    titulo: 'Empenho líquido',
    oQueE:
      'Valor da grade = demanda dos pais de Gôndolas e Porta Paletes pelo bruto + Σ max(0, nec×open − nec×estoque do mesmo pai) dos demais pais + venda direta. O estoque de gôndola e porta-palete não é controlado, então não abate o empenho. O estoque de um pai nunca abate a demanda de outro.',
    comoLe:
      'A coluna da grade e o total do modal de empenho usam a mesma lógica e o mesmo escopo escolhido nos filtros. Pai com setor Gôndolas ou Porta Paletes entra pela quantidade bruta; os outros pais entram pelo líquido, depois de abater o estoque daquele mesmo pai. O toggle “Requisições de loja” (padrão Sim) inclui empenhos com atributo Requisitado; ao alterar, a consulta é refeita na hora. Na cascata do modal, o saldo projetado parte do estoque atual e desconta cada empenho bruto. Os toggles “Considerar Pedidos de compra em atraso?” e “Considerar Pedidos de compra a receber?” abrem em Sim e inserem a chegada de cada PC pendente — a mesma lista da coluna Pedido compra. Entrega anterior a hoje, ou sem data, é atraso; entrega de hoje em diante é a receber. Com Sim, a linha soma a quantidade no saldo da cascata (no mesmo dia, a chegada entra antes da saída). Com Não, a linha some e essa quantidade deixa de entrar. O empenho da grade não muda com esses toggles.',
  },
  {
    id: 'pedido',
    titulo: 'Filtro por pedido de venda',
    oQueE:
      'Modo opcional que restringe a consulta a um PD: itens diretos do pedido ou componentes via BOM, com escopo “só este PD” ou “todos os empenhos dos itens”.',
    comoLe:
      'Use “itens diretos” para ver o PA do pedido; use “componentes (BOM)” para enxergar a necessidade de MP/componentes. Confirme volumes grandes (>50 linhas) antes de consultar.',
  },
  {
    id: 'produto',
    titulo: 'Filtro por produto (item ou componentes)',
    oQueE:
      'Código e descrição aceitam vários itens na mesma consulta. Não é permitido misturar produtos com e sem ficha técnica (BOM). Ao clicar em Filtrar, a consulta abre direto o próprio item, com empenho de todos os pedidos, quando todos os itens estão com ressuprimento Comprado ou Como padrão comprado (aba Geral do produto no Nomus), e também quando nenhum item tem ficha técnica (BOM). Sem BOM, o botão Alterar fica oculto. Com BOM e ressuprimento comprado, a consulta também abre direto no próprio item, e Alterar continua disponível para ver os componentes. Quando há item com BOM e o ressuprimento não é comprado em todos, o Filtrar abre o modal para escolher “Item filtrado” ou “Componentes do item filtrado”. O mesmo modal abre quando a consulta usa só filtros de catálogo (setor, grupo, tipo de produto, coleta, subgrupo ou tipo de material), sem código nem descrição: nesse caso ele abre sempre que algum produto filtrado tem BOM, porque um setor pode misturar itens com e sem ficha. No modo componentes, o mesmo modal pede, de forma obrigatória, quais tipos de material considerar (o mesmo campo múltiplo “Tipo de material”: Todos, Matéria Prima, Material Secundário, Embalagem e demais opções do cadastro, inclusive itens sem tipo). Os filtros de catálogo passam a identificar o produto pai; o tipo de material escolhido no modal filtra os componentes. O aviso amarelo só aparece se esse modal for fechado sem confirmar. O empenho só é perguntado no modo componentes sem PD específico. Com PD selecionado, o escopo do pedido prevalece. O mesmo atalho vale ao abrir a consulta de estoque pelo código do produto nas outras telas (pedido, heatmap, sequenciamento e calendário).',
    comoLe:
      'Em “Componentes do item filtrado” a grade traz SÓ os componentes — o item pai não aparece nas linhas — e só os tipos de material escolhidos no modal. “Selecionar todos” equivale a Todos. A escolha também preenche o filtro “Tipo de material” do painel. No empenho “Somente do item filtrado” (só no modo componentes sem PD), a coluna considera apenas a demanda gerada pelo(s) item(ns) pai filtrado(s); o modal analítico usa o mesmo escopo e fecha com a grade. Ao tentar misturar PA com MP, a seleção é revertida com aviso.',
  },
  {
    id: 'catalogo',
    titulo: 'Filtros de catálogo',
    oQueE:
      'Tipo de produto, tipo de material (atributo do cadastro), grupo, coleta, setor e subgrupo cascateiam entre si; código e descrição aceitam busca de texto livre (use % como curinga).',
    comoLe:
      'Escolha filtros de cima para baixo: ao mudar um nível, as opções dos níveis seguintes se atualizam. Código/descrição não substituem a cascata — combinam com ela. Sem código nem descrição, um filtro de catálogo (por exemplo setor de produção e “Com empenho?”) também abre o modal de visualização no Filtrar, se algum produto filtrado tiver BOM. “Item filtrado” mostra os produtos que atendem aos filtros; “Componentes do item filtrado” mostra a explosão BOM desses produtos. Com ressuprimento comprado em todos os itens informados por código, ou sem BOM, Filtrar carrega o próprio item. Se a escolha for componentes, o modal também exige os tipos de material; depois disso o campo “Tipo de material” do painel continua valendo para um novo Filtrar.',
  },
  {
    id: 'exportar',
    titulo: 'Exportar Excel',
    oQueE:
      'Há dois botões Exportar Excel. No rodapé dos filtros ele consulta e baixa a grade. Com a consulta já na tela, o mesmo botão fica à esquerda de Consultar estoque e baixa o que está carregado.',
    comoLe:
      'No filtro, o sistema segue o mesmo caminho do Filtrar: exige ao menos um filtro, pede a visualização quando há código/descrição ou filtro de catálogo e algum item tem BOM, e confirma volume acima de 50 linhas. Só depois da consulta o Excel é baixado, na ordem da descrição. Na grade já carregada, o botão não consulta de novo: usa as linhas que estão na tela, na ordem atual, inclusive se houver filtro ou classificação no cabeçalho. A planilha é uma tabela com as colunas do relatório (código, descrição, unidade, empenho, estoque atual, solicitação, pré-compra, pedido de compra, pré-entrada e saldo projetado), mesmo as ocultas na tela. Quantidade inteira sai sem casa decimal; quando há fração, até duas casas.',
  },
  {
    id: 'pa',
    titulo: 'Estoque atual e PA',
    oQueE:
      'O estoque atual da grade é o somatório do saldo nos setores parametrizados. Quantidade de componente que já está no setor de PA compondo o produto pai (via BOM) não entra nesse somatório. Nos pais que não são gôndola nem porta-palete, essa quantidade é abatida no empenho (bruto − estoque em PA do mesmo pai). Pai de Gôndolas ou Porta Paletes não tem esse abatimento: a demanda entra pelo bruto.',
    comoLe:
      'No modal de saldo, leia setor a setor. Use a dica (?) no cabeçalho de Estoque atual e de Empenho para lembrar essa separação entre saldo físico parametrizado e estoque em PA.',
  },
  {
    id: 'colunas',
    titulo: 'Colunas e largura da grade',
    oQueE:
      'Cada cabeçalho tem o ícone de olho riscado para ocultar aquela informação. As colunas ocultas ficam reunidas no botão “Colunas ocultas”, e a escolha e a largura são guardadas neste navegador.',
    comoLe:
      'Use o ícone de olho riscado no cabeçalho para ocultar a coluna e “Colunas ocultas” para reexibi-la individualmente ou todas de uma vez. Para aumentar ou reduzir a largura, arraste a borda direita do cabeçalho.',
  },
];

export default function ConsultaEstoqueAjudaModal({ aberto, onClose }: ConsultaEstoqueAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler a Consulta de Estoque"
      subtitulo="Grade sintética, saldo projetado, empenho e filtros."
      introducao="Consulta em tempo real (sem histórico gravado). A grade mostra consolidados; o detalhe de cada célula é buscado ao clicar e deve bater exatamente com o valor da coluna."
      secoes={SECOES}
      tituloId="consulta-estoque-ajuda-titulo"
    />
  );
}
