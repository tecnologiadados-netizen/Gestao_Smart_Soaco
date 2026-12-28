import { useMemo, useState } from 'react';
import SingleSelectWithSearch, { type OptionItem } from '../../components/SingleSelectWithSearch';
import {
  postAlmoxKitsSolicitacao,
  type AlmoxKitResumo,
  type AlmoxKitSetorEstoque,
  type AlmoxKitSolicitacao,
} from '../../api/almoxKits';

type ItemRascunho = {
  idProdutoKit: number;
  codigo: string;
  descricao: string;
  quantidade: string;
  finalidade: string;
};

type Props = {
  kits: AlmoxKitResumo[];
  kitsLoading: boolean;
  setores: AlmoxKitSetorEstoque[];
  setoresLoading: boolean;
  podeRequisitar: boolean;
  onEnviada: (solicitacao: AlmoxKitSolicitacao) => void;
  onErro: (mensagem: string) => void;
};

function fmtQtde(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
}

export default function AlmoxKitsRequisicaoForm({
  kits,
  kitsLoading,
  setores,
  setoresLoading,
  podeRequisitar,
  onEnviada,
  onErro,
}: Props) {
  const [setorId, setSetorId] = useState<number | ''>('');
  const [kitId, setKitId] = useState<number | ''>('');
  const [quantidade, setQuantidade] = useState('1');
  const [finalidade, setFinalidade] = useState('');
  const [itens, setItens] = useState<ItemRascunho[]>([]);
  const [salvando, setSalvando] = useState(false);

  const opcoesKit = useMemo<OptionItem[]>(() => {
    const incluidos = new Set(itens.map((item) => item.idProdutoKit));
    return kits
      .filter((k) => !incluidos.has(k.idProduto))
      .map((k) => ({ id: k.idProduto, nome: `${k.codigo} — ${k.descricao}` }));
  }, [kits, itens]);
  const kitSelecionado = opcoesKit.find((k) => k.id === kitId) ?? null;
  const opcoesSetor = useMemo<OptionItem[]>(() => setores.map((s) => ({ id: s.id, nome: s.nome })), [setores]);
  const setorSelecionado = opcoesSetor.find((s) => s.id === setorId) ?? null;

  const incluirKit = () => {
    if (kitId === '') {
      onErro('Escolha o kit.');
      return;
    }
    const qtd = Number(String(quantidade).replace(',', '.'));
    if (!(qtd > 0)) {
      onErro('Informe uma quantidade maior que zero.');
      return;
    }
    const finalidadeLimpa = finalidade.trim();
    if (!finalidadeLimpa) {
      onErro('Informe a finalidade.');
      return;
    }
    if (itens.some((item) => item.idProdutoKit === kitId)) {
      onErro('Este kit já está na solicitação. Ajuste a quantidade na lista.');
      return;
    }
    const kit = kits.find((k) => k.idProduto === kitId);
    if (!kit) {
      onErro('Kit não encontrado.');
      return;
    }
    setItens((atual) => [
      ...atual,
      {
        idProdutoKit: kit.idProduto,
        codigo: kit.codigo,
        descricao: kit.descricao,
        quantidade: String(qtd),
        finalidade: finalidadeLimpa,
      },
    ]);
    setKitId('');
    setQuantidade('1');
    setFinalidade('');
  };

  const enviar = async () => {
    if (salvando) return;
    if (setorId === '') {
      onErro('Escolha o setor requisitante.');
      return;
    }
    if (itens.length === 0) {
      onErro('Inclua pelo menos um kit.');
      return;
    }
    const payload: { idProdutoKit: number; quantidade: number; finalidade: string }[] = [];
    for (const item of itens) {
      const qtd = Number(String(item.quantidade).replace(',', '.'));
      const finalidadeLimpa = item.finalidade.trim();
      if (!(qtd > 0)) {
        onErro(`Informe a quantidade de ${item.codigo}.`);
        return;
      }
      if (!finalidadeLimpa) {
        onErro(`Informe a finalidade de ${item.codigo}.`);
        return;
      }
      payload.push({ idProdutoKit: item.idProdutoKit, quantidade: qtd, finalidade: finalidadeLimpa });
    }
    setSalvando(true);
    try {
      const gravada = await postAlmoxKitsSolicitacao({ idSetorRequisitante: setorId, itens: payload });
      setItens([]);
      setSetorId('');
      onEnviada(gravada);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao gravar a solicitação.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <div className="card-panel space-y-3">
        <h2 className="text-sm font-semibold">Nova requisição de kit</h2>
        <p className="text-sm text-slate-500">
          Escolha o setor requisitante e um ou mais kits, com a quantidade e a finalidade de cada um.
        </p>
        {setoresLoading && setores.length === 0 ? (
          <p className="text-sm text-slate-500">Carregando setores…</p>
        ) : (
          <SingleSelectWithSearch
            label="Setor requisitante"
            placeholder="Selecione o setor de produção"
            searchPlaceholder="Pesquisar setor..."
            dropdownRedimensionavel
            options={opcoesSetor}
            value={setorSelecionado}
            onChange={(opcao) => setSetorId(opcao ? opcao.id : '')}
            labelClass="mb-1 block text-sm font-medium"
            inputClass="input-app"
            fillContainer
            dropdownInFlow
            listMaxHeight="220px"
          />
        )}
        {kitsLoading ? (
          <p className="text-sm text-slate-500">Carregando kits…</p>
        ) : (
          <SingleSelectWithSearch
            label="Kit"
            placeholder="Selecione um kit"
            searchPlaceholder="Pesquisar por código ou descrição..."
            dropdownRedimensionavel
            options={opcoesKit}
            value={kitSelecionado}
            onChange={(opcao) => setKitId(opcao ? opcao.id : '')}
            labelClass="mb-1 block text-sm font-medium"
            inputClass="input-app"
            fillContainer
            dropdownInFlow
            listMaxHeight="220px"
          />
        )}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Quantidade</span>
          <input
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            className="input-app"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Finalidade</span>
          <textarea
            value={finalidade}
            onChange={(e) => setFinalidade(e.target.value)}
            className="input-app min-h-[7.5rem] resize-y"
            rows={4}
            maxLength={2000}
            placeholder="Para que o kit será usado"
          />
        </label>
        <button
          type="button"
          disabled={!podeRequisitar}
          onClick={incluirKit}
          className="w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Incluir kit
        </button>
        <button
          type="button"
          disabled={!podeRequisitar || salvando || itens.length === 0 || setorId === ''}
          onClick={() => void enviar()}
          className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
        >
          {salvando ? 'Enviando…' : 'Enviar solicitação'}
        </button>
        {!podeRequisitar && (
          <p className="text-xs text-slate-500">Seu grupo pode consultar, mas não enviar requisição.</p>
        )}
      </div>

      <div className="card-panel">
        <h2 className="mb-3 text-sm font-semibold">Kits desta solicitação</h2>
        {itens.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhum kit incluído ainda. Você pode incluir mais de um kit.</p>
        ) : (
          <div className="overflow-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Kit</th>
                  <th className="py-2 pr-3">Descrição</th>
                  <th className="py-2 pr-3 text-right">Quantidade</th>
                  <th className="py-2 pr-3">Finalidade</th>
                  <th className="py-2 text-right">Ação</th>
                </tr>
              </thead>
              <tbody>
                {itens.map((item) => (
                  <tr key={item.idProdutoKit} className="border-t border-slate-100 dark:border-slate-700">
                    <td className="py-2 pr-3 font-semibold text-primary-700 dark:text-accent-400">{item.codigo}</td>
                    <td className="max-w-[16rem] py-2 pr-3 text-slate-600 dark:text-slate-300">{item.descricao}</td>
                    <td className="py-2 pr-3 text-right">
                      <input
                        value={item.quantidade}
                        onChange={(e) =>
                          setItens((atual) =>
                            atual.map((linha) =>
                              linha.idProdutoKit === item.idProdutoKit
                                ? { ...linha, quantidade: e.target.value }
                                : linha,
                            ),
                          )
                        }
                        className="input-app w-24 text-right"
                      />
                    </td>
                    <td className="min-w-[16rem] py-2 pr-3">
                      <textarea
                        value={item.finalidade}
                        onChange={(e) =>
                          setItens((atual) =>
                            atual.map((linha) =>
                              linha.idProdutoKit === item.idProdutoKit
                                ? { ...linha, finalidade: e.target.value }
                                : linha,
                            ),
                          )
                        }
                        className="input-app min-h-[5.5rem] resize-y"
                        rows={3}
                        maxLength={2000}
                      />
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setItens((atual) => atual.filter((linha) => linha.idProdutoKit !== item.idProdutoKit))
                        }
                        className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-slate-500">
              {itens.length} kit{itens.length === 1 ? '' : 's'} ·{' '}
              {fmtQtde(itens.reduce((soma, item) => soma + (Number(String(item.quantidade).replace(',', '.')) || 0), 0))} un
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
