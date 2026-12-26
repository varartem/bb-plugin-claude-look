import { defineRpcContract, type BbPluginApi } from "@get-bb/plugin-sdk";
import { z } from "zod";
import { mergeOrder } from "./folders-model";

const KEY = "folders";
/** Tells every open window about a change made in one of them. */
const CHANGED = "folders";
const LIST = "thread-list";

const ids = z.array(z.string().max(200)).max(1000);
const folders = z.object({
  folders: z.array(z.object({ id: z.string().min(1).max(80), name: z.string().trim().min(1).max(80), sections: ids })).max(100),
  order: ids,
});
/** How bb's own list draws a thread; the filtered lists do the same. */
const rowLook = z.object({ showProviderIcons: z.boolean(), showRowMetadata: z.boolean(), rowActions: z.array(z.string()) });
const EMPTY = { folders: [], order: [] };

export const foldersContract = defineRpcContract({
  getFolders: { input: z.object({}), output: folders },
  /** `shown` is the new order of the groups on the screen, when that changes too. */
  setFolders: { input: folders.extend({ shown: ids.optional() }), output: folders },
  getRowLook: { input: z.object({}), output: rowLook },
});

/** Folders of sections in the sidebar. bb has none, it only keeps the order of the sections. */
export function registerFolders(bb: BbPluginApi) {
  const { kv } = bb.storage;
  const preferences = <Shape extends z.ZodRawShape>(shape: Shape) =>
    bb.sdk.plugins
      .callRpc({ pluginId: LIST, method: "listPreferences", input: null, outputSchema: z.object({ preferences: z.object(shape) }) })
      .then((answer) => answer.preferences);

  // One after another: two windows may save at once.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T,>(work: () => Promise<T>) => {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  };

  bb.rpc.register(foldersContract, {
    getFolders: async () => folders.catch(EMPTY).parse(await kv.get(KEY)),
    setFolders: ({ shown, ...next }) =>
      inTurn(async () => {
        if (shown) {
          const { manualSectionOrder: stored } = await preferences({ manualSectionOrder: z.array(z.string()) });
          const value = mergeOrder(stored, shown);
          if (value.join() !== stored.join()) {
            await bb.sdk.plugins.callRpc({ pluginId: LIST, method: "setPreference", input: { key: "manualSectionOrder", value }, outputSchema: z.unknown() });
          }
        }
        await kv.set(KEY, next);
        bb.realtime.publish(CHANGED, next);
        return next;
      }),
    getRowLook: () => preferences(rowLook.shape),
  });
}
