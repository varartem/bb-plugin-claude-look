import {
  experimental_MESSAGE_ACTION_GROUPS as GROUPS,
  experimental_appendQuoteToDraft as appendQuote,
  experimental_copyToClipboard as copy,
  experimental_showErrorToast as showErrorToast,
  experimental_useProviders as useProviders,
  experimental_useThread as useThread,
  type definePluginApp,
} from "@get-bb/plugin-sdk/app";

/**
 * What bb keeps under "…" beneath a message, as icons in the row itself. The
 * theme then drops the "…", and hides these twins where bb still opens a menu
 * (older messages on a phone).
 */
type App = Parameters<Parameters<typeof definePluginApp>[0]>[0];

const forking = new Set<string>();

function useForkable({ threadId }: { threadId: string }): boolean {
  const { thread } = useThread(threadId);
  const { providers } = useProviders();
  return (
    !!thread?.environmentId &&
    thread.archivedAt === null &&
    providers.some((item) => item.id === thread.providerId && item.capabilities.supportsFork)
  );
}

export function registerMessageActions(app: App) {
  // The first group is bb's own, so these follow Copy.
  const group = GROUPS.copy;

  app.slots.messageAction({
    id: "fork",
    title: "Fork into new thread",
    icon: "Fork",
    experimental_group: group,
    experimental_order: 21,
    experimental_useData: useForkable,
    experimental_item: ({ message, composer, data: forkable, sdk, navigate }) =>
      message.role !== "assistant" || !composer || !forkable
        ? null
        : {
            label: "Fork into new thread",
            async run() {
              const sourceThreadId = message.threadId;
              if (forking.has(sourceThreadId)) return;
              forking.add(sourceThreadId);
              try {
                const fork = await sdk.threads.fork({ sourceThreadId, sourceSeqEnd: message.sourceSeqEnd, origin: "app" });
                navigate.toThread(fork.id);
              } catch (error) {
                showErrorToast({ error, fallbackMessage: "Couldn’t fork the thread" });
              } finally {
                forking.delete(sourceThreadId);
              }
            },
          },
  });

  app.slots.messageAction({
    id: "quote",
    title: "Add to chat",
    icon: "MessageSquarePlus",
    experimental_group: group,
    experimental_order: 22,
    experimental_item: ({ message, composer }) => {
      const text = message.text.trim();
      const attachments = message.experimental_attachments;
      return !composer || (!text && attachments.length === 0)
        ? null
        : {
            label: "Add to chat",
            run() {
              composer.replace((draft) => appendQuote(draft, text, attachments));
              composer.focus();
            },
          };
    },
  });

  app.slots.messageAction({
    id: "link",
    title: "Copy link",
    icon: "Link",
    experimental_group: group,
    experimental_order: 23,
    experimental_item: ({ message, navigate }) =>
      message.experimental_settled
        ? {
            label: "Copy link",
            async run({ confirm }) {
              const href = navigate.experimental_threadHref(message.threadId, { messageSeq: message.experimental_messageSeq });
              const text = new URL(href, location.origin).toString();
              if (await copy({ text })) confirm();
              else showErrorToast({ error: null, fallbackMessage: "Couldn’t copy the link" });
            },
          }
        : null,
  });
}
