import { useCallback, useRef, useState } from "react";

/**
 * Trava anti-duplo-clique para ações que gravam dinheiro (pagar conta,
 * salvar lançamento, fechar caixa, gerar orçamento/fatura, cadastrar
 * cliente). O ref bloqueia na hora — antes do re-render que desabilita o
 * botão — e o estado expõe `isBusy(key)` para desabilitar a UI.
 * Chaves distintas (ex.: `settle-payable:<id>`) não se bloqueiam entre si.
 */
export function useActionGuard() {
  const runningRef = useRef<Set<string>>(new Set());
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());

  const run = useCallback(async (key: string, action: () => Promise<unknown>): Promise<boolean> => {
    if (runningRef.current.has(key)) return false;
    runningRef.current.add(key);
    setBusyKeys(new Set(runningRef.current));
    try {
      await action();
      return true;
    } finally {
      runningRef.current.delete(key);
      setBusyKeys(new Set(runningRef.current));
    }
  }, []);

  const isBusy = useCallback((key: string) => busyKeys.has(key), [busyKeys]);

  return { run, isBusy };
}
