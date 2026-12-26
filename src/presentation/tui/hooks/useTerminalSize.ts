import { useEffect, useState } from "react";
import { useStdout } from "ink";

export interface TerminalSize {
  columns: number;
  rows: number;
}

const DEFAULT_COLUMNS = 80;
const DEFAULT_ROWS = 24;

function readSize(stdout: NodeJS.WriteStream): TerminalSize {
  const columns =
    typeof stdout.columns === "number" && stdout.columns > 0
      ? stdout.columns
      : DEFAULT_COLUMNS;
  const rows =
    typeof stdout.rows === "number" && stdout.rows > 0
      ? stdout.rows
      : DEFAULT_ROWS;
  return { columns, rows };
}

/** Dimensiones actuales de la terminal, actualizadas al redimensionar. */
export function useTerminalSize(): TerminalSize {
  const { stdout } = useStdout();
  const [size, setSize] = useState<TerminalSize>(() => readSize(stdout));

  useEffect(() => {
    const handleResize = (): void => {
      setSize(readSize(stdout));
    };
    handleResize();
    stdout.on("resize", handleResize);
    return () => {
      stdout.off("resize", handleResize);
    };
  }, [stdout]);

  return size;
}
