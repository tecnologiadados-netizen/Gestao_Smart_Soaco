import AjudaTelaModal, { type SecaoAjuda } from '../../components/AjudaTelaModal';

const SECOES: SecaoAjuda[] = [
  {
    id: 'cadastro',
    titulo: 'Cadastro de sistemas',
    oQueE:
      'Esta tela cadastra os sistemas de rotina que aparecem na Início. Cada registro tem nome, link, descrição, classificação interno ou externo, ordem e status ativo.',
    comoLe:
      'Clique em Novo sistema, preencha os campos, marque Interno ou Externo e salve. Hoje o Nomus é externo; os demais sistemas cadastrados são internos. Na coluna Ações, abra a lista suspensa para Editar, Inativar, Ativar, Atualizar prévia, Enviar prévia ou Excluir. Inativar tira o card da Início sem apagar o cadastro. A descrição aparece no verso do card quando o usuário passa o mouse.',
  },
  {
    id: 'previa',
    titulo: 'Prévia da tela de login',
    oQueE:
      'Ao salvar um sistema novo, ou ao clicar em Atualizar prévia, o Gestão abre o link, espera vídeos ou animações da tela de login e captura a imagem. Essa captura fica de reserva. Na Início, o card mostra a prévia ao vivo, inclusive o robô em movimento do Otimiza.',
    comoLe:
      'Se a captura falhar, abra Ações e use Enviar prévia com uma imagem PNG, JPEG ou WEBP. A lista mostra essa imagem. Na Início, o usuário vê a tela de login ao vivo.',
  },
  {
    id: 'inicio',
    titulo: 'O que aparece na Início',
    oQueE:
      'A tela Início lista só os sistemas ativos, na ordem cadastrada. Sistemas inativos ficam guardados aqui e somem dos cards.',
    comoLe:
      'Depois de alterar nome, link, descrição ou status, volte à Início para conferir o card. Abrir sistema usa o link salvo neste cadastro.',
  },
  {
    id: 'excluir',
    titulo: 'Excluir sistema',
    oQueE:
      'Excluir remove o sistema do cadastro e da Início. A ação pede confirmação no centro da tela e a senha do usuário logado.',
    comoLe:
      'Abra Ações, clique em Excluir, confira o nome do sistema, digite sua senha e confirme. Sem a senha correta o cadastro permanece. Para só ocultar o card, use Inativar.',
  },
];

export default function SistemasExternosAjudaModal({
  aberto,
  onClose,
}: {
  aberto: boolean;
  onClose: () => void;
}) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler Sistemas externos"
      subtitulo="Cadastro, link e prévia da tela de login."
      introducao="O cadastro alimenta os cards da tela Início. A prévia é a captura da tela de login do sistema."
      secoes={SECOES}
      tituloId="sistemas-externos-ajuda-titulo"
    />
  );
}
