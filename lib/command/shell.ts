const UNSUPPORTED_SHELL_CONTROL = /[\0\r\n\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;

/** Encode one value as one inert Bash data literal. */
export function bashDataLiteral(name: string, value: string): string {
  if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error("Shell variable name is not allowlisted");
  if (UNSUPPORTED_SHELL_CONTROL.test(value)) throw new Error(`${name} contains an unsupported control character`);
  return `${name}='${value.replaceAll("'", `'"'"'`)}'`;
}
