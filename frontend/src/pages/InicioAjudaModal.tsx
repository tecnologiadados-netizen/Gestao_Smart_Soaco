import AjudaTelaModal, { type SecaoAjuda } from '../components/AjudaTelaModal';

const SECOES: SecaoAjuda[] = [
  {
    id: 'inicio',
    titulo: 'Tela inicial',
    oQueE:
      'A Início é a tela padrão depois do login. Ela reúne os sistemas de rotina em cards, cada um com a prévia ao vivo da tela de login e a classificação interno ou externo.',
    comoLe:
      'Depois do login, o Gestão abre esta tela. Use os cards para abrir Nomus, Otimiza, Universidade Só Aço e os demais sistemas cadastrados. O menu lateral continua disponível para as telas internas do Gestão. Ao sair e entrar de novo, o sistema volta para a Início.',
  },
  {
    id: 'cards',
    titulo: 'Cards dos sistemas',
    oQueE:
      'Cada card mostra a tela de login ao vivo, o nome, a classificação interno ou externo, o link e o botão Abrir sistema. Hoje o Nomus é externo; Otimiza e Universidade Só Aço são internos. No Otimiza, o robô da tela de login aparece em movimento. O clique em Abrir sistema abre o endereço em nova aba.',
    comoLe:
      'Passe o mouse sobre o card: ele vira como uma carta e mostra a descrição da aplicação. No verso, Abrir sistema também abre o link.',
  },
  {
    id: 'cadastro',
    titulo: 'Cadastro em Integração',
    oQueE:
      'Os cards vêm do cadastro em Integração › Sistemas externos. Lá se informa nome, link, descrição, classificação interno ou externo, ordem e se o sistema está ativo.',
    comoLe:
      'Ao salvar um sistema novo, o Gestão captura a prévia do login e espera animações ou vídeos da tela. No cadastro, a lista suspensa Ações reúne Atualizar prévia, Inativar, Ativar e Excluir. Inativar tira o card da Início; Ativar devolve. Excluir pede confirmação e a senha do usuário. Na Início, o card abre a prévia ao vivo. Só sistemas ativos aparecem na Início.',
  },
];

export default function InicioAjudaModal({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  return (
    <AjudaTelaModal
      aberto={aberto}
      onClose={onClose}
      titulo="Como ler a tela Início"
      subtitulo="Sistemas de rotina, prévia do login e verso do card."
      introducao="A Início concentra os atalhos para os sistemas de rotina. A prévia, a classificação e a descrição vêm do cadastro em Integração."
      secoes={SECOES}
      tituloId="inicio-ajuda-titulo"
    />
  );
}
