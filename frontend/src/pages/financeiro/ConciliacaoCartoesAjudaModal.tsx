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
      'A grade lista as contas a receber de crédito e débito do Shop9 que ainda não foram baixadas. O recorte é o mesmo dos títulos a receber da DFC projetada: situação em aberto, vencimento a partir de 2024, plano Cartão de Crédito/Débito/Convênio, sem cabeçalho “conta pai”. Venda de e Venda até recortam pela data de emissão do título.',
    comoLe:
      'Crédito e débito aparecem juntos. Títulos já quitados ficam de fora. Vencidos em aberto continuam na lista, porque a conciliação precisa achar o que ainda não baixou. Sem as datas de venda, Filtrar traz todos os títulos em aberto.',
  },
  {
    id: 'nsu',
    titulo: 'NSU, parcelas e recebimento de uma vez',
    oQueE:
      'No Shop9 o NSU preenchido está no campo TEF_SNSU. As parcelas da mesma venda repetem esse NSU. O arquivo da Cielo pode trazer uma linha por parcela ou o recebimento de uma vez, com o valor da venda inteira.',
    comoLe:
      'O cruzamento casa pelo NSU e usa parcela, data da venda, final do cartão e valor. Quando a linha da Cielo cobre a soma das parcelas do mesmo NSU, todas as parcelas ficam conferidas. A taxa pode vir preenchida só em algumas linhas: a tela aproveita a taxa informada e reparte quando ela é da venda inteira. Taxa da planilha com sinal negativo entra pelo valor absoluto.',
  },
  {
    id: 'arquivo',
    titulo: 'Importar confere; Conciliar baixa',
    oQueE:
      'Importe o extrato eletrônico (TXT/RET/EDI layout 15, registros E) ou a planilha/CSV do portal. A importação só confere. O título continua em aberto no Shop9 e a situação fica Conferido ou Divergente, nunca Conciliado nessa etapa.',
    comoLe:
      'Conferido = NSU encontrado e valor bruto igual, inclusive quando as parcelas foram recebidas de uma vez. Divergente = NSU encontrado com valor bruto diferente. Só Shop9 = título em aberto sem linha no arquivo. Só Cielo = linha do arquivo sem título em aberto. Marque o checkbox no início da linha dos conferidos e divergentes, clique em Conciliar, escolha a data da baixa e a conta bancária. Só então o Shop9 quita o título, credita o líquido e o título sai da lista de abertos.',
  },
  {
    id: 'taxas',
    titulo: 'Taxas promocionais Cielo',
    oQueE:
      'O botão Taxas promocionais abre a tabela Cielo por produto e bandeira: débito, crédito à vista e parcelado de 2x a 12x, para Visa, Master, Elo e Amex. A taxa esperada usa a bandeira e o total de parcelas do título. O Shop9 grava o valor bruto e o desconto em Valor_Taxa. A comparação usa o valor absoluto da taxa, porque a planilha da Cielo costuma trazer o desconto negativo.',
    comoLe:
      'Taxa ok = o desconto bate com a célula daquela bandeira e produto, com tolerância de 2 centavos. Divergência positiva = a Cielo ou o Shop9 cobrou menos do que o cadastro. Divergência negativa = cobrou mais do que o cadastro. Sem taxa = Credishop, PagBank, Amex débito ou modalidade sem célula. Depois de importar, prevalece a cobrança da Cielo quando ela puder ser comparada.',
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
      subtitulo="Títulos Shop9 em aberto conferidos com o arquivo da Cielo."
      introducao="A tela parte dos mesmos títulos a receber de cartão que a DFC já usa na projeção, confere com o arquivo da Cielo pelo NSU e só baixa no Shop9 quando você confirma em Conciliar."
      secoes={SECOES}
      tituloId="conciliacao-cartoes-ajuda-titulo"
    />
  );
}
