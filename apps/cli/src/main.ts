#!/usr/bin/env bun
import * as BunRuntime from "@effect/platform-bun/BunRuntime";
import * as BunServices from "@effect/platform-bun/BunServices";
import * as BunSocket from "@effect/platform-bun/BunSocket";
import * as Command from "effect/cli/Command";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";

import { build } from "./commands/build.ts";
import { dev } from "./commands/dev.ts";

const cli = Command.make("cc-effect").pipe(Command.withSubcommands([dev, build]));

cli.pipe(
  Command.run({ version: "0.0.0" }),
  Effect.provide(
    Layer.mergeAll(BunServices.layer, FetchHttpClient.layer, BunSocket.layerWebSocketConstructor),
  ),
  BunRuntime.runMain,
);
