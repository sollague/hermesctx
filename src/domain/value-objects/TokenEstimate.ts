/**
 * Estimación deliberadamente aproximada. No representa el tokenizador exacto
 * de ningún modelo y solo sirve para comparar órdenes de magnitud.
 */
export function estimateTokens(content: string): number {
  return Math.ceil(content.length / 4);
}
