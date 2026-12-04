import AjudaTelaModal, { type SecaoAjuda } from '../../../components/AjudaTelaModal';

export type DreAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'faturamento',
    titulo: 'Faturamento bruto (direto e indireto)',
    oQueE:
      'É tudo o que a empresa faturou no período, antes de tirar impostos, devoluções e descontos. Na DRE ele aparece separado por empresa (Só Aço, Só Móveis, Só Refrigeração e RN Marques) e, quando faz sentido, entre venda direta e indireta.',
    comoLe:
      'Use para ver o tamanho da operação de cada loja/empresa. O total de receita bruta é a soma dessas partes conforme o filtro de empresas que você aplicou.',
    detalhes: [
      {
        titulo: 'Direto',
        texto:
          'Vendas feitas no canal próprio da empresa — por exemplo, faturamento da indústria Só Aço e das vendas diretas de Só Móveis, Refrigeração e RN Marques. É a venda “da casa” para o cliente final ou canal próprio.',
      },
      {
        titulo: 'Indireto',
        texto:
          'Vendas que passam por outro arranjo comercial (repasse / markup entre empresas do grupo). Mostra o faturamento bruto desse canal e, quando o MKP está ativo, também a visão líquida depois do markup acordado por grupo de produto. Em Só Móveis, a linha 1.4.2 é a margem desse markup (bruto − líquido), sempre calculada nas NFs da Só Aço — mesmo quando o filtro mostra só a loja Móveis.',
      },
      {
        titulo: 'Por loja / empresa',
        texto:
          'Cada bloco (Só Aço, Só Móveis, Refrigeração, RN Marques) só entra na grade quando a empresa correspondente está selecionada no filtro. Assim você compara o faturamento de cada operação sem misturar o que não quer ver. O faturamento indireto de Móveis não troca de empresa no filtro: a fonte continua sendo a Só Aço.',
      },
      {
        titulo: 'Detalhe do faturamento',
        texto:
          'Clique na célula de receita para abrir uma linha por nota: data, NF (número da NF-e e, abaixo, o documento Nomus), pedido, cliente, movimentação e valor. Clique na nota para expandir os produtos, com grupo, quantidade e valor. No indireto, a expansão também mostra unitário, MKP %, bruto e valor indireto. A soma dos produtos da nota é o valor da linha, e o total do modal continua igual à célula da grade.',
      },
    ],
  },
  {
    id: 'deducoes',
    titulo: 'Deduções sobre o faturamento',
    oQueE:
      'São os valores que “comem” a receita bruta antes de chegar na receita líquida: devoluções, cancelamentos, descontos incondicionais e impostos sobre as vendas (incluindo Simples, quando aplicável).',
    comoLe:
      'Quanto maior a dedução em relação ao faturamento, menor a receita que realmente fica disponível. Acompanhe devoluções e descontos por período para ver se o problema é comercial, operacional ou fiscal.',
    detalhes: [
      {
        titulo: 'ICMS',
        texto:
          'ICMS s/ vendas, substituição tributária e guia de antecipação ficam no grupo 4.1 ICMS. O valor do grupo é a soma das três. Clique nele para abrir os lançamentos juntos; expanda se quiser ver cada parte. ICMS Difal continua em linha própria.',
      },
      {
        titulo: 'Simples Nacional (Shop9)',
        texto:
          'Além da conta de plano com “Simples” no nome, a DRE traz para 4.14 Imposto – Simples Nacional os títulos Shop9 em Dívida Federal cuja descrição/observação contenha PARCELAMENTO SIMPLES. Os demais lançamentos de Dívida Federal não entram nessa linha.',
      },
      {
        titulo: 'Detalhe de lançamentos',
        texto:
          'O modal de uma despesa lista os lançamentos Nomus e Shop9 daquela conta e daquele mês. O total, sem filtro na grade do modal, deve bater com o valor da célula. O rodapé mostra o valor da grade para conferir. Quando o lançamento tem nota ou documento de entrada com itens, clique na linha para abrir produto, grupo, quantidade e valor logo abaixo.',
      },
      {
        titulo: 'Devoluções de venda /2',
        texto:
          'Entram somente devoluções cuja venda de origem compõe a receita da DRE. Devoluções originadas dos movimentos “VENDA DE PROD DO ESTABELECIMENTO CONS FINAL/2” (44) e “VENDA DE PRODUÇÃO DO ESTABELECIMENTO CONTRIBUINTE/2” (150) não são deduzidas, pois essas vendas também não são reconhecidas no faturamento da DRE.',
      },
      {
        titulo: 'Detalhe de devoluções',
        texto:
          'Clique na célula de devoluções para abrir uma linha por nota: data, NF (número da NF-e e, abaixo, o documento Nomus), pedido de origem, cliente, movimentação e valor. Clique na nota para expandir os produtos, com grupo, quantidade e valor. A soma dos valores da nota é a soma dos produtos, e o total do modal continua igual à célula da grade.',
      },
    ],
  },
  {
    id: 'cpv',
    titulo: 'CPV / CMV (custo do que foi vendido)',
    oQueE:
      'É o custo dos produtos vendidos no período. Em linguagem de fábrica costuma-se falar CPV; no varejo, CMV — na prática, ambos medem quanto custou produzir ou adquirir o que saiu em venda.',
    comoLe:
      'Compare com o faturamento e com o lucro bruto: se o custo sobe mais rápido que a receita, a margem aperta. Na DRE o custo também aparece em direto e indireto por empresa, alinhado ao mesmo critério do faturamento (indústria, lojas e canais do grupo).',
    detalhes: [
      {
        titulo: 'Direto × indireto no custo',
        texto:
          'O custo direto acompanha as vendas do canal próprio. O custo indireto acompanha o canal com markup / repasse entre empresas, para a margem fazer sentido nas duas visões de receita.',
      },
      {
        titulo: 'Detalhe do CPV (Só Aço)',
        texto:
          'Clique na célula de 6.1.1, 6.1.2 ou 6.2.2 (e nos grupos de produto) para abrir as notas no mesmo modelo das devoluções: NF, pedido, cliente, quantidade de itens, valor de venda e custo da nota. Expandindo a nota, cada produto mostra código, descrição, qtde, valor, custo e margem % ((valor − custo) / valor). Clique no produto para ver a ficha técnica (composição BOM) com quantidade e valor unitário de cada componente. O total de custo do modal deve bater com a célula da grade.',
      },
      {
        titulo: 'Conversão de unidade nas entradas (TN ↔ KG e similares)',
        texto:
          'No Nomus a quantidade da entrada pode já vir na unidade do estoque (ex.: kg) enquanto o valor unitário ainda está na unidade da NF (ex.: R$/tonelada). O CPV Só Aço (e a precificação / NCG que usam a mesma regra) normaliza esse unitário pelo fator de conversão do item antes de montar o custo médio: só divide quando o total da linha bate com a quantidade informada na NF. Assim o custo fica em R$/kg (e não ~1000× inflado), e a grade continua igual ao modal/ficha.',
      },
    ],
  },
  {
    id: 'despesas',
    titulo: 'Despesas',
    oQueE:
      'São os gastos de operação que não estão no CPV/CMV: pessoal, despesas operacionais, administrativas, comerciais, serviços de terceiros e despesas financeiras, entre outros blocos da árvore.',
    comoLe:
      'Leia por grupo (operacional, administrativo, comercial etc.) para ver onde a empresa está gastando. Rateios entre empresas redistribuem alguns custos (por exemplo pró-labore ou fornecedores) conforme a regra configurada no botão Rateio — isso muda a fatia de cada empresa, e o gasto do grupo continua o mesmo.',
    detalhes: [
      {
        titulo: 'Rateio de fornecedores na mesma conta',
        texto:
          'Em contas sem filial na árvore (como 13.1.1 Salários), o rateio não cria despesa. Com todas as empresas que têm percentual na regra selecionadas, a célula é a soma dos lançamentos da competência. Com só algumas empresas, a célula tira esses fornecedores do físico e recoloca a fatia configurada. O modal usa a mesma conta: sem filtro na grade do modal, o total tem de bater com a célula.',
      },
      {
        titulo: 'INSS e FGTS',
        texto:
          'O INSS (conta única no ERP) e o FGTS (Nomus 5.1.6 e Shop9 9076) não ficam numa folha só. Cada mês o valor é dividido entre Operação, Logística e Administrativo na proporção dos salários daquele mês (10.1.1, 11.2.1.1 e 13.1.1). A soma das três linhas é o encargo do período.',
      },
      {
        titulo: 'Conta renegociada no Shop9',
        texto:
          'Título marcado como renegociado no Shop9 não entra na DRE. O valor fica nas contas novas que substituíram o título, para o original e as parcelas não serem somados duas vezes.',
      },
    ],
  },
  {
    id: 'ebitda',
    titulo: 'EBITDA',
    oQueE:
      'É o resultado da operação principal depois do lucro bruto e das despesas administrativas, comerciais e de serviços de terceiros — ainda sem despesas financeiras e sem impostos sobre o lucro.',
    comoLe:
      'Serve para olhar a capacidade de geração de resultado da operação, sem o efeito de juros e tributos sobre o lucro. Se o EBITDA cai e a receita se mantém, o problema costuma estar em custo da mercadoria ou em despesas de estrutura/comerciais.',
  },
  {
    id: 'lucro',
    titulo: 'Lucro líquido',
    oQueE:
      'É o que sobra depois do EBITDA, descontadas as despesas financeiras e os tributos sobre o lucro (como CSLL e IR). É o resultado final do período antes das retiradas/distribuição de lucros, quando houver essa linha na árvore.',
    comoLe:
      'É o indicador de “quanto a operação gerou de resultado líquido” no filtro escolhido. Compare com o faturamento bruto (análise vertical) e com meses anteriores para ver se a empresa está melhorando de verdade ou só girando mais volume com menos margem.',
  },
  {
    id: 'excel',
    titulo: 'Exportar Excel',
    oQueE:
      'Gera um XLSX com a árvore da DRE (mesmos números da grade) e as linhas analíticas do período: receitas, devoluções e saídas por competência — sem o recorte dos modais.',
    comoLe:
      'Clique em Aplicar e depois em Exportar Excel (ao lado de Como ler). A DRE não projeta caixa futuro: meses à frente tendem a ficar vazios. O “pra frente” (baixa vs vencimento e PDs) está no DFC.',
    detalhes: [
      {
        titulo: 'Abas',
        texto:
          'Filtros (intervalo, visão, empresas, plano, MKP, rateio), DRE (árvore com AV/AH/Total/Média e MKP se ativo), Receitas (NF/item), Devoluções e Saídas (Nomus + Shop9 por competência). A soma das abas analíticas por conta/período deve bater com a célula da árvore.',
      },
    ],
  },
];

export default function DreAjudaModal({ aberto, onClose }: DreAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler a DRE"
      subtitulo="Explicação gerencial do que cada bloco representa e como interpretar os números."
      introducao="A DRE mostra o caminho do faturamento até o lucro: quanto entrou, o que foi descontado, quanto custou vender, quanto se gastou para operar e o que sobrou no final do período filtrado."
      secoes={SECOES}
      tituloId="dre-ajuda-titulo"
    />
  );
}
