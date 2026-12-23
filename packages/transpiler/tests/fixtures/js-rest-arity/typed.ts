export function load(name: string, required: string, ...rest: string[]) {
  return { name, required, rest };
}
load('path');
