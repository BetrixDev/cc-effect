import agentSource from "./agent.lua" with { type: "text" };

export interface AgentParams {
  readonly relayWsUrl: string;
  readonly agentSecret: string;
  readonly installUrl: string;
}

const luaEscape = (value: string) =>
  value
    .replaceAll("\\", String.raw`\\`)
    .replaceAll('"', String.raw`\"`)
    .replaceAll("\n", String.raw`\n`);

/** Renders agent.lua with the session's credentials baked in. */
export const renderAgent = (params: AgentParams) =>
  agentSource
    .replace("__RELAY_WS_URL__", luaEscape(params.relayWsUrl))
    .replace("__AGENT_SECRET__", luaEscape(params.agentSecret))
    .replace("__INSTALL_URL__", luaEscape(params.installUrl));
