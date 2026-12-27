import { useCallback, useEffect, useState } from "react";

export interface FileNavigation {
  selectedIndex: number;
  move: (delta: number) => void;
  reset: () => void;
}

/**
 * Navegación temporal del cursor sobre la lista de archivos.
 * El índice queda siempre dentro de [0, count - 1].
 */
export function useFileNavigation(count: number): FileNavigation {
  const [rawIndex, setRawIndex] = useState(0);

  const selectedIndex =
    count <= 0 ? 0 : Math.min(Math.max(rawIndex, 0), count - 1);

  useEffect(() => {
    setRawIndex((current) => {
      if (count <= 0) {
        return 0;
      }
      return Math.min(Math.max(current, 0), count - 1);
    });
  }, [count]);

  const move = useCallback(
    (delta: number) => {
      setRawIndex((current) => {
        if (count <= 0) {
          return 0;
        }
        const clampedCurrent = Math.min(Math.max(current, 0), count - 1);
        return Math.min(Math.max(clampedCurrent + delta, 0), count - 1);
      });
    },
    [count],
  );

  const reset = useCallback(() => {
    setRawIndex(0);
  }, []);

  return { selectedIndex, move, reset };
}
