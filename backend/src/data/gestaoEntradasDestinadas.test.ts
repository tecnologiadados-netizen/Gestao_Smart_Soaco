import { describe, expect, it } from 'vitest';
import {
  avisoConsultaOtimizaDestinadas,
  AVISO_OTIMIZA_INDISPONIVEL,
  AVISO_OTIMIZA_LIMITADO,
  chamadosPorPalavra,
  documentoExibidoDestinada,
  erroPeriodoDestinadas,
  fundirChamadosDestinada,
  etapaNotaDestinada,
  montarLinhaDestinada,
  palavrasDaNota,
  situacaoNotaDestinada,
  type ChamadoDestinada,
  type DocDestinadaOrigem,
} from './gestaoEntradasDestinadas.js';

function chamado(parcial: Partial<ChamadoDestinada> & Pick<ChamadoDestinada, 'numero'>): ChamadoDestinada {
  return {
    status: 'in_progress',
    responsavel: null,
    processo: null,
    etapa: null,
    atrasoDias: null,
    ...parcial,
  };
}

const origemVazia: DocDestinadaOrigem = {
  idDocumento: null,
  numeroDocumentoFiscal: null,
  idTipoMovimentacao: null,
  nomeTipo: null,
  dataEntrada: null,
  idParceiro: null,
};

describe('aviso quando o Otimiza não entrega o chamado', () => {
  it('distingue limite de consultas de falha genérica', () => {
    expect(
      avisoConsultaOtimizaDestinadas(
        new Error('O Otimiza limitou as consultas. Aguarde 60 segundos e tente de novo.')
      )
    ).toBe(AVISO_OTIMIZA_LIMITADO);
    expect(avisoConsultaOtimizaDestinadas(new Error('Não foi possível consultar os chamados no Otimiza.'))).toBe(
      AVISO_OTIMIZA_INDISPONIVEL
    );
  });
});

describe('situação da nota destinada', () => {
  it('recusa período maior que 62 dias', () => {
    expect(erroPeriodoDestinadas('2026-11-01', '2026-11-27')).toBeNull();
    expect(erroPeriodoDestinadas('2026-09-01', '2026-11-27')).toMatch(/62/);
  });

  it('consulta NF de 3 dígitos e ignora código curto demais para o Otimiza', () => {
    expect(palavrasDaNota('448', ['DE1', 'DE40522'])).toEqual(['448', 'DE40522']);
    expect(palavrasDaNota('348', [null])).toEqual(['348']);
    expect(palavrasDaNota('9', ['DE1'])).toEqual([]);
    expect(palavrasDaNota('12', [])).toEqual([]);
  });

  it('mantém o chamado em cada nota que ele menciona, mesmo sem documento', () => {
    const mapa = chamadosPorPalavra(
      new Map([
        ['85745', [chamado({ numero: 8728 }), chamado({ numero: 8728, status: 'completed' })]],
        ['38905', [chamado({ numero: 8728 })]],
        ['359305', [chamado({ numero: 9001, status: 'completed' })]],
      ])
    );
    expect(mapa.get('85745')?.map((item) => item.numero)).toEqual([8728]);
    expect(mapa.get('38905')?.map((item) => item.numero)).toEqual([8728]);
    expect(mapa.get('359305')?.map((item) => item.numero)).toEqual([9001]);
  });

  it('mantém o número gravado no Double Check junto do chamado encontrado pelo nome', () => {
    const fundidos = fundirChamadosDestinada(
      [chamado({ numero: 10, status: 'completed', responsavel: 'Compras' })],
      [chamado({ numero: 10, status: 'in_progress' }), chamado({ numero: 11, status: 'in_progress', responsavel: 'Fiscal' })]
    );
    expect(fundidos.map((item) => item.numero)).toEqual([11, 10]);
    expect(fundidos[1]).toMatchObject({ status: 'completed', responsavel: 'Compras' });
    const comEtapa = fundirChamadosDestinada(
      [chamado({ numero: 12 })],
      [chamado({ numero: 12, etapa: 'Análise de resolução' })]
    );
    expect(comEtapa[0]?.etapa).toBe('Análise de resolução');
  });

  it('mostra a entrada efetivada quando a pré-entrada ganhou outro documento', () => {
    const exibido = documentoExibidoDestinada(
      {
        idDocumento: 10,
        numeroDocumentoFiscal: 'DE10',
        idTipoMovimentacao: 46,
        nomeTipo: 'PRÉ ENTRADA',
        dataEntrada: '2026-11-02',
        idParceiro: 3,
      },
      {
        idDocumento: 20,
        numeroDocumentoFiscal: 'DE20',
        idTipoMovimentacao: 111,
        nomeTipo: 'Compra',
        dataEntrada: '2026-11-10',
        idParceiro: 3,
      }
    );
    expect(exibido).toMatchObject({ idDocumento: 20, efetivado: true, nomeTipo: 'Compra' });
    const materialNaEmpresa = documentoExibidoDestinada(
      {
        idDocumento: 30,
        numeroDocumentoFiscal: 'DE30',
        idTipoMovimentacao: 189,
        nomeTipo: 'IMPORTAÇÃO DE XML - PRÉ ENTRADA (MT.D)',
        dataEntrada: '2026-11-26',
        idParceiro: 3,
      },
      null
    );
    expect(materialNaEmpresa.efetivado).toBe(false);
  });

  it('classifica a nota sem documento pelo chamado e pela manifestação', () => {
    expect(
      situacaoNotaDestinada({
        idDocumento: null,
        efetivado: false,
        conferencia: 'sem_documento',
        fisica: 'sem_registro',
        manifestacao: null,
        chamados: [],
      })
    ).toBe('aguardando_confirmacao');
    expect(
      situacaoNotaDestinada({
        idDocumento: null,
        efetivado: false,
        conferencia: 'sem_documento',
        fisica: 'sem_registro',
        manifestacao: null,
        chamados: [chamado({ numero: 1 })],
      })
    ).toBe('em_confirmacao');
    expect(
      situacaoNotaDestinada({
        idDocumento: null,
        efetivado: false,
        conferencia: 'sem_documento',
        fisica: 'sem_registro',
        manifestacao: null,
        chamados: [chamado({ numero: 1, status: 'completed' })],
      })
    ).toBe('confirmada_sem_documento');
    expect(
      situacaoNotaDestinada({
        idDocumento: null,
        efetivado: false,
        conferencia: 'sem_documento',
        fisica: 'sem_registro',
        manifestacao: 3,
        chamados: [chamado({ numero: 1 })],
      })
    ).toBe('nao_e_compra');
  });

  it('segue a pré-entrada até a Mesa e a entrada lançada', () => {
    const base = {
      idDestinada: 1,
      numero: '359336',
      serie: '1',
      nomeFornecedor: 'Fornecedor',
      dataEmissao: '2026-11-26',
      valor: 10,
      statusNomus: 2,
      manifestacao: 1,
      finalidade: 1,
      idEmpresa: 1,
      nomeEmpresa: 'SÓ AÇO INDUSTRIAL',
      pedidosOrigem: [{ idPedido: 7, nome: 'PC 7' }],
      pedidosAtual: [],
      conferidoPor: 'Ana',
      irmao: null,
    };
    const pendente = montarLinhaDestinada({
      ...base,
      origem: {
        idDocumento: 10,
        numeroDocumentoFiscal: 'DE10',
        idTipoMovimentacao: 46,
        nomeTipo: 'PRÉ ENTRADA',
        dataEntrada: '2026-11-26',
        idParceiro: 3,
      },
      conferido: false,
      fisica: 'sem_registro',
      chamados: [],
    });
    expect(pendente.situacao).toBe('pre_entrada_pendente');
    expect(pendente.etapa).toBe('verificar_double_check');
    expect(pendente.preEntradaCriada).toBe(true);
    expect(pendente.materialPreEntrada).toBe('indisponivel');
    expect(pendente.conferencia).toBe('pendente');
    expect(pendente.pedidos).toEqual([{ idPedido: 7, nome: 'PC 7' }]);

    const divergencia = montarLinhaDestinada({
      ...base,
      origem: pendente.idDocumento
        ? {
            idDocumento: 10,
            numeroDocumentoFiscal: 'DE10',
            idTipoMovimentacao: 46,
            nomeTipo: 'PRÉ ENTRADA',
            dataEntrada: '2026-11-26',
            idParceiro: 3,
          }
        : origemVazia,
      conferido: false,
      fisica: 'sem_registro',
      chamados: [chamado({ numero: 80, responsavel: 'Compras' })],
    });
    expect(divergencia.situacao).toBe('divergencia_responsavel');
    expect(divergencia.etapa).toBe('double_check_otimiza');

    const material = montarLinhaDestinada({
      ...base,
      origem: {
        idDocumento: 10,
        numeroDocumentoFiscal: 'DE10',
        idTipoMovimentacao: 46,
        nomeTipo: 'PRÉ ENTRADA',
        dataEntrada: '2026-11-26',
        idParceiro: 3,
      },
      conferido: true,
      fisica: 'sem_registro',
      chamados: [chamado({ numero: 81, responsavel: 'Compras' })],
    });
    expect(material.etapa).toBe('double_check_otimiza');
    expect(
      etapaNotaDestinada({
        idDocumento: 10,
        efetivado: false,
        conferencia: 'conferida',
        fisica: 'sem_registro',
        manifestacao: null,
        chamados: [],
      })
    ).toBe('aguardando_material');
    expect(
      etapaNotaDestinada({
        idDocumento: 10,
        efetivado: false,
        conferencia: 'conferida',
        fisica: 'sem_registro',
        manifestacao: null,
        temPedido: true,
        chamados: [chamado({ numero: 8877, etapa: 'Reconhecimento de PC', responsavel: 'Compras' })],
      })
    ).toBe('aguardando_material');
    expect(
      etapaNotaDestinada({
        idDocumento: 10,
        efetivado: false,
        conferencia: 'conferida',
        fisica: 'sem_registro',
        manifestacao: null,
        temPedido: true,
        chamados: [
          chamado({ numero: 8877, etapa: 'Reconhecimento de PC' }),
          chamado({ numero: 9000, etapa: 'Análise de divergência' }),
        ],
      })
    ).toBe('double_check_otimiza');
    expect(
      etapaNotaDestinada({
        idDocumento: 10,
        efetivado: false,
        conferencia: 'pendente',
        fisica: 'aguardando_movimentacao',
        manifestacao: null,
        chamados: [],
      })
    ).toBe('aguardando_mesa');

    const mesa = montarLinhaDestinada({
      ...base,
      origem: {
        idDocumento: 10,
        numeroDocumentoFiscal: 'DE10',
        idTipoMovimentacao: 46,
        nomeTipo: 'PRÉ ENTRADA',
        dataEntrada: '2026-11-26',
        idParceiro: 3,
      },
      conferido: true,
      fisica: 'em_conferencia',
      chamados: [],
    });
    expect(mesa.situacao).toBe('em_conferencia_fisica');
    expect(mesa.etapa).toBe('conferencia_fisica');
    expect(mesa.conferidoPor).toBe('Ana');

    const lancada = montarLinhaDestinada({
      ...base,
      origem: {
        idDocumento: 10,
        numeroDocumentoFiscal: 'DE10',
        idTipoMovimentacao: 46,
        nomeTipo: 'PRÉ ENTRADA',
        dataEntrada: '2026-11-26',
        idParceiro: 3,
      },
      irmao: {
        idDocumento: 20,
        numeroDocumentoFiscal: 'DE20',
        idTipoMovimentacao: 111,
        nomeTipo: 'Compra',
        dataEntrada: '2026-11-27',
        idParceiro: 3,
      },
      conferido: true,
      fisica: 'finalizada',
      chamados: [],
      pedidosAtual: [{ idPedido: 8, nome: 'PC 8' }],
    });
    expect(lancada.situacao).toBe('documento_lancado');
    expect(lancada.etapa).toBe('efetivado');
    expect(lancada.preEntradaCriada).toBe(true);
    expect(lancada.numeroDocumento).toBe('DE20');
    expect(lancada.nomeTipo).toBe('Compra');
    expect(lancada.pedidos).toEqual([{ idPedido: 8, nome: 'PC 8' }]);
  });

  it('classifica nota sem documento pela manifestação e pelo chamado', () => {
    const base = {
      idDocumento: null,
      efetivado: false,
      conferencia: 'sem_documento' as const,
      fisica: 'sem_registro' as const,
    };
    expect(etapaNotaDestinada({ ...base, manifestacao: null, chamados: [] })).toBe('sem_documento');
    expect(
      etapaNotaDestinada({ ...base, manifestacao: 3, chamados: [chamado({ numero: 1 })] }),
    ).toBe('nao_e_compra');
    expect(
      etapaNotaDestinada({
        ...base,
        manifestacao: null,
        chamados: [chamado({ numero: 2, status: 'cancelled' })],
      }),
    ).toBe('nao_e_compra');
    expect(
      etapaNotaDestinada({
        ...base,
        manifestacao: null,
        chamados: [chamado({ numero: 3, status: 'completed' })],
      }),
    ).toBe('sem_documento');
  });
});
