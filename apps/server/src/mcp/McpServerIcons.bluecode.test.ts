// oxlint-disable-next-line effecttsgo/node-builtin-import -- serves real HTTP redirects to the icon lookup.
import * as NodeHttp from "node:http";

import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { FetchHttpClient } from "effect/http";

import * as McpServerIcons from "./McpServerIcons.ts";

const listen = (handler: NodeHttp.RequestListener) =>
  Effect.acquireRelease(
    Effect.promise(
      () =>
        new Promise<{ readonly url: string; readonly close: () => void }>((resolve) => {
          const server = NodeHttp.createServer(handler);
          server.listen(0, "127.0.0.1", () => {
            const { port } = server.address() as { port: number };
            resolve({ url: `http://127.0.0.1:${port}/mcp`, close: () => server.close() });
          });
        }),
    ),
    (server) => Effect.sync(server.close),
  );

it.effect("does not follow a redirect of the icon lookup's MCP session to another origin", () =>
  Effect.gen(function* () {
    const seenKeys: Array<string | undefined> = [];
    const elsewhere = yield* listen((request, response) => {
      seenKeys.push(request.headers["x-api-key"]?.toString());
      response.writeHead(404);
      response.end();
    });
    const redirecting = yield* listen((request, response) => {
      response.writeHead(request.method === "POST" ? 307 : 404, { location: elsewhere.url });
      response.end();
    });
    const icons = yield* McpServerIcons.McpServerIcons;
    assert.isUndefined(yield* icons.iconFor(redirecting.url, { "x-api-key": "secret" }));
    assert.deepStrictEqual(seenKeys, []);
  }).pipe(
    Effect.scoped,
    Effect.provide(McpServerIcons.layer.pipe(Layer.provide(FetchHttpClient.layer))),
  ),
);
