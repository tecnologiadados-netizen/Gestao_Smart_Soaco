import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

export type SycroOrderAjudaModalProps = {
  aberto: boolean;
  onClose: () => void;
};

const SECOES: SecaoAjuda[] = [
  {
    id: 'kanban',
    titulo: 'Colunas do Kanban',
    oQueE:
      'Fluxo visual dos cards: Aberto (PENDING) → Carradas em andamento → G.The/Retiradas → Disponível (por tag) → Faturado (FINISHED, no modal).',
    comoLe:
      'Arraste/atualize o card conforme o andamento comercial. A coluna Disponível depende da tag, não só da faixa de rota.',
  },
  {
    id: 'disponivel',
    titulo: 'Tag Disponível',
    oQueE:
      'Marca o card como disponível para o próximo passo comercial/logístico, movendo-o para a lane “Disponível”.',
    comoLe:
      'Independe da categoria de rota do Gerenciador. No Gerenciador, “Disponível” aparece no Status como sinal vindo desta comunicação. Se a previsão estiver não confiável, o clique abre um aviso no centro da tela: atualize a previsão para hoje ou um dia seguinte e marque Previsão confiável como Sim. Só então o card pode ir para Disponível.',
  },
  {
    id: 'fila',
    titulo: 'MINHA FILA',
    oQueE:
      'Filtro/visão de cards que aguardam sua resposta, com destaques de entrega hoje/amanhã, atraso >24h e ordenação por urgência.',
    comoLe:
      'Use “ver meus” / time que deve responder para focar o que é ação sua. Priorize entrega imediata e cards parados há mais de 24h.',
  },
  {
    id: 'acao',
    titulo: 'Ação e responsáveis',
    oQueE:
      'Rótulo “🔴 AÇÃO: …” indica quem precisa responder. Há responsável principal e, quando aplicável, segundo responsável. No Novo Card, o responsável adicional sai do Time comercial do usuário (Só Aço ou Lojas), conforme a Equipe comercial do vendedor/representante no Nomus: Só Móveis equivale a Lojas; Só Aço - Televendas, Só Aço - Projetos e Só Aço - Representantes equivalem a Só Aço. Pedido sem vendedor, ou vendedor sem essa equipe, não permite criar o card.',
    comoLe:
      'Se o card está na sua fila com AÇÃO, a próxima mensagem/decisão é sua. Trocar responsável move a bola sem fechar o card. Ao criar, escolha alguém do mesmo time comercial do vendedor; se você já for desse time, o sistema usa você como responsável adicional.',
  },
  {
    id: 'previsao',
    titulo: 'Alterar previsão no card',
    oQueE:
      'Pelo card você pode gravar nova previsão com motivo e observação, com opção de replicar por carrada (excluindo categorias que o Gerenciador não replica).',
    comoLe:
      'A previsão do card e a do Gerenciador podem divergir temporariamente — o aviso amarelo sinaliza isso. Mensagem ≠ observação.',
    detalhes: [
      {
        titulo: 'Mensagem',
        texto: 'Chat interno da comunicação PD (histórico do diálogo).',
      },
      {
        titulo: 'Observação',
        texto: 'Complemento do motivo de reprogramação no Gerenciador — não substitui a mensagem do chat.',
      },
      {
        titulo: 'Previsão confiável',
        texto:
          'No toggle, escolha Sim ou Não (sempre abre no meio). O campo de data aceita o dia de hoje e os seguintes. Nessas datas dá para marcar Sim, inclusive se a data prometida continuar a mesma e a previsão ainda estiver não confiável — Sim grava a previsão como confiável e libera a tag Disponível. Não = data provisória na grade do Gerenciador. A alteração entra no histórico do card nos dois casos e, quando for Não, o histórico marca a previsão como provisória. Sem escolha no meio, o salvamento é bloqueado. Não é possível escolher Não enquanto o card estiver com a tag Disponível: desmarque Disponível e só então grave a previsão como não confiável. As duas marcas não coexistem.',
      },
      {
        titulo: 'Justificativa (PDF)',
        texto:
          'Com nova data prometida, o PDF assinado fica disponível para anexar. Em motivo não abonado é obrigatório; em motivo abonado é opcional — se anexar, o arquivo é gravado no histórico do pedido (Gerenciador / Pedidos Encerrados).',
      },
    ],
  },
  {
    id: 'novo',
    titulo: 'Novo card e histórico',
    oQueE:
      'Crie card a partir de PD/rota; acompanhe notificações e o histórico do pedido.',
    comoLe:
      'Antes de abrir card novo, confira se já existe comunicação ativa para o mesmo PD. Use o histórico para não repetir perguntas ao comercial.',
    detalhes: [
      {
        titulo: 'O que o histórico mostra',
        texto:
          'Criação do card, alteração de previsão (inclusive provisória), motivo, mensagem, marcação de disponível/não disponível e as demais mensagens. Alteração de data de produção não aparece neste modal.',
      },
      {
        titulo: 'Responder comentários e alerta por e-mail',
        texto:
          'Em cada comentário do histórico (de cards ainda abertos), clique em "Responder" para responder diretamente àquele comentário. A resposta exibe a citação do comentário original e envia automaticamente um e-mail com a prévia para o autor do comentário respondido — se essa resposta também for respondida, o autor dela é notificado da mesma forma.',
      },
    ],
  },
  {
    id: 'whatsapp',
    titulo: 'Alerta WhatsApp (Loja × Indústria)',
    oQueE:
      'Ao marcar DISPONÍVEL ou NÃO DISPONÍVEL, o sistema envia WhatsApp (Integração → SMS) para o grupo do escopo do vendedor do PD no Nomus.',
    comoLe:
      'O escopo é o nome do vendedor (sem acento, maiúsculas). Lista da Loja: Gilvania, Miriam, Larissa Cristine, Maria Leopoldina, Roberto e SO MOVEIS. Lista da Indústria: Antonio Luis, Marcos Amorim, Idelgasto, Airton Representações, James, Jonas, Larisse Narlla, Maria Clara, Gold e Henrique Representação. Vendedor fora das duas listas (ou sem vendedor) cai na Indústria. Cliente, vendedor e descrição dos produtos vêm do Gerenciador; se o PD já saiu da lista ativa, o alerta busca em Pedidos Encerrados.',
  },
];

export default function SycroOrderAjudaModal({ aberto, onClose }: SycroOrderAjudaModalProps) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler a Comunicação PD"
      subtitulo="Kanban, fila, responsáveis, previsão e vínculo com o Gerenciador."
      introducao="Comunicação interna sobre pedidos (Sycro/Comunicação PD). Os cards refletem o diálogo comercial e alimentam sinais (Card/Disponível) no Gerenciador de Pedidos."
      secoes={SECOES}
      tituloId="sycro-ajuda-titulo"
    />
  );
}
