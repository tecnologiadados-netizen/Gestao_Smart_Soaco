import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type ConciliacaoCartoesAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'universo',
    titulo: 'Quais títulos entram',
    oQueE:
      'A grade lista as contas a receber de crédito e débito do Shop9 que ainda não foram baixadas. O recorte é o mesmo dos títulos a receber da DFC projetada: situação em aberto, vencimento a partir de 2024, plano Cartão de Crédito/Débito/Convênio, sem cabeçalho “conta pai”.',
    comoLe:
      'Crédito e débito aparecem juntos. Títulos já quitados ficam de fora. Vencidos em aberto continuam na lista, porque a conciliação precisa achar o que ainda não baixou, inclusive o que a DFC já não projeta para frente.',
  },
  {
    id: 'nsu',
    titulo: 'NSU e autorização',
    oQueE:
      'No Shop9 o NSU preenchido está no campo TEF_SNSU, ao lado do TEF_NSU (este último costuma vir vazio). A autorização do título, quando existir, também entra no cruzamento.',
    comoLe:
      'O arquivo da Cielo traz NSU/DOC e código de autorização. O cruzamento casa primeiro pelo NSU, depois usa parcela, data da venda, final do cartão e valor para não misturar NSU repetido em dias diferentes.',
  },
  {
    id: 'arquivo',
    titulo: 'Arquivo da Cielo',
    oQueE:
      'Importe o extrato eletrônico (TXT/RET/EDI layout 15, registros E) ou a planilha/CSV exportada do portal, com colunas de NSU e autorização.',
    comoLe:
      'Depois de Filtrar, use Importar Cielo. Conciliado = NSU encontrado e valor bruto igual. Divergente = NSU encontrado com valor bruto diferente. Só Shop9 = título em aberto sem linha no arquivo. Só Cielo = linha do arquivo sem título em aberto correspondente. A conferência da taxa aparece na coluna Taxa, separada da situação do NSU.',
  },
  {
    id: 'taxas',
    titulo: 'Taxas promocionais Cielo',
    oQueE:
      'O botão Taxas promocionais, na faixa de filtros, abre a tabela Cielo por produto e bandeira: débito, crédito à vista e parcelado de 2x a 12x, para Visa, Master, Elo e Amex. A taxa esperada usa a bandeira e o total de parcelas do título (MASTER 6X usa parcelado 6x, não a parcela atual). O Shop9 grava o valor bruto e o desconto em Valor_Taxa. A taxa esperada é o bruto vezes o percentual da célula, arredondado em centavos.',
    comoLe:
      'A tabela já vem com as taxas promocionais, válidas com o incentivo de R$ 100.000,00/mês. Dá para ajustar uma célula e salvar. Clique em Filtrar. Taxa ok = o desconto do Shop9 bate com a célula daquela bandeira e produto (tolerância de 2 centavos). Taxa divergente = o Shop9 ou a Cielo descontou outro valor. Sem taxa = Credishop, PagBank, Amex débito ou modalidade sem célula. Depois de importar a Cielo, a taxa e o valor líquido do arquivo também entram na conferência.',
  },
  {
    id: 'busca',
    titulo: 'Busca',
    oQueE: 'O campo de busca filtra a grade já carregada.',
    comoLe:
      'Sem % a busca contém o texto. Com % você refina: 288% começa com 288, %CIELO termina com CIELO. A busca olha NSU, autorização, administradora, descrição, cliente e empresa.',
  },
];

export default function ConciliacaoCartoesAjudaModal({
  aberto,
  onClose,
}: ConciliacaoCartoesAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler a Conciliação de Cartões"
      subtitulo="Títulos Shop9 em aberto cruzados com o arquivo da Cielo."
      introducao="A tela parte dos mesmos títulos a receber de cartão que a DFC já usa na projeção e compara com o arquivo da Cielo pelo NSU."
      secoes={SECOES}
      tituloId="conciliacao-cartoes-ajuda-titulo"
    />
  );
}
