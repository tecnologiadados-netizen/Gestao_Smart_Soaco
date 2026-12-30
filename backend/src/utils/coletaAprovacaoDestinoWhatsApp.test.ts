import { describe, expect, it } from 'vitest';
import {
  aprovadorUsaGrupoColetasMf,
  escolherJidGrupoColetasMf,
  grupoEhEnvioColetasMf,
  JID_GRUPO_COLETAS_MF,
} from './coletaAprovacaoDestinoWhatsApp.js';

describe('destino WhatsApp da aprovação de coleta', () => {
  it('reconhece só o login do Marques Filho', () => {
    expect(aprovadorUsaGrupoColetasMf('marquesfilho')).toBe(true);
    expect(aprovadorUsaGrupoColetasMf(' MarquesFilho ')).toBe(true);
    expect(aprovadorUsaGrupoColetasMf('marquesfilho2')).toBe(false);
    expect(aprovadorUsaGrupoColetasMf('franciscomarques')).toBe(false);
  });

  it('reconhece o grupo mesmo com variação de maiúsculas', () => {
    expect(grupoEhEnvioColetasMf('Envio de Coletas - MF')).toBe(true);
    expect(grupoEhEnvioColetasMf('Envio de coletas - MF')).toBe(true);
    expect(grupoEhEnvioColetasMf('Gestão entradas (MF + Davi)')).toBe(false);
  });

  it('escolhe o JID do grupo pelo nome e usa o JID conferido se a lista vier vazia', () => {
    expect(
      escolherJidGrupoColetasMf([
        { jid: '111@g.us', subject: 'Outro grupo' },
        { jid: '120363432662163489@g.us', subject: 'Envio de coletas - MF' },
      ])
    ).toBe('120363432662163489@g.us');
    expect(escolherJidGrupoColetasMf([])).toBe(JID_GRUPO_COLETAS_MF);
  });
});
