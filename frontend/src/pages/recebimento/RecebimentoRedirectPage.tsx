import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  podeAcessarDigitacaoConferencia,
  podeAcessarGestaoMesa,
} from '../../utils/recebimentoPermissoes';

/** Abre a primeira tela de Recebimento permitida ao usuário. */
export default function RecebimentoRedirectPage() {
  const { hasPermission, recebeEmailQualidade } = useAuth();
  if (podeAcessarGestaoMesa(hasPermission) || recebeEmailQualidade) {
    return <Navigate to="/recebimento/mesa" replace />;
  }
  if (podeAcessarDigitacaoConferencia(hasPermission, recebeEmailQualidade)) {
    return <Navigate to="/recebimento/digitacao" replace />;
  }
  return <Navigate to="/sem-acesso" replace />;
}
