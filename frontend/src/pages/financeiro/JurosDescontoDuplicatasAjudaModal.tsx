import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type JurosDescontoDuplicatasAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'recorte',
    titulo: 'Quais lançamentos entram',
    oQueE:
      'A grade lista os lançamentos financeiros do Nomus originados do borderô de desconto de duplicatas que já tiveram retorno. O lançamento precisa ter borderô preenchido e um movimento de retorno com arquivo de retorno.',
    comoLe:
      'Borderô ainda sem arquivo de retorno fica de fora. Cada linha é um lançamento, com o código da conta a receber, o borderô, o cliente, as datas e o valor. Não há detalhe analítico por célula: a grade já é a lista completa do recorte.',
  },
  {
    id: 'juros',
    titulo: 'Multa e juros',
    oQueE:
      'A coluna Multa e juros mostra o campo multaJuros do lançamento no Nomus. É o mesmo valor que o CRM a receber exibe em Total Juros.',
    comoLe:
      'Vazio significa que o Nomus ainda não gravou multa e juros nesse lançamento. O botão Alterar juros abre o valor atual e permite informar o novo valor. A gravação altera somente multaJuros. Os demais campos do lançamento permanecem iguais.',
  },
  {
    id: 'gravacao',
    titulo: 'Alterar juros',
    oQueE:
      'A alteração exige a permissão de alterar desta rotina. Quem só visualiza consulta a grade e o valor atual.',
    comoLe:
      'Informe um número maior ou igual a zero. Se limpar o campo e gravar, o Nomus fica com multa e juros vazios. Depois de gravar, a linha é relida e a grade acompanha o novo valor. O CRM a receber passa a mostrar esse valor em Total Juros.',
  },
  {
    id: 'busca',
    titulo: 'Busca',
    oQueE: 'O campo de busca filtra a grade já carregada.',
    comoLe:
      'Sem % a busca contém o texto. Com % você refina: 296% começa com 296, %Guedes termina com Guedes. Cada coluna da grade é testada à parte: código do lançamento, código da conta, borderô, cliente, descrição, datas, valor e multa/juros.',
  },
];

export default function JurosDescontoDuplicatasAjudaModal({
  aberto,
  onClose,
}: JurosDescontoDuplicatasAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler Juros de Descontos de Duplicatas"
      subtitulo="Lançamentos do borderô que já tiveram retorno, com correção só da multa e juros."
      introducao="A tela parte dos lançamentos do Nomus ligados ao borderô de desconto de duplicatas e mantém apenas os que já voltaram com arquivo de retorno."
      secoes={SECOES}
      tituloId="juros-desconto-duplicatas-ajuda-titulo"
    />
  );
}
