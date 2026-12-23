import { describe, expect, it } from 'vitest';
import {
  escolhaAutomaticaProdutoConsulta,
  produtoFiltroEscolhasCompletas,
  tiposMaterialDoMultiSelect,
  valorMultiSelectTiposMaterial,
} from './ModalFiltrosConsultaEstoque';

describe('escolhaAutomaticaProdutoConsulta', () => {
  it('abre direto o item quando o ressuprimento é comprado, mesmo com BOM', () => {
    expect(
      escolhaAutomaticaProdutoConsulta({ temBom: true, todosComprados: true })
    ).toEqual({ modoProduto: 'diretos', empenhoEscopo: 'todos', tiposMaterial: null });
  });

  it('abre direto o item quando ninguém tem BOM', () => {
    expect(
      escolhaAutomaticaProdutoConsulta({ temBom: false, todosComprados: false })
    ).toEqual({ modoProduto: 'diretos', empenhoEscopo: 'todos', tiposMaterial: null });
  });

  it('pergunta a visualização quando há BOM e o item não é comprado', () => {
    expect(
      escolhaAutomaticaProdutoConsulta({ temBom: true, todosComprados: false })
    ).toBeNull();
  });
});

describe('tipos de material no modal de componentes', () => {
  const opcoes = ['Embalagem', 'Matéria Prima', 'Material Secundário'];

  it('exige seleção antes de confirmar componentes', () => {
    expect(
      produtoFiltroEscolhasCompletas({
        modoProduto: 'componentes',
        empenhoEscopo: 'todos',
        tiposMaterial: null,
      })
    ).toBe(false);
    expect(tiposMaterialDoMultiSelect('', opcoes)).toBeNull();
  });

  it('trata selecionar todos como Todos', () => {
    expect(tiposMaterialDoMultiSelect(opcoes.join('|'), opcoes)).toEqual([]);
    expect(valorMultiSelectTiposMaterial([], opcoes)).toBe(opcoes.join('|'));
  });

  it('mantém tipos específicos', () => {
    expect(tiposMaterialDoMultiSelect('Matéria Prima|Embalagem', opcoes)).toEqual([
      'Matéria Prima',
      'Embalagem',
    ]);
  });
});
