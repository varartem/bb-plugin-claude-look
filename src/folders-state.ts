import { useRealtime, useRpc } from "@get-bb/plugin-sdk/app";
import { useCallback, useEffect, useState } from "react";
import type { foldersContract } from "../server";
import type { Folders } from "./folders-model";

/** Kept beside the server's copy, so the folders are there from the first frame. */
const CACHE = "claude-look:folders";
const CLOSED = "claude-look:closed-folders";
const EMPTY: Folders = { folders: [], order: [] };

const isFolders = (value: unknown): value is Folders => {
  const { folders, order } = (value ?? {}) as Partial<Folders>;
  return Array.isArray(order) && Array.isArray(folders) && folders.every((folder) => typeof folder?.name === "string" && Array.isArray(folder.sections));
};
function read<T>(key: string, isValid: (value: unknown) => value is T, fallback: T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "");
    return isValid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** The folders and a way to save them, together with a new order of bb's groups. See folders.ts. */
export function useFolders() {
  const rpc = useRpc<typeof foldersContract>();
  const [state, setState] = useState(() => read(CACHE, isFolders, EMPTY));
  const remember = useCallback((next: Folders) => {
    localStorage.setItem(CACHE, JSON.stringify(next));
    setState((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  }, []);

  useEffect(() => {
    rpc.call("getFolders", {}).then(remember, () => {});
  }, [rpc, remember]);
  useRealtime("folders", (next) => {
    if (isFolders(next)) remember(next);
  });

  const save = async (next: Folders, shown?: string[]) => {
    remember(next);
    try {
      await rpc.call("setFolders", { ...next, shown });
    } catch (error) {
      remember(state);
      throw error;
    }
  };
  return [state, save] as const;
}

const isList = (value: unknown): value is string[] => Array.isArray(value);

/** Folders this window keeps closed. */
export function useClosed() {
  const [closed, setClosed] = useState(() => new Set(read(CLOSED, isList, [])));
  const setOpen = useCallback((id: string, isOpen: boolean) => {
    setClosed((now) => {
      if (now.has(id) !== isOpen) return now;
      const next = new Set(now);
      if (isOpen) next.delete(id);
      else next.add(id);
      localStorage.setItem(CLOSED, JSON.stringify([...next]));
      return next;
    });
  }, []);
  return [closed, setOpen] as const;
}
