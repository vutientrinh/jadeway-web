import { useCallback, useEffect, useRef, useState } from "react";
import {
  UPLOAD_LIMITS,
  uploadFile,
  validateCount,
  validateFile,
  type UploadPurpose,
} from "../../lib/uploads";

/** What an entity write sends for one file: a fresh upload, or a file that is already stored. */
export type FileRef = { uploadId: string } | { url: string };

export interface UploadItem {
  key: string;
  name: string;
  /** What to show: the stored URL, or the local preview of a fresh pick. */
  src: string;
  ref?: FileRef;
  status: "uploading" | "ready" | "error";
  /** 0..1 */
  progress: number;
  error?: string;
}

let counter = 0;
const nextKey = () => `upload-${++counter}`;

export const existingItem = (url: string, name = ""): UploadItem => ({
  key: nextKey(),
  name,
  src: url,
  ref: { url },
  status: "ready",
  progress: 1,
});

/**
 * Files picked for one field (product images, a logo, ID photos): validates each against the
 * purpose's limits, uploads it with progress, and keeps the list the entity write is built from
 * (`refs` = ready items in display order). The list never holds a data URI.
 */
export function useUploadItems(
  purpose: UploadPurpose,
  initial: UploadItem[] = [],
  /** Extra check per file, e.g. a video's duration. Resolve to a message to reject. */
  extraCheck?: (file: File) => Promise<string | null>,
) {
  const [items, setItems] = useState<UploadItem[]>(initial);
  const [error, setError] = useState("");
  const live = useRef(items);
  useEffect(() => {
    live.current = items;
  }, [items]);
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const created = previews.current;
    return () => created.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const patch = useCallback(
    (key: string, change: Partial<UploadItem>) =>
      setItems((current) =>
        current.map((item) =>
          item.key === key ? { ...item, ...change } : item,
        ),
      ),
    [],
  );

  /** Adds files; `replace` swaps the whole list (single-file fields). */
  const add = useCallback(
    async (files: FileList | File[], replace = false): Promise<boolean> => {
      setError("");
      const picked = Array.from(files);
      if (!picked.length) return false;
      const base = replace ? 0 : live.current.length;
      const room = Math.max(0, UPLOAD_LIMITS[purpose].maxCount - base);
      const problems: string[] = [];
      // A bad file does not block the good ones: keep the valid files, up to the limit.
      let accepted: File[] = [];
      for (const file of picked) {
        const invalid = validateFile(purpose, file);
        if (invalid) problems.push(invalid);
        else accepted.push(file);
      }
      if (extraCheck) {
        const checked: File[] = [];
        for (const file of accepted) {
          let message: string | null;
          try {
            message = await extraCheck(file);
          } catch (cause) {
            message =
              cause instanceof Error ? cause.message : "Could not read file.";
          }
          if (message) problems.push(message);
          else checked.push(file);
        }
        accepted = checked;
      }
      if (accepted.length > room) {
        const tooMany = validateCount(purpose, base, accepted.length);
        const noun = purpose === "PRODUCT_IMAGE" ? "images" : "files";
        if (tooMany) problems.push(tooMany.replace("files", noun));
        accepted = accepted.slice(0, room);
      }
      if (problems.length) setError([...new Set(problems)].join(" "));
      if (!accepted.length) return false;
      const fresh = accepted.map((file) => ({
        file,
        item: {
          key: nextKey(),
          name: file.name,
          src: "",
          status: "uploading",
          progress: 0,
        } as UploadItem,
      }));
      setItems((current) =>
        replace
          ? fresh.map((entry) => entry.item)
          : [...current, ...fresh.map((entry) => entry.item)],
      );
      const results = await Promise.all(
        fresh.map(async ({ file, item }) => {
          try {
            const result = await uploadFile(purpose, file, (progress) =>
              patch(item.key, { progress }),
            );
            previews.current.add(result.previewUrl);
            // Removed while it uploaded: the patch finds nothing, the upload id is never attached.
            patch(item.key, {
              src: result.previewUrl,
              ref: { uploadId: result.uploadId },
              status: "ready",
              progress: 1,
            });
            return true;
          } catch (cause) {
            const message =
              cause instanceof Error ? cause.message : "Upload failed.";
            patch(item.key, { status: "error", error: message });
            setError(message);
            return false;
          }
        }),
      );
      // True only when every pick uploaded and nothing was refused: callers clear other errors.
      return problems.length === 0 && results.every(Boolean);
    },
    [purpose, extraCheck, patch],
  );

  const remove = useCallback((key: string) => {
    setError("");
    setItems((current) => current.filter((i) => i.key !== key));
  }, []);
  const move = useCallback(
    (from: number, to: number) =>
      setItems((current) => {
        if (to < 0 || to >= current.length) return current;
        const next = [...current];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return next;
      }),
    [],
  );

  return {
    items,
    setItems,
    error,
    setError,
    add,
    remove,
    move,
    uploading: items.some((item) => item.status === "uploading"),
    failed: items.some((item) => item.status === "error"),
    /** References for the entity write: ready items only, in order. */
    refs: items.flatMap((item) =>
      item.status === "ready" && item.ref ? [item.ref] : [],
    ),
  };
}
