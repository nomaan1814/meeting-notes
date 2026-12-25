/** The text of an error. Electron adds "Error invoking remote method ...: " in front, which users should not see. */
export function errorMessage(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
}
