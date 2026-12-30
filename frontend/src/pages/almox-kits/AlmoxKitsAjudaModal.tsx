import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type AlmoxKitsAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'fluxo',
    titulo: 'Entrada no Nomus, saída no Gestão',
    oQueE:
      'O setor 45 — ALMOXARIFADO KITS - GESTÃO SMART no Nomus requisita componentes ao almoxarifado. Os kits são os produtos ativos da família 79 — KITS DE MONTAGENS. Os componentes são os itens das listas de materiais desses kits. A entrada continua no Nomus. A baixa da montagem é o apontamento nesta tela. A saída do kit pronto é lançada no Gestão no atendimento da solicitação, com o setor do cadastro de quem requisitou. Entrada por inventário e saída por inventário também vêm do Nomus.',
    comoLe:
      'Na implantação do setor 45, o Gestão grava o saldo atual desse setor como saldo inicial. Depois, só o aumento do saldo Nomus vira entrada nova. A saída comum do Nomus deixa de alimentar este estoque. Quando o Nomus gera entrada por inventário ou saída por inventário, o saldo Gestão daquele item passa a ser a quantidade inventariada. Apontamento, saída e estorno feitos depois do inventário continuam alterando esse saldo. O estoque do kit no Gestão é saldo inicial + entradas novas do Nomus + apontamentos ainda ativos − saídas ainda ativas. Depois de um inventário, o saldo inicial do item é a quantidade inventariada, e entram só os apontamentos, as saídas e as entradas posteriores.',
  },
  {
    id: 'painel',
    titulo: 'Painel e origem dos indicadores',
    oQueE:
      'O painel mostra quatro indicadores, o gráfico de apontamentos por dia e o ranking de apontamentos por produto. O filtro de início e fim vale para kits apontados, componentes baixados, o gráfico diário e o ranking. Esses números consideram só a quantidade que continua ativa depois dos estornos. Componentes com saldo conta os itens das listas de materiais dos kits da família 79 que têm saldo Gestão. Capacidade de produção continua no saldo atual. Saldo Gestão = saldo inicial + entradas novas do Nomus − baixas dos apontamentos. Se houve inventário, o saldo inicial passa a ser a quantidade inventariada e as baixas contadas são só as posteriores. Capacidade de produção conta quantos modelos de kit dá para montar agora com o saldo atual. A possibilidade de produção máxima por kit é calculada sozinha: cada modelo usa o saldo Gestão atual inteiro, sem descontar o que os outros kits também poderiam usar. Por isso as quantidades do gráfico não se somam.',
    comoLe:
      'Informe início e fim e clique em Filtrar. O período pode ter no máximo 93 dias. O filtro atualiza só os apontamentos; saldo e capacidade permanecem no estoque atual. Depois de apontar, atender uma solicitação ou estornar, o histórico e o painel atualizam com o saldo Gestão, sem esperar uma nova leitura do Nomus. Atualizar relê o Nomus. Clique no indicador para abrir a origem. Kits apontados, componentes baixados e componentes com saldo abrem a lista. Capacidade de produção abre a possibilidade de produção máxima por kit; o número do card é a mesma contagem de modelos com saldo para montar. Cada linha mostra o código e a descrição em cima, e a barra com o máximo daquele kit embaixo. Esse máximo vale só para o kit da linha. Clique no kit para ver a ficha e o componente que limita a montagem. Na ficha, o filtro fica no cabeçalho de cada coluna: Componente, Unidade, Por kit e Saldo Gestão. No detalhe, Voltar retorna ao gráfico. No gráfico de apontamentos por dia, o valor aparece acima da barra. Clique na barra do dia para ver os apontamentos daquela data. No ranking, o produto no topo é o mais apontado; a soma das linhas é a mesma quantidade do card Kits apontados. Clique na linha para ver os apontamentos daquele produto. Os modais de apontamento, de baixa e de componente mostram o número do apontamento. No modal de componente, saldo inicial + entradas novas − baixas Gestão é o saldo da linha. Os movimentos no Nomus e as baixas no Gestão aparecem em tabelas, com data, sentido, quantidade e tipo do movimento.',
  },
  {
    id: 'movimentacoes',
    titulo: 'Movimentações',
    oQueE:
      'A guia Movimentações tem duas subabas. Apontamentos registra a montagem do kit e baixa os componentes da lista de material. Solicitações lista os pedidos feitos na guia Requisições. O atendimento da solicitação registra a saída do kit pronto para o setor do cadastro de quem requisitou.',
    comoLe:
      'Abra Movimentações e escolha Apontamentos ou Solicitações. Na subaba de apontamento a busca do kit lista os kits ativos da família 79 — KITS DE MONTAGENS. Use % como curinga.',
  },
  {
    id: 'requisicoes',
    titulo: 'Requisições',
    oQueE:
      'A guia Requisições registra o pedido de um ou mais kits. O setor requisitante vem do cadastro do usuário logado e não pode ser trocado na tela. Cada kit entra com a quantidade. A solicitação ainda não baixa o estoque: ela fica pendente até o atendimento na subaba Solicitações.',
    comoLe:
      'Abra Requisições. O setor requisitante aparece preenchido com o setor do cadastro do usuário; sem esse setor a solicitação não é enviada. Esse setor será o destino da saída no atendimento. Depois escolha o kit, informe a quantidade e clique em Incluir kit. A lista de kit mostra a descrição completa; arraste a barra inferior da lista para aumentar ou diminuir sua largura e altura, ou clique duas vezes nessa barra para restaurar o tamanho inicial. A busca aceita % como curinga. Repita para incluir outro kit. Confira a lista, ajuste a quantidade se precisar e clique em Enviar solicitação. Cada kit pode aparecer só uma vez na mesma solicitação: depois de incluído, ele sai da busca de kits e volta se for removido da lista. Depois do envio, a solicitação aparece para os responsáveis pelo atendimento em Movimentações › Solicitações e no Histórico de requisições do requisitante. Ver requisições libera a guia e a consulta. Realizar requisição libera o envio. Ver histórico de requisições mostra o histórico; com essa permissão, o grupo escolhe ver as requisições de todos ou apenas as do próprio usuário. Essas permissões não liberam Movimentações nem Apontamentos.',
  },
  {
    id: 'solicitacoes',
    titulo: 'Solicitações',
    oQueE:
      'A subaba Solicitações mostra os pedidos da guia Requisições, com número, data e hora, solicitante, kits e situação: pendente, parcial ou atendida. O clique na linha abre o usuário, a data, o horário, os produtos e as quantidades. A saída do kit acontece só nesse atendimento.',
    comoLe:
      'Abra Movimentações e escolha Solicitações. Essa subaba aparece somente para quem pode Atender ou Cancelar requisições; apenas ver ou realizar uma requisição não libera Movimentações. Clique na solicitação para ver o usuário, a data, o horário, o setor requisitante, os produtos e as quantidades. Solicitação antiga, gravada com finalidade, ainda mostra esse texto. Para cada kit pendente, o setor de destino já vem marcado com o setor do cadastro de quem requisitou e não pode ser alterado. Escolha na lista a quantidade a atender, até o saldo restante, e clique em Atender. Só as solicitações antigas, gravadas antes do setor requisitante, pedem a escolha do setor de produção. Confirme com a senha e a saída do kit é gravada. Se a quantidade for menor que a solicitada, o item e a requisição ficam parciais e podem ser abertos novamente para atender o restante. Sem estoque suficiente, o atendimento escolhido é bloqueado. Quando todo o saldo de todos os kits sair, a solicitação fica atendida. Cada saída parcial aparece separadamente e pode ser estornada; o saldo volta a ficar disponível para atendimento. Quem tem Atender requisições pode atender e estornar saídas. Quem tem Cancelar requisições vê o botão Cancelar solicitação. O cancelamento pede o motivo e só vale enquanto não houver quantidade atendida; se houver, estorne as saídas antes.',
  },
  {
    id: 'apontamento',
    titulo: 'Apontamentos',
    oQueE:
      'Cada kit usa a Lista de Produção do Nomus; se ela não existir, vale a lista padrão. Os componentes são os itens dessa lista. Apontar N kits baixa N × quantidade de cada componente e aumenta o estoque do kit.',
    comoLe:
      'Escolha o kit no campo com busca, pesquisando pelo código ou pela descrição. A lista mostra a descrição completa; arraste a barra inferior da lista para aumentar ou diminuir sua largura e altura, ou clique duas vezes nessa barra para restaurar o tamanho inicial. O campo Estoque do kit mostra o saldo Gestão daquele kit e fica bloqueado para edição: saldo inicial, mais entradas novas do Nomus, mais a quantidade ainda ativa dos apontamentos, menos as saídas ainda ativas. Se houve inventário, essa conta parte da quantidade inventariada. Informe a quantidade. A lista de material mostra a unidade de medida, a quantidade por kit, o necessário e o saldo de cada componente. O botão Confirmar apontamento permanece disponível mesmo sem saldo. Sem saldo suficiente, o clique mostra no centro da tela os insumos que precisam ser requisitados, com a quantidade que falta, e o apontamento não é gravado. Ao confirmar, digite a senha do usuário logado. Sem a senha correta o apontamento não é gravado. Depois da senha, a tela mostra o carregamento no centro e depois o ícone de concluído. Cada apontamento recebe um número sequencial, começando em 01. Esse número aparece no histórico e nos modais que citam o registro. O histórico de apontamentos é uma tabela com número, kit, descrição, quantidade apontada, estornada e ativa, data, responsável e situação. A tabela tem altura limitada; role para ver os registros anteriores. O apontamento entra no histórico, com a opção de estornar. Ao estornar, escolha na lista a quantidade, que vai só até o que ainda está ativo naquele apontamento e também não pode passar do estoque atual do kit, porque parte pode já ter saído no atendimento de uma solicitação. Só essa quantidade volta ao saldo Gestão, e o restante continua apontado. O histórico, os indicadores e o estoque do kit atualizam em seguida com esse saldo. Quem tem Realizar apontamento, ou Apontamentos — editar, pode apontar e estornar.',
  },
  {
    id: 'saidas',
    titulo: 'Saídas',
    oQueE:
      'A saída registra o kit que deixa o estoque deste almoxarifado no atendimento da solicitação. O destino é o setor do cadastro de quem requisitou. A quantidade sai do estoque Gestão do kit. Os componentes da montagem continuam baixados, porque o kit já estava montado.',
    comoLe:
      'Abra a solicitação e atenda o kit pendente. O destino é o setor requisitante, fixo; o sistema recusa outro setor. Sem estoque suficiente a saída é bloqueada. Ao confirmar, digite a senha do usuário logado. Cada saída recebe um número sequencial, começando em 01. O item atendido mostra o número da saída e o setor de destino. Estornar, no próprio item, devolve a quantidade escolhida ao estoque do kit. O estorno completo reabre o item da solicitação. O estoque da guia Estoque atualiza em seguida.',
  },
  {
    id: 'estoque',
    titulo: 'Estoque',
    oQueE:
      'A guia Estoque tem duas grades. Somente pai lista cada kit ativo da família 79 — KITS DE MONTAGENS, com a quantidade em estoque: saldo inicial, mais entradas novas do Nomus, mais a quantidade ainda ativa dos apontamentos, menos as saídas ainda ativas. Se o kit teve entrada ou saída por inventário, o saldo inicial dessa conta é a quantidade inventariada. Somente filho lista os componentes das listas de materiais desses kits. Qtde em Kit é a quantidade desse componente que já está nos kits em estoque, somando kit a kit a quantidade do kit vezes a quantidade da ficha. Qtde Livre é o saldo Gestão do componente solto. Qtde total é a soma dessas duas quantidades.',
    comoLe:
      'Abra a guia Estoque e escolha Somente pai ou Somente filho. Acima da grade aparece a quantidade de linhas. O filtro fica no cabeçalho de cada coluna; com filtro ativo, a legenda mostra quantas linhas ficaram de quantas a grade tem. Na grade dos kits, Qtde é o estoque atual daquele kit da família 79. Na grade dos componentes, aparecem só os itens das listas de materiais; confira Qtde em Kit, Qtde Livre e Qtde total na mesma linha. Clique em Qtde em Kit para ver os kits em estoque que usam aquele componente; a soma da coluna Alocado é o mesmo número da grade. O estorno do apontamento reduz o estoque do kit e devolve o componente ao saldo livre. A saída do atendimento reduz o estoque do kit e a Qtde em Kit, sem devolver o componente ao saldo livre. O estorno da saída devolve o kit ao estoque.',
  },
];

export default function AlmoxKitsAjudaModal({ aberto, onClose }: AlmoxKitsAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler — Almoxarifado de kits"
      subtitulo="Painel de indicadores, requisições, movimentações da montagem e das solicitações, e estoque dos kits e dos componentes."
      introducao="Controle do setor Almoxarifado de Kits: o Nomus alimenta o estoque com as requisições atendidas; o Gestão baixa os componentes quando o kit é apontado, registra o pedido interno de kits e dá saída do kit pronto no atendimento da solicitação, para o setor do cadastro de quem requisitou."
      secoes={SECOES}
      tituloId="almox-kits-ajuda-titulo"
    />
  );
}
