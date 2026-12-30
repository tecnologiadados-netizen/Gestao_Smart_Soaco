import { describe, expect, it } from 'vitest';
import { PERMISSOES } from '../config/permissoes.js';
import {
  escopoHistoricoRequisicoes,
  expandirPermissoesAlmoxKits,
  normalizarPermissoesAlmoxKits,
} from './almoxKitsPermissoes.js';

describe('permissões do almoxarifado de kits', () => {
  it('converte apontamentos — editar sem liberar requisições', () => {
    const permissoes = expandirPermissoesAlmoxKits([PERMISSOES.ALMOX_KITS_APONTAMENTOS_EDITAR]);
    expect(permissoes).toContain(PERMISSOES.ALMOX_KITS_APONTAMENTOS_VER);
    expect(permissoes).toContain(PERMISSOES.ALMOX_KITS_APONTAMENTOS_REALIZAR);
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_EDITAR);
  });

  it('realizar requisição libera apenas a leitura da própria guia', () => {
    const permissoes = expandirPermissoesAlmoxKits([PERMISSOES.ALMOX_KITS_REQUISICOES_EDITAR]);
    expect(permissoes).toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_APONTAMENTOS_VER);
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_ATENDER);
  });

  it('histórico próprio não libera o histórico de todos', () => {
    const permissoes = expandirPermissoesAlmoxKits([PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO]);
    expect(permissoes).toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS);
    expect(escopoHistoricoRequisicoes(permissoes)).toBe('proprio');
  });

  it('ver requisições de todos marca também o histórico', () => {
    const permissoes = normalizarPermissoesAlmoxKits([PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS]);
    expect(permissoes).toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO);
    expect(permissoes).toContain(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS);
    expect(escopoHistoricoRequisicoes(permissoes)).toBe('todos');
  });

  it('atender não libera a guia de requisições', () => {
    const permissoes = expandirPermissoesAlmoxKits([PERMISSOES.ALMOX_KITS_REQUISICOES_ATENDER]);
    expect(permissoes).toEqual([PERMISSOES.ALMOX_KITS_REQUISICOES_ATENDER]);
  });

  it('remove permissões duplicadas mantendo seus equivalentes atuais', () => {
    const permissoes = normalizarPermissoesAlmoxKits([
      PERMISSOES.ALMOX_KITS_PAINEL_EDITAR,
      PERMISSOES.ALMOX_KITS_ESTOQUE_EDITAR,
      PERMISSOES.ALMOX_KITS_APONTAMENTOS_EDITAR,
      PERMISSOES.ALMOX_KITS_VER,
    ]);
    expect(permissoes).toEqual(
      expect.arrayContaining([
        PERMISSOES.ALMOX_KITS_PAINEL_VER,
        PERMISSOES.ALMOX_KITS_ESTOQUE_VER,
        PERMISSOES.ALMOX_KITS_APONTAMENTOS_VER,
        PERMISSOES.ALMOX_KITS_APONTAMENTOS_REALIZAR,
        PERMISSOES.ALMOX_KITS_REQUISICOES_VER,
      ]),
    );
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_APONTAMENTOS_EDITAR);
    expect(permissoes).not.toContain(PERMISSOES.ALMOX_KITS_VER);
  });
});
