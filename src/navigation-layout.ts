import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";

/**
 * How the rows at the top of the sidebar are arranged. bb keeps the order and
 * the visibility of its own items; Settings and the update notice are rows of
 * this plugin, so their place among them is kept here.
 */
const KEY = "navigation-layout";

const layout = z.object({
  /** Ids from top to bottom. Items that are not in it follow. */
  order: z.array(z.string()).max(200),
  /** Hidden rows of this plugin. bb remembers its own. */
  hidden: z.array(z.string()).max(20),
});
export type Layout = z.infer<typeof layout>;

export const layoutContract = defineRpcContract({
  getNavigationLayout: { input: z.object({}), output: layout },
  setNavigationLayout: { input: layout, output: layout },
});

export function registerNavigationLayout(bb: BbPluginApi) {
  const { kv } = bb.storage;
  bb.rpc.register(layoutContract, {
    getNavigationLayout: async () => layout.catch({ order: [], hidden: [] }).parse(await kv.get(KEY)),
    async setNavigationLayout(next) {
      await kv.set(KEY, next);
      return next;
    },
  });
}
