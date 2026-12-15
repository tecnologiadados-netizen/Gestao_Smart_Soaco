import { describe, expect, it } from 'vitest';
import {
  chamadoEhDivergencia,
  camposDaObservacao,
  completarCamposDivergencia,
  enriquecerCamposDaObservacao,
  etapaIndicaDivergencia,
  trilhaFallbackDaEtapa,
  trilhaFallbackDoTipo,
} from './otimizaCamposDivergencia.js';

describe('campos apontados no chamado de divergência', () => {
  it('lê os campos nomeados na observação de abertura', () => {
    expect(camposDaObservacao('cnpj divergente e valor uni')).toEqual(['valor_unitario', 'cnpj']);
    expect(camposDaObservacao('ajustar valor uni e ipi')).toEqual(['valor_unitario', 'ipi']);
    expect(camposDaObservacao('ajustar valor e justificar a quantidade')).toEqual(['valor_unitario', 'qtde']);
    expect(camposDaObservacao('ajustar valor ipi')).toEqual(['ipi']);
    expect(camposDaObservacao('Na NF consta 3,25% de IPI e no PC tem 0%.')).toEqual(['ipi']);
    expect(
      camposDaObservacao(
        'DIVERGÊNCIAS EVIDENTES NO MOMENTO: Quantidade do item MP 7017: 2.149,3 QUILOGRAMA'
      )
    ).toEqual(['qtde']);
    expect(camposDaObservacao('falta criar o pedido do ultimo item - sucata')).toEqual(['sem_vinculo_pedido']);
    expect(camposDaObservacao('pedido aguardando liberação favor verificar')).toEqual([
      'pedido_nao_liberado',
    ]);
    expect(camposDaObservacao('o pedido não foi liberado')).toEqual(['pedido_nao_liberado']);
    expect(camposDaObservacao('PC 28437 aguardando liberação')).toEqual(['pedido_nao_liberado']);
    expect(camposDaObservacao('Solicitar liberação do PC 28408')).toEqual(['pedido_nao_liberado']);
    expect(camposDaObservacao('verificar status aguardando liberação')).toEqual([
      'pedido_nao_liberado',
    ]);
    expect(camposDaObservacao('pedido bloqueado para aprovação')).toEqual([
      'pedido_nao_liberado',
    ]);
    expect(camposDaObservacao('verificar status do pedido')).toEqual([]);
    expect(camposDaObservacao('a divergencia de condição de pagamento não se aplica')).toEqual([
      'condicao_pagamento',
    ]);
  });

  it('não inventa campo a partir da tratativa vaga', () => {
    expect(camposDaObservacao('pedido ja foi ajustado')).toEqual([]);
    expect(camposDaObservacao(null)).toEqual([]);
  });

  it('reconhece divergência pelo tipo ou pela etapa, e deixa o reconhecimento de fora', () => {
    expect(chamadoEhDivergencia({ tipo: 'Divergência de PC x NF', caminho: ['Início'] })).toBe(true);
    expect(
      chamadoEhDivergencia({ tipo: null, caminho: ['Início', 'Análise de divergência'] })
    ).toBe(true);
    expect(
      chamadoEhDivergencia({ tipo: 'Reconhecimento de NF destinada', caminho: ['Início', 'Reconhecimento de PC'] })
    ).toBe(false);
  });

  it('mostra somente campo real comprovado, além de CNPJ e item sem vínculo', () => {
    const divergencia = {
      tipo: 'Divergência de PC x NF',
      caminho: ['Início', 'Análise de divergência'],
      observacao: 'cnpj divergente, valor unitário, falta criar o pedido e pedido aguardando liberação',
      tratativa: null,
      resolvida: null,
      campos: ['valor_unitario', 'cnpj', 'sem_vinculo_pedido', 'pedido_nao_liberado'],
      divergencia: true,
    };
    expect(completarCamposDivergencia(divergencia, ['ipi', 'ipi'])?.campos).toEqual([
      'ipi',
      'cnpj',
      'pedido_nao_liberado',
    ]);
    expect(completarCamposDivergencia(divergencia, ['valor_unitario'])?.campos).toEqual([
      'valor_unitario',
      'cnpj',
      'pedido_nao_liberado',
    ]);
    expect(
      completarCamposDivergencia({ ...divergencia, observacao: null, campos: [] }, [])?.campos
    ).toEqual([]);
    expect(
      completarCamposDivergencia(
        {
          tipo: 'Reconhecimento de NF destinada',
          caminho: ['Início'],
          observacao: null,
          tratativa: null,
          resolvida: null,
          campos: [],
          divergencia: false,
        },
        []
      )?.campos
    ).toEqual([]);
    expect(
      completarCamposDivergencia(
        { ...divergencia, observacao: null, campos: [], divergencia: false },
        ['valor_unitario']
      )?.divergencia
    ).toBe(true);
  });

  it('usa a etapa do lookup quando o contexto completo não veio', () => {
    expect(etapaIndicaDivergencia('Análise de divergência')).toBe(true);
    expect(etapaIndicaDivergencia('Análise de resolução')).toBe(true);
    expect(etapaIndicaDivergencia('Reconhecimento de PC')).toBe(false);
    expect(trilhaFallbackDaEtapa('Análise de divergência')?.divergencia).toBe(true);
    expect(trilhaFallbackDaEtapa('Reconhecimento de PC')).toBeNull();
    expect(
      completarCamposDivergencia(trilhaFallbackDaEtapa('Análise de divergência'), [])?.divergencia
    ).toBe(true);
  });

  it('marca divergência pelo requestType mesmo com etapa finalizada', () => {
    expect(
      trilhaFallbackDoTipo('Divergência de PC x NF', 'Solicitação finalizada')?.divergencia
    ).toBe(true);
    expect(trilhaFallbackDoTipo('Reconhecimento de NF destinada', 'Reconhecimento de PC')).toBeNull();
  });

  it('recupera o campo pela observação quando a trilha veio sem parse', () => {
    expect(
      enriquecerCamposDaObservacao({
        tipo: 'Divergência de PC x NF',
        caminho: ['Início', 'Análise de divergência'],
        observacao: 'falta criar o pedido do ultimo item - sucata',
        tratativa: null,
        resolvida: null,
        campos: [],
        divergencia: true,
      })?.campos
    ).toEqual(['sem_vinculo_pedido']);
    expect(
      enriquecerCamposDaObservacao({
        tipo: 'Divergência de PC x NF',
        caminho: ['Início', 'Análise de divergência'],
        observacao: 'solicitar liberação do PC 28411',
        tratativa: null,
        resolvida: null,
        campos: [],
        divergencia: true,
      })?.campos
    ).toEqual(['pedido_nao_liberado']);
  });
});
