import {
  experimental_Icon as Icon,
  experimental_ProviderIcon as ProviderIcon,
  experimental_resolveThreadStatus as resolveThreadStatus,
  experimental_ThreadActionsContextMenu as ContextMenu,
  experimental_ThreadActionsMenu as ActionsMenu,
  experimental_ThreadRowMetadata as Metadata,
  experimental_ThreadStatusGlyph as StatusGlyph,
  experimental_useThreadActions as useThreadActions,
  ThreadTitle,
  useBbNavigate,
  useSidebarThreadDraft,
  useSidebarThreadRowStatus,
  useSidebarThreadShortcut,
  type PluginProvidersState,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import { memo, useState, type MouseEvent } from "react";
import { closeSidebar, usePhone } from "./phone";

interface Props {
  thread: Thread;
  /** Null when bb's list shows no marks of providers. */
  provider: PluginProvidersState["providers"][number] | null;
  isOpened: boolean;
  hasMetadata: boolean;
  /** Keys of the buttons bb's rows have, as the user picked them. */
  actions: readonly string[];
}

/**
 * A thread in a filtered list, as bb draws it in its own. The bb-… classes are
 * those bb gives to rows that show their buttons under the pointer, and the
 * attributes on the link let its shortcuts find the thread.
 */
export const ThreadRow = memo(function ThreadRow({ thread, provider, isOpened, hasMetadata, actions }: Props) {
  const navigate = useBbNavigate();
  const isPhone = usePhone();
  const shortcut = useSidebarThreadShortcut(thread.id);
  const { hasUnsubmittedDraft } = useSidebarThreadDraft(thread.id);
  const status = resolveThreadStatus({ thread, hiddenThreads: [], hasUnsubmittedDraft, rowStatus: useSidebarThreadRowStatus(thread.id) });
  const [isMenuOpen, setMenuOpen] = useState(false);
  const target = { ...thread, environment: thread.environment?.id ? { id: thread.environment.id, path: thread.environment.path } : null };
  const buttons = useThreadActions(target, { keys: actions }).filter(({ action }) => !action.choices);

  const open = (event: MouseEvent) => {
    if (event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate.toThread(thread.id, event.metaKey || event.ctrlKey ? { split: true } : undefined);
    if (isPhone) closeSidebar();
  };
  return (
    <ContextMenu thread={target}>
      <div className="cl-thread bb-sidebar-hover-actions-row" data-opened={isOpened || undefined}>
        <a
          href={thread.href}
          data-sidebar-thread-shortcut-target=""
          data-sidebar-thread-id={thread.id}
          aria-current={isOpened ? "page" : undefined}
          aria-label={`Open ${thread.displayTitle}${hasUnsubmittedDraft ? " (unsubmitted draft)" : ""}`}
          aria-keyshortcuts={shortcut?.ariaKeyshortcuts}
          onClick={open}
        />
        {provider ? <ProviderIcon providerKind="agent" provider={provider} className="cl-thread-mark" /> : null}
        <span className="cl-thread-text">
          <span className="bb-thread-title" title={thread.displayTitle}>
            <ThreadTitle threadId={thread.id} />
          </span>
          {hasMetadata ? <Metadata thread={thread} /> : null}
        </span>
        {shortcut ? (
          <kbd>{shortcut.label}</kbd>
        ) : (
          <>
            <span className="cl-thread-status bb-sidebar-hover-actions-fade" data-sidebar-hover-actions-open={isMenuOpen || undefined}>
              <StatusGlyph indicator={status.indicator} rowStatus={status.rowStatus} />
            </span>
            <span className="cl-thread-buttons bb-sidebar-hover-actions" data-sidebar-hover-actions-open={isMenuOpen || undefined}>
              {buttons.map(({ key, action }) => (
                <button key={key} type="button" title={action.label} aria-label={action.label} disabled={action.disabled} onClick={() => void action.run()}>
                  <Icon name={action.icon} />
                </button>
              ))}
              <ActionsMenu
                thread={target}
                side="right"
                align="start"
                sideOffset={8}
                onOpenChange={setMenuOpen}
                trigger={(props) => (
                  <button {...props} type="button" aria-label="Thread actions" data-thread-actions-trigger="">
                    <Icon name="MoreHorizontal" />
                  </button>
                )}
              />
            </span>
          </>
        )}
      </div>
    </ContextMenu>
  );
});
