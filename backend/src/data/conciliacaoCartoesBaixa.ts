/**
 * Baixa de títulos de cartão no Shop9, no mesmo rastro da quitação do ERP:
 * o título passa a Situacao Q com o líquido, a conta pai acompanha as parcelas,
 * o crédito entra pela procedure INSERT_Financeiro_Contas_Bancarias_Lancamentos
 * e o lote de recebimento registra o líquido e a taxa administrativa.
 * Valor_Total, Valor_Total_Calculado e Valor_Final_Calculado são colunas calculadas.
 */

import sql from 'mssql';
import { getShop9Pool, isShop9Enabled } from '../config/shop9Db.js';

export type ContaBaixaCartao = {
  ordem: number;
  nome: string;
};

export type TituloParaBaixa = {
  ordemFinanceira: number;
  cieloValorLiquido?: number | null;
  cieloValorTaxa?: number | null;
};

export type ResultadoBaixaCartao = {
  baixados: number;
  valorLiquido: number;
  dataQuitacao: string;
  contas: { ordem: number; nome: string; valor: number }[];
  ignorados: { ordemFinanceira: number; motivo: string }[];
};

type TituloAberto = {
  ordemFinanceira: number;
  ordemFilial: number;
  ordemCaixa: number;
  ordemPai: number | null;
  ordemContaBancaria: number | null;
  ordemCliFor: number;
  ordemAdministradora: number;
  administradora: string;
  cartaoNumero: string;
  nota: string;
  codigoSequencia: string;
  descricao: string;
  valor: number;
  valorTaxa: number;
  cieloValorLiquido: number | null;
  cieloValorTaxa: number | null;
};

const PLANO_CARTAO = 10003;
const PLANO_TAXA_CARTAO = 10008;
const VERSAO = '9.10.1.0';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function absN(v: number | null | undefined): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  return Math.abs(v);
}

function valoresDaBaixa(t: TituloAberto): { liquido: number; taxa: number } {
  const bruto = round2(t.valor);
  const liquidoCielo = absN(t.cieloValorLiquido);
  const taxaCielo = absN(t.cieloValorTaxa);
  if (liquidoCielo != null && liquidoCielo > 0 && liquidoCielo <= bruto + 0.05) {
    const liquido = round2(Math.min(liquidoCielo, bruto));
    return { liquido, taxa: round2(Math.max(0, bruto - liquido)) };
  }
  const taxa = round2(taxaCielo != null ? taxaCielo : Math.abs(t.valorTaxa));
  return { liquido: round2(Math.max(0, bruto - taxa)), taxa };
}

export async function listarContasBaixaCartao(): Promise<ContaBaixaCartao[]> {
  if (!isShop9Enabled()) return [];
  const pool = await getShop9Pool();
  if (!pool) return [];
  const r = await pool.request().query(`
    SELECT Ordem AS ordem, Nome AS nome
    FROM Contas_Bancarias
    WHERE Nome IS NOT NULL AND LTRIM(RTRIM(Nome)) <> ''
    ORDER BY CASE WHEN Nome LIKE '%CIELO%' THEN 0 ELSE 1 END, Nome
  `);
  return (r.recordset ?? []).map((row: { ordem: number; nome: string }) => ({
    ordem: Number(row.ordem),
    nome: String(row.nome ?? '').trim(),
  }));
}

async function resolverConta(
  tx: sql.Transaction,
  titulo: TituloAberto,
  contaInformada: number | null,
): Promise<ContaBaixaCartao | null> {
  const ordemPreferida =
    contaInformada && contaInformada > 0
      ? contaInformada
      : titulo.ordemContaBancaria && titulo.ordemContaBancaria > 0
        ? titulo.ordemContaBancaria
        : null;
  if (ordemPreferida) {
    const req = new sql.Request(tx);
    req.input('ordem', sql.Int, ordemPreferida);
    const r = await req.query(`SELECT TOP 1 Ordem AS ordem, Nome AS nome FROM Contas_Bancarias WHERE Ordem = @ordem`);
    const row = r.recordset?.[0] as { ordem: number; nome: string } | undefined;
    if (row) return { ordem: Number(row.ordem), nome: String(row.nome ?? '') };
  }
  const req = new sql.Request(tx);
  const r = await req.query(`
    SELECT TOP 1 Ordem AS ordem, Nome AS nome
    FROM Contas_Bancarias
    WHERE Nome LIKE '%CIELO%'
    ORDER BY Ordem
  `);
  const row = r.recordset?.[0] as { ordem: number; nome: string } | undefined;
  return row ? { ordem: Number(row.ordem), nome: String(row.nome ?? '') } : null;
}

async function ordemCliForCielo(tx: sql.Transaction): Promise<number> {
  const req = new sql.Request(tx);
  const r = await req.query(`SELECT TOP 1 Ordem FROM Cli_For WHERE Nome LIKE '%CIELO%' ORDER BY Ordem`);
  return Number(r.recordset?.[0]?.Ordem ?? 0);
}

async function inserirLancamento(
  tx: sql.Transaction,
  opts: { conta: number; data: string; valor: number },
): Promise<number> {
  const agora = new Date();
  const req = new sql.Request(tx);
  req.input('Tela_Origem', sql.Int, 12);
  req.input('Ordem_Conta_Bancaria', sql.Int, opts.conta);
  req.input('Ordem_Financeiro_Contas', sql.Int, 0);
  req.input('Data_Emissao', sql.Date, opts.data);
  req.input('Data_Gravacao', sql.DateTime, agora);
  req.input('Data_Alteracao', sql.DateTime, agora);
  req.input('Ordem_Usuario_Gravacao', sql.Int, 0);
  req.input('Ordem_Funcionario_Alteracao', sql.Int, 0);
  req.input('Descricao', sql.VarChar(150), 'Recebimento de várias contas');
  req.input('Tipo_Documento', sql.VarChar(1), 'C');
  req.input('Tipo_Documento_Descricao_Outros', sql.VarChar(15), '');
  req.input('Numero_Documento', sql.VarChar(20), '');
  req.input('Saldo_Anterior_C', sql.Money, 0);
  req.input('Saldo_Anterior_NC', sql.Money, 0);
  req.input('Consolidado', sql.Bit, true);
  req.input('Valor_Lancamento', sql.Money, opts.valor);
  req.input('Ordem_Filial_Fluxo', sql.Int, 0);
  req.input('Gera_Conta_Nao_Identificada', sql.Bit, false);
  req.input('Validacao', sql.VarChar(32), '');
  const r = await req.execute('INSERT_Financeiro_Contas_Bancarias_Lancamentos');
  const id = Number(r.recordset?.[0]?.ID ?? r.recordset?.[0]?.Ordem ?? 0);
  if (!id) throw new Error('O Shop9 não devolveu o lançamento bancário da baixa.');
  return id;
}

async function inserirContaPaiRecebimento(
  tx: sql.Transaction,
  opts: { filial: number; caixa: number; cliFor: number; data: string; valor: number },
): Promise<number> {
  const req = new sql.Request(tx);
  req.input('filial', sql.Int, opts.filial);
  req.input('caixa', sql.Int, opts.caixa);
  req.input('cli', sql.Int, opts.cliFor);
  req.input('data', sql.Date, opts.data);
  req.input('valor', sql.Money, opts.valor);
  req.input('plano', sql.Int, PLANO_CARTAO);
  req.input('versao', sql.VarChar(16), VERSAO);
  const r = await req.query(`
    INSERT INTO Financeiro_Contas (
      Pagar_Receber, Tela_Origem, Tipo_Conta, Tipo_Recebido_Pago, Situacao,
      Ordem_Filial, Ordem_Caixa, Ordem_Filial_Quitacao, Ordem_Caixa_Quitacao,
      Ordem_Cli_For, Ordem_Plano_Contas3, Descricao,
      Data_Emissao, Data_Vencimento, Data_Vencimento_Original,
      Data_Quitacao, Data_Quitacao_Original,
      Valor_Base, Valor_Quitado, Porcentagem_Gerada, Porcentagem_Quitada,
      Parcela_Numero, Versao_Sistema
    )
    OUTPUT INSERTED.Ordem AS ordem
    VALUES (
      'R', 12, 'A', 'B', 'Q',
      @filial, @caixa, @filial, @caixa,
      @cli, @plano, 'Conta Pai',
      GETDATE(), GETDATE(), GETDATE(),
      @data, @data,
      @valor, @valor, 100, 100,
      1, @versao
    )
  `);
  const ordem = Number(r.recordset?.[0]?.ordem ?? 0);
  if (!ordem) throw new Error('Não foi possível gravar a conta pai do recebimento.');
  return ordem;
}

async function inserirRecebimento(
  tx: sql.Transaction,
  opts: {
    filial: number;
    caixa: number;
    cliFor: number;
    pai: number;
    data: string;
    valor: number;
    lancamento: number;
    descricaoTitulo: string;
  },
): Promise<number> {
  const descricao = `Recebimento da conta ${opts.descricaoTitulo} em Lançamento Bancário`.slice(0, 200);
  const req = new sql.Request(tx);
  req.input('filial', sql.Int, opts.filial);
  req.input('caixa', sql.Int, opts.caixa);
  req.input('cli', sql.Int, opts.cliFor);
  req.input('pai', sql.Int, opts.pai);
  req.input('data', sql.Date, opts.data);
  req.input('valor', sql.Money, opts.valor);
  req.input('lanc', sql.Int, opts.lancamento);
  req.input('plano', sql.Int, PLANO_CARTAO);
  req.input('descricao', sql.VarChar(200), descricao);
  req.input('versao', sql.VarChar(16), VERSAO);
  const r = await req.query(`
    INSERT INTO Financeiro_Contas (
      Pagar_Receber, Tela_Origem, Tela_Quitacao, Ordem_Pai, Tipo_Conta, Tipo_Recebido_Pago, Situacao,
      Ordem_Filial, Ordem_Caixa, Ordem_Filial_Quitacao, Ordem_Caixa_Quitacao,
      Ordem_Cli_For, Ordem_Lancamento_Bancario, Ordem_Plano_Contas3, Descricao,
      Data_Emissao, Data_Vencimento, Data_Vencimento_Original,
      Data_Quitacao, Data_Quitacao_Original, Data_Efetivado,
      Valor_Base, Valor_Quitado, Porcentagem_Gerada, Porcentagem_Quitada,
      Parcela_Numero, Versao_Sistema
    )
    OUTPUT INSERTED.Ordem AS ordem
    VALUES (
      'R', 12, 12, @pai, 'A', 'B', 'Q',
      @filial, @caixa, @filial, @caixa,
      @cli, @lanc, @plano, @descricao,
      GETDATE(), GETDATE(), GETDATE(),
      @data, @data, @data,
      @valor, @valor, 100, 100,
      1, @versao
    )
  `);
  const ordem = Number(r.recordset?.[0]?.ordem ?? 0);
  if (!ordem) throw new Error('Não foi possível gravar o recebimento bancário.');
  return ordem;
}

async function inserirTaxa(
  tx: sql.Transaction,
  opts: {
    filial: number;
    caixa: number;
    pai: number;
    data: string;
    taxa: number;
    cliForCielo: number;
    titulo: TituloAberto;
  },
): Promise<void> {
  if (!(opts.taxa > 0)) return;
  const descricao =
    `Taxa adm. do Cartão ${opts.titulo.ordemAdministradora} (${opts.titulo.administradora || 'CIELO'}) número - ${opts.titulo.cartaoNumero || ''} Plano de contas (${PLANO_CARTAO})`.slice(
      0,
      200,
    );
  const req = new sql.Request(tx);
  req.input('filial', sql.Int, opts.filial);
  req.input('caixa', sql.Int, opts.caixa);
  req.input('pai', sql.Int, opts.pai);
  req.input('cli', sql.Int, opts.cliForCielo);
  req.input('data', sql.Date, opts.data);
  req.input('valor', sql.Money, opts.taxa);
  req.input('plano', sql.Int, PLANO_TAXA_CARTAO);
  req.input('adm', sql.Int, opts.titulo.ordemAdministradora);
  req.input('nota', sql.VarChar(20), opts.titulo.nota.slice(0, 20));
  req.input('seq', sql.BigInt, Number(opts.titulo.codigoSequencia) || 0);
  req.input('descricao', sql.VarChar(200), descricao);
  req.input('versao', sql.VarChar(16), VERSAO);
  await req.query(`
    INSERT INTO Financeiro_Contas (
      Pagar_Receber, Tela_Origem, Ordem_Pai, Tipo_Conta, Tipo_Recebido_Pago, Situacao,
      Ordem_Filial, Ordem_Caixa, Ordem_Cli_For, Ordem_Plano_Contas3,
      Cartao_Ordem_Administradora, Codigo_Sequencia, Nota, Descricao,
      Data_Emissao, Data_Vencimento, Data_Vencimento_Original,
      Data_Quitacao, Data_Quitacao_Original, Data_Efetivado,
      Valor_Base, Valor_Quitado, Porcentagem_Quitada, Versao_Sistema
    )
    VALUES (
      'P', 12, @pai, 'R', 'U', 'Q',
      @filial, @caixa, @cli, @plano,
      @adm, @seq, @nota, @descricao,
      @data, @data, @data,
      @data, @data, @data,
      @valor, @valor, 100, @versao
    )
  `);
}

async function atualizarContaPaiTitulo(tx: sql.Transaction, ordemPai: number): Promise<void> {
  const req = new sql.Request(tx);
  req.input('pai', sql.Int, ordemPai);
  const filhos = await req.query(`
    SELECT Situacao, ISNULL(Valor_Quitado, 0) AS valorQuitado
    FROM Financeiro_Contas
    WHERE Ordem_Pai = @pai
      AND (Descricao IS NULL OR Descricao NOT LIKE '%conta pai%')
  `);
  const rows = (filhos.recordset ?? []) as { Situacao: string; valorQuitado: number }[];
  if (rows.length === 0) return;
  const quitados = rows.filter((f) => String(f.Situacao).trim().toUpperCase() === 'Q');
  const valorQuitado = round2(quitados.reduce((s, f) => s + Number(f.valorQuitado || 0), 0));
  const todos = quitados.length === rows.length;
  const upd = new sql.Request(tx);
  upd.input('pai', sql.Int, ordemPai);
  upd.input('valorQuitado', sql.Money, valorQuitado);
  upd.input('pct', sql.Money, todos ? 100 : round2((quitados.length / rows.length) * 100));
  upd.input('sit', sql.VarChar(1), todos ? 'Q' : 'A');
  await upd.query(`
    UPDATE Financeiro_Contas
    SET Valor_Quitado = @valorQuitado,
        Porcentagem_Quitada = @pct,
        Situacao = @sit,
        Data_Alteracao = GETDATE()
    WHERE Ordem = @pai
      AND Descricao LIKE '%conta pai%'
  `);
}

export async function baixarTitulosCartaoShop9(opts: {
  titulos: TituloParaBaixa[];
  dataQuitacao: string;
  ordemContaBancaria?: number | null;
}): Promise<ResultadoBaixaCartao> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.dataQuitacao)) {
    throw new Error('Informe a data da baixa.');
  }
  if (!opts.titulos.length) throw new Error('Selecione ao menos um título para conciliar.');
  if (!isShop9Enabled()) throw new Error('Shop9: SHOP9_DB_* não configurado');
  const pool = await getShop9Pool();
  if (!pool) throw new Error('Shop9: falha ao conectar');

  const porOrdem = new Map<number, TituloParaBaixa>();
  for (const t of opts.titulos) {
    if (t.ordemFinanceira > 0) porOrdem.set(t.ordemFinanceira, t);
  }

  const ignorados: ResultadoBaixaCartao['ignorados'] = [];
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const elegiveis: (TituloAberto & { liquido: number; taxa: number; conta: ContaBaixaCartao })[] = [];
    for (const pedido of porOrdem.values()) {
      const leitura = new sql.Request(tx);
      leitura.input('ordem', sql.Int, pedido.ordemFinanceira);
      const found = await leitura.query(`
        SELECT TOP 1
          fc.Ordem, fc.Situacao, fc.Ordem_Filial, fc.Ordem_Caixa, fc.Ordem_Pai, fc.Ordem_Conta_Bancaria,
          fc.Ordem_Cli_For, fc.Cartao_Ordem_Administradora, fc.Cartao_Numero, fc.Nota, fc.Codigo_Sequencia,
          fc.Descricao, ISNULL(fc.Valor_Total_Calculado, 0) AS valor, ISNULL(fc.Valor_Taxa, 0) AS valorTaxa,
          adm.Nome AS administradora
        FROM Financeiro_Contas fc
        LEFT JOIN Plano_Contas3 pc ON pc.Ordem = fc.Ordem_Plano_Contas3
        LEFT JOIN Administradoras_Cartao adm ON adm.Ordem = fc.Cartao_Ordem_Administradora
        WHERE fc.Ordem = @ordem
          AND fc.Pagar_Receber = 'R'
          AND fc.Situacao = 'A'
          AND fc.Tipo_Conta IN ('C', 'D')
          AND pc.Codigo = 10003
          AND (fc.Descricao IS NULL OR fc.Descricao NOT LIKE '%conta pai%')
      `);
      const row = found.recordset?.[0] as Record<string, unknown> | undefined;
      if (!row) {
        ignorados.push({ ordemFinanceira: pedido.ordemFinanceira, motivo: 'Título inexistente ou já baixado.' });
        continue;
      }
      const atual: TituloAberto = {
        ordemFinanceira: Number(row.Ordem),
        ordemFilial: Number(row.Ordem_Filial) || 0,
        ordemCaixa: Number(row.Ordem_Caixa) || 0,
        ordemPai: row.Ordem_Pai != null && Number(row.Ordem_Pai) > 0 ? Number(row.Ordem_Pai) : null,
        ordemContaBancaria:
          row.Ordem_Conta_Bancaria != null && Number(row.Ordem_Conta_Bancaria) > 0
            ? Number(row.Ordem_Conta_Bancaria)
            : null,
        ordemCliFor: Number(row.Ordem_Cli_For) || 0,
        ordemAdministradora: Number(row.Cartao_Ordem_Administradora) || 0,
        administradora: String(row.administradora ?? '').trim(),
        cartaoNumero: String(row.Cartao_Numero ?? '').trim(),
        nota: String(row.Nota ?? '').trim(),
        codigoSequencia: String(row.Codigo_Sequencia ?? '').trim(),
        descricao: String(row.Descricao ?? '').trim() || `Título ${row.Ordem}`,
        valor: Number(row.valor) || 0,
        valorTaxa: Number(row.valorTaxa) || 0,
        cieloValorLiquido: pedido.cieloValorLiquido ?? null,
        cieloValorTaxa: pedido.cieloValorTaxa ?? null,
      };
      const conta = await resolverConta(tx, atual, opts.ordemContaBancaria ?? null);
      if (!conta) throw new Error('Não achei a conta bancária da Cielo para creditar a baixa.');
      const valores = valoresDaBaixa(atual);
      elegiveis.push({ ...atual, ...valores, conta });
    }

    if (elegiveis.length === 0) {
      throw new Error('Nenhum título selecionado continua em aberto para baixa.');
    }

    const cliCielo = await ordemCliForCielo(tx);
    const grupos = new Map<string, typeof elegiveis>();
    for (const t of elegiveis) {
      const chave = `${t.conta.ordem}|${t.ordemFilial}|${t.ordemCaixa}`;
      const lista = grupos.get(chave) ?? [];
      lista.push(t);
      grupos.set(chave, lista);
    }

    const contasUsadas: ResultadoBaixaCartao['contas'] = [];
    const pais = new Set<number>();

    for (const lista of grupos.values()) {
      const valor = round2(lista.reduce((s, t) => s + t.liquido, 0));
      const primeiro = lista[0]!;
      const lanc = await inserirLancamento(tx, {
        conta: primeiro.conta.ordem,
        data: opts.dataQuitacao,
        valor,
      });
      const paiRecebimento = await inserirContaPaiRecebimento(tx, {
        filial: primeiro.ordemFilial,
        caixa: primeiro.ordemCaixa,
        cliFor: primeiro.ordemCliFor,
        data: opts.dataQuitacao,
        valor,
      });
      const recebimento = await inserirRecebimento(tx, {
        filial: primeiro.ordemFilial,
        caixa: primeiro.ordemCaixa,
        cliFor: primeiro.ordemCliFor,
        pai: paiRecebimento,
        data: opts.dataQuitacao,
        valor,
        lancamento: lanc,
        descricaoTitulo: primeiro.descricao,
      });

      for (const t of lista) {
        await inserirTaxa(tx, {
          filial: t.ordemFilial,
          caixa: t.ordemCaixa,
          pai: paiRecebimento,
          data: opts.dataQuitacao,
          taxa: t.taxa,
          cliForCielo: cliCielo,
          titulo: t,
        });
        const upd = new sql.Request(tx);
        upd.input('ordem', sql.Int, t.ordemFinanceira);
        upd.input('data', sql.Date, opts.dataQuitacao);
        upd.input('liquido', sql.Money, t.liquido);
        upd.input('filial', sql.Int, t.ordemFilial);
        upd.input('caixa', sql.Int, t.ordemCaixa);
        upd.input('conta', sql.Int, t.conta.ordem);
        upd.input('relacao', sql.Int, recebimento);
        upd.input('agrupado', sql.Int, paiRecebimento);
        const result = await upd.query(`
          UPDATE Financeiro_Contas
          SET Situacao = 'Q',
              Tipo_Recebido_Pago = 'B',
              Porcentagem_Quitada = 100,
              Data_Quitacao = @data,
              Data_Quitacao_Original = @data,
              Data_Efetivado = @data,
              Data_Alteracao = GETDATE(),
              Ordem_Filial_Quitacao = @filial,
              Ordem_Caixa_Quitacao = @caixa,
              Ordem_Conta_Bancaria = @conta,
              Ordem_Financeiro_Relacao = @relacao,
              Ordem_Renegociado_Agrupado = @agrupado,
              Valor_Quitado = @liquido,
              Conta_Bancaria_Nao_Identificada = 0
          WHERE Ordem = @ordem
            AND Situacao = 'A'
            AND Pagar_Receber = 'R'
        `);
        if ((result.rowsAffected?.[0] ?? 0) === 0) {
          throw new Error(`O título ${t.ordemFinanceira} não pôde ser baixado.`);
        }
        if (t.ordemPai) pais.add(t.ordemPai);
      }
      contasUsadas.push({ ordem: primeiro.conta.ordem, nome: primeiro.conta.nome, valor });
    }

    for (const pai of pais) {
      await atualizarContaPaiTitulo(tx, pai);
    }

    await tx.commit();
    return {
      baixados: elegiveis.length,
      valorLiquido: round2(elegiveis.reduce((s, t) => s + t.liquido, 0)),
      dataQuitacao: opts.dataQuitacao,
      contas: contasUsadas,
      ignorados,
    };
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      /* rollback best-effort */
    }
    throw err;
  }
}
