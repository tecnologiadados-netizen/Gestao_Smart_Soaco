import AjudaTelaModal, { type SecaoAjuda } from '../../../components/AjudaTelaModal';

export type NcgAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'o-que-e',
    titulo: 'O que é a NCG',
    oQueE:
      'Necessidade de Capital de Giro = Ativo Cíclico Operacional (ACO) menos Passivo Cíclico Operacional (PCO). Mostra quanto de caixa a operação “prende” no ciclo comprar → estocar → vender → receber.',
    comoLe:
      'NCG positiva significa que a operação precisa de financiamento próprio ou de terceiros. A Necessidade Total de Caixa ainda soma passivo errático e serviço da dívida e desconta o saldo de caixa atual.',
    detalhes: [
      {
        titulo: 'Abas',
        texto:
          'NCG Atual é a foto de hoje (títulos + estoques). NCG Projetada (Só Aço) acrescenta necessidade líquida de MP de pedidos liberados/parciais e o receber desses pedidos no horizonte — nunca mistura isso na aba Atual.',
      },
      {
        titulo: 'Empresas',
        texto:
          'Só Aço (indústria Nomus), Só Móveis+RN (estoques Nomus 34/35/39 + Shop9 filial 6 da RN) e Só Refrigeração (Shop9 filial 1). Consolidado soma as três.',
      },
    ],
  },
  {
    id: 'estoques',
    titulo: 'Estoques e custo',
    oQueE:
      'Só entram os setores/filiais marcados nos parâmetros. Só Aço: almox secundário (2) e galpão bobina (19), valorizados pelo último custo da precificação (ICMS/PIS/COFINS abatidos). Móveis: setores 34, 35 e 39 no Nomus. RN e Refrigeração: estoque no Shop9.',
    comoLe:
      'O valor do estoque na ACO deve bater com a soma do modal por setor. Itens sem custo entram zerados e geram aviso.',
  },
  {
    id: 'titulos',
    titulo: 'Receber, pagar e parâmetros',
    oQueE:
      'Contas a receber (ACO) = vendas de produto a vencer no horizonte (conta 1.1.1). Contas a pagar (PCO) = títulos a pagar vencidos e a vencer no horizonte, só das categorias financeiras marcadas nos parâmetros (exceto empréstimos). Adiantamentos de cliente (geraAdiantamento=1) ficam só no PCO.',
    comoLe:
      'Em Parâmetros, marque quais categorias entram (fornecedores, pessoal, impostos, dívidas tributárias etc.). Impostos em atraso/parcelamentos podem ir para passivo errático quando ligados. Empréstimos nunca entram na NCG — só no serviço da dívida se o parâmetro estiver ligado.',
  },
  {
    id: 'integridade',
    titulo: 'Integridade grade = modal',
    oQueE:
      'Cada célula clicável abre o detalhe cuja soma é exatamente o valor consolidado. Nos drills de títulos, o modal começa resumido por categoria financeira (plano de contas); o clique na categoria lista os títulos. Em compras de MP fora do horizonte, o valor considerado na NCG pode ser zero enquanto o modal mostra o bruto.',
    comoLe:
      'Se algo não bater, use Atualizar (força recálculo) e confira os avisos no rodapé da tela.',
  },
];

export default function NcgAjudaModal({ aberto, onClose }: NcgAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler — NCG"
      subtitulo="Necessidade de Capital de Giro"
      introducao="Painel operacional de capital de giro do grupo: ACO, PCO, ciclos, estoques por setor e necessidade total de caixa — com drill até título/item."
      secoes={SECOES}
      tituloId="ajuda-ncg-titulo"
    />
  );
}
