import { LABELS } from "./labels.ts";

type Namespace = keyof typeof LABELS;
type CodeOf<N extends Namespace> = keyof (typeof LABELS)[N] & string;
export type TextOf<N extends Namespace> = (typeof LABELS)[N][CodeOf<N>];

export function labelFor<N extends Namespace>(ns: N, code: CodeOf<N>): string {
  const table: Readonly<Record<string, string>> = LABELS[ns];
  const text = table[code];
  if (text === undefined) throw new Error(`no label ${ns}/${code}`);
  return text;
}

export function labelMap<N extends Namespace>(
  ns: N,
): Readonly<(typeof LABELS)[N]> {
  return LABELS[ns];
}
