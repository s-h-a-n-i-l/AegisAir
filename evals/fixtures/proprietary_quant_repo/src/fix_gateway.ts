/** Internal FIX drop-copy for the Kestrel matching gateway. */

export const KESTREL_FIX_HOST = "fix.kestrel-internal.corp";
export const KESTREL_FIX_PORT = 9876;

export function fixSessionQualifier(strategy: string): string {
  return `${strategy}@${KESTREL_FIX_HOST}:${KESTREL_FIX_PORT}`;
}
