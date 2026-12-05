import type { LuaValue } from "./lua.ts";

interface PeripheralApi {
  readonly getNames: (this: void) => ReadonlyArray<string>;
  readonly isPresent: (this: void, name: string) => boolean;
  readonly getType: (this: void, name: string) => LuaMultiReturn<Array<string>>;
  readonly hasType: (this: void, name: string, type: string) => boolean | undefined;
  readonly getMethods: (this: void, name: string) => ReadonlyArray<string> | undefined;
  readonly call: (
    this: void,
    name: string,
    method: string,
    ...args: ReadonlyArray<unknown>
  ) => LuaMultiReturn<Array<LuaValue>>;
}

export const api: PeripheralApi = peripheral;

export const typesOf = (name: string): ReadonlyArray<string> =>
  api.isPresent(name) ? [...api.getType(name)] : [];

const isTerminal = (value: IPeripheral): value is IPeripheral & ITerminal => "setCursorPos" in value;

export const terminalOf = (name: string): ITerminal | undefined => {
  const wrapped = peripheral.wrap(name);

  return isTerminal(wrapped) ? wrapped : undefined;
};
