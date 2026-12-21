import { useCallback, useRef, useState } from 'react';
import type { MindMapNode } from './types';
import { cloneRoot } from './defaults';

const MAX_HISTORY = 80;

export function useMindMapHistory(initialRoot: MindMapNode) {
  const pastRef = useRef<MindMapNode[]>([]);
  const futureRef = useRef<MindMapNode[]>([]);
  const currentRef = useRef<MindMapNode>(cloneRoot(initialRoot));
  const [root, setRootState] = useState<MindMapNode>(() => currentRef.current);
  /** Incrementado a cada mudança de histórico para canUndo/canRedo reativos. */
  const [historyVersion, setHistoryVersion] = useState(0);

  const bumpHistory = useCallback(() => {
    setHistoryVersion((v) => v + 1);
  }, []);

  const setRoot = useCallback(
    (next: MindMapNode | ((prev: MindMapNode) => MindMapNode), recordHistory = true) => {
      setRootState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        if (recordHistory) {
          pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), cloneRoot(prev)];
          futureRef.current = [];
        }
        currentRef.current = resolved;
        return resolved;
      });
      if (recordHistory) bumpHistory();
    },
    [bumpHistory]
  );

  /** Salva o estado atual no histórico sem alterar o root (ex.: antes de editar texto). */
  const checkpoint = useCallback(() => {
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), cloneRoot(currentRef.current)];
    futureRef.current = [];
    bumpHistory();
  }, [bumpHistory]);

  const undo = useCallback(() => {
    const past = pastRef.current;
    if (past.length === 0) return false;
    setRootState((current) => {
      const prev = past[past.length - 1]!;
      pastRef.current = past.slice(0, -1);
      futureRef.current = [cloneRoot(current), ...futureRef.current];
      const next = cloneRoot(prev);
      currentRef.current = next;
      return next;
    });
    bumpHistory();
    return true;
  }, [bumpHistory]);

  const redo = useCallback(() => {
    const future = futureRef.current;
    if (future.length === 0) return false;
    setRootState((current) => {
      const nextSnap = future[0]!;
      futureRef.current = future.slice(1);
      pastRef.current = [...pastRef.current, cloneRoot(current)];
      const next = cloneRoot(nextSnap);
      currentRef.current = next;
      return next;
    });
    bumpHistory();
    return true;
  }, [bumpHistory]);

  const resetHistory = useCallback(
    (newRoot: MindMapNode) => {
      pastRef.current = [];
      futureRef.current = [];
      const cloned = cloneRoot(newRoot);
      currentRef.current = cloned;
      setRootState(cloned);
      bumpHistory();
    },
    [bumpHistory]
  );

  // historyVersion garante leitura atualizada dos refs no render
  void historyVersion;
  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;

  return {
    root,
    setRoot,
    undo,
    redo,
    checkpoint,
    resetHistory,
    canUndo,
    canRedo,
  };
}
