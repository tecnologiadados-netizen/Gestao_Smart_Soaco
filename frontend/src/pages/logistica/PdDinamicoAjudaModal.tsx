import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type PdDinamicoAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'o-que-e',
    titulo: 'O que é',
    oQueE:
      'Visão sintética dos mesmos pedidos em aberto do Gerenciador de Pedidos. Cada linha da grade soma a quantidade pendente e o saldo a faturar de uma combinação de campos.',
    comoLe:
      'Comece pelo resumo e pela grade. Só expanda um pedido ou troque os campos quando precisar descer ao detalhe.',
  },
  {
    id: 'filtros',
    titulo: 'Filtros',
    oQueE:
      'Os cartões ficam acima da faixa de filtros. Por padrão a faixa traz TipoF, Tipo Pedido, Observações (rota), Setor de Produção, Vendedor/Representante, Entrada/A vista Até 10d e Card. Cliente entra como coluna da grade, não como filtro.',
    comoLe:
      'As opções de cada filtro já respeitam os demais. O cabeçalho de cada coluna da grade tem o filtro padrão do sistema: lista de valores, intervalo nas datas, operadores nas medidas e ordenação. Os ícones de cartões e de filtros ocultam ou exibem cada seção. Limpar filtros zera a faixa e o cabeçalho, sem desfazer o layout dos campos.',
  },
  {
    id: 'campos',
    titulo: 'Campos',
    oQueE:
      'Cada campo pode ser coluna da grade, filtro da faixa ou ficar oculto. A ordem das colunas e dos filtros segue a ordem da lista. O padrão de colunas é Emissão, Data original, Previsão atual, PD e Cliente.',
    comoLe:
      'Use Campos para trazer UF, Município, Grupo de produto ou Método de entrega quando a análise pedir. Restaurar padrão volta ao layout inicial. A escolha fica salva neste navegador.',
  },
  {
    id: 'expansao',
    titulo: 'Expansão do pedido',
    oQueE:
      'Clicar no número do PD busca, só nesse momento, o código e a descrição dos produtos. As sublinhas passam pelos mesmos filtros da linha, então a soma delas é o valor da grade. O código do produto abre a consulta de estoque do Gerenciador: primeiro a escolha entre o item filtrado e os componentes, depois a grade de empenho, estoque e saldo projetado.',
    comoLe:
      'Expandir todos detalha os pedidos visíveis (até 300). Se o Gerenciador mudar no meio da consulta, a tela atualiza a grade e pede para abrir o pedido de novo, em vez de mostrar uma soma diferente. O código azul do produto segue o mesmo fluxo da coluna Código do Gerenciador.',
    detalhes: [
      {
        titulo: 'Exportar',
        texto:
          'A planilha segue a visão da tela. Pedido expandido sai nas linhas de produto; pedido fechado sai na linha sintética. Somar a coluna de saldo na planilha reproduz o total geral.',
      },
    ],
  },
];

export default function PdDinamicoAjudaModal({ aberto, onClose }: PdDinamicoAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler o PD Dinâmico"
      subtitulo="Tabela dinâmica dos pedidos em aberto."
      introducao="A fonte é a mesma do Gerenciador de Pedidos, incluindo previsão atualizada e a sinalização de Card. A grade mostra o consolidado; o produto só aparece quando você abre o pedido."
      secoes={SECOES}
      tituloId="pd-dinamico-ajuda-titulo"
    />
  );
}
