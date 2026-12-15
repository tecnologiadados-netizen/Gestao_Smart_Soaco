import { describe, expect, it } from 'vitest';
import {
  avaliarPrazoEntrega,
  avaliarResposta,
  ehPrazoDeEntrega,
  escolherLinhasDoRoteiro,
  montarCriterio,
  sugerirAvaliacaoFinal,
  type LinhaPlanoInspecao,
} from './recebimentoInspecaoPlano.js';

function linha(parcial: Partial<LinhaPlanoInspecao> & Pick<LinhaPlanoInspecao, 'tipoEspecificacao'>): LinhaPlanoInspecao {
  return {
    idProduto: 1,
    idRoteiro: 10,
    idRoteiroPadrao: null,
    idCaracteristica: 1,
    nome: 'Prazo de entrega',
    valorDesejado: null,
    tolerancia: null,
    toleranciaInferior: null,
    toleranciaSuperior: null,
    faixaPropria: false,
    valorMinimo: null,
    valorMaximo: null,
    unidade: null,
    obrigatoria: true,
    qtdeAmostras: 1,
    ...parcial,
  };
}

describe('inspeção do produto', () => {
  it('usa o roteiro padrão do produto quando ele tem características', () => {
    const linhas = [
      linha({ idRoteiro: 2, idRoteiroPadrao: 9, idCaracteristica: 1, nome: 'Outra' }),
      linha({ idRoteiro: 9, idRoteiroPadrao: 9, idCaracteristica: 2, nome: 'Prazo de entrega' }),
    ];
    expect(escolherLinhasDoRoteiro(linhas).map((l) => l.idCaracteristica)).toEqual([2]);
  });

  it('sugere a avaliação final pela fatia de não conformes', () => {
    expect(sugerirAvaliacaoFinal(6, 0)).toBe('aprovado');
    expect(sugerirAvaliacaoFinal(6, 1)).toBe('ressalva');
    expect(sugerirAvaliacaoFinal(6, 3)).toBe('ressalva');
    expect(sugerirAvaliacaoFinal(6, 4)).toBe('reprovado');
    expect(sugerirAvaliacaoFinal(6, 6)).toBe('reprovado');
    expect(sugerirAvaliacaoFinal(0, 0)).toBeNull();
  });

  it('compara a previsão do pedido com o envio ao conferente', () => {
    expect(ehPrazoDeEntrega('Prazo de entrega')).toBe(true);
    expect(ehPrazoDeEntrega('Qualidade do produto')).toBe(false);
    expect(
      avaliarPrazoEntrega({ dataPrevisao: '2026-12-10', dataEnvio: '2026-12-14', toleranciaDias: 5 })
    ).toMatchObject({ dias: 4, conforme: true });
    expect(
      avaliarPrazoEntrega({ dataPrevisao: '2026-12-10', dataEnvio: '2026-12-05', toleranciaDias: 5 })
    ).toMatchObject({ dias: -5, conforme: true });
    expect(
      avaliarPrazoEntrega({ dataPrevisao: '2026-12-29', dataEnvio: '2026-12-15', toleranciaDias: 5 })
    ).toMatchObject({ dias: -14, conforme: true });
    expect(
      avaliarPrazoEntrega({ dataPrevisao: '2026-12-10', dataEnvio: '2026-12-16', toleranciaDias: 5 })
    ).toMatchObject({ dias: 6, conforme: false });
    expect(
      avaliarPrazoEntrega({ dataPrevisao: '2026-12-10', dataEnvio: '2026-12-10', toleranciaDias: 5 })
    ).toMatchObject({ dias: 0, conforme: true, valorEncontrado: expect.stringContaining('No dia da previsão') });
  });

  it('explica o máximo e aceita o valor no limite', () => {
    const criterio = montarCriterio(linha({ tipoEspecificacao: 2, valorMaximo: '5' }), []);
    expect(criterio.modo).toBe('numero');
    expect(criterio.ajuda).toContain('no máximo 5');
    expect(avaliarResposta(criterio, { valor: '5', conforme: null })).toEqual({
      valorEncontrado: '5',
      conforme: true,
    });
    expect(avaliarResposta(criterio, { valor: '6', conforme: null })).toMatchObject({ conforme: false });
  });

  it('aplica a tolerância em torno do valor esperado', () => {
    const criterio = montarCriterio(
      linha({
        tipoEspecificacao: 4,
        nome: 'Comprimento',
        valorDesejado: '10',
        tolerancia: '0.5',
      }),
      []
    );
    expect(criterio.ajuda).toContain('tolerância de 0,5');
    expect(avaliarResposta(criterio, { valor: '10,5', conforme: null })).toMatchObject({ conforme: true });
    expect(avaliarResposta(criterio, { valor: '10,6', conforme: null })).toMatchObject({ conforme: false });
  });

  it('pede uma escolha quando a característica tem opções', () => {
    const criterio = montarCriterio(linha({ tipoEspecificacao: 6, nome: 'Aspecto físico' }), ['Regular']);
    expect(criterio.modo).toBe('escolha');
    expect(avaliarResposta(criterio, { valor: 'Regular', conforme: false })).toEqual({
      valorEncontrado: 'Regular',
      conforme: false,
    });
  });

  it('usa as opções quando o valor cadastrado é só uma referência numérica', () => {
    const criterio = montarCriterio(
      linha({ tipoEspecificacao: 5, nome: 'Aspecto físico', valorDesejado: '10' }),
      ['Excelente e componentes intactos', 'Regular']
    );
    expect(criterio.modo).toBe('escolha');
  });

  it('pede só conforme ou não conforme quando não há número nem opção', () => {
    const criterio = montarCriterio(linha({ tipoEspecificacao: 6, nome: 'Qualidade do produto' }), []);
    expect(criterio.modo).toBe('sim_nao');
    expect(avaliarResposta(criterio, { valor: null, conforme: true })).toEqual({
      valorEncontrado: 'Conforme',
      conforme: true,
    });
  });
});
