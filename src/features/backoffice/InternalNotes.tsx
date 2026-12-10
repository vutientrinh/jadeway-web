import { useState, type FormEvent } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Textarea } from "../../components/ui/textarea";
import { EmptyState, ErrorState, RelativeTime } from "../../components/shared";
import { Section } from "../admin-marketplace/components";
import { useOptionalAuth } from "../banking/AuthContext";
import { ApiError } from "../banking/client";
import { NOTE_ROLES } from "./roles";
import { useAddNote, useInternalNotes } from "./api";
import type { AdminNote } from "./types";

const MAX = 1000;

/**
 * Internal staff notes on a customer or a seller order (support). Only ADMIN and SUPPORT see the
 * section; the list is never requested for other roles. Notes are plain text and cannot be edited.
 */
export function InternalNotes({
  subjectType,
  subjectId,
}: {
  subjectType: AdminNote["subjectType"];
  subjectId: string;
}) {
  const user = useOptionalAuth()?.user;
  const allowed = !!user?.roles.some((r) => NOTE_ROLES.includes(r));
  const notes = useInternalNotes(subjectType, subjectId, allowed);
  const add = useAddNote(subjectType, subjectId);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  if (!allowed) return null;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (!value) return setError("Write a note first.");
    if (value.length > MAX) return setError(`Use at most ${MAX} characters.`);
    setError(undefined);
    try {
      await add.mutateAsync(value);
      setText("");
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Could not save the note. Retry.",
      );
    }
  };
  return (
    <Section title="Internal notes">
      <p className="mb-3 text-sm text-muted-foreground">
        Visible to support and admins only. Never shown to the customer or the
        seller.
      </p>
      <form onSubmit={submit} className="space-y-2" noValidate>
        <Field label="Add a note" error={error}>
          <Textarea
            value={text}
            maxLength={MAX + 200}
            rows={3}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground tabular-nums">
            {text.trim().length}/{MAX}
          </span>
          <Button type="submit" disabled={add.isPending}>
            {add.isPending ? "Saving…" : "Save note"}
          </Button>
        </div>
      </form>
      <div className="mt-4">
        {notes.isLoading ? (
          <div role="status" className="space-y-2">
            <span className="sr-only">Loading notes</span>
            <div className="h-12 rounded-sm skeleton" />
            <div className="h-12 rounded-sm skeleton" />
          </div>
        ) : notes.isError ? (
          <ErrorState
            message="Could not load the notes."
            retry={() => void notes.refetch()}
          />
        ) : notes.data?.length ? (
          <ul className="divide-y divide-border border-y border-border">
            {notes.data.map((note) => (
              <li key={note.id} className="py-3 text-sm">
                <p className="whitespace-pre-wrap break-words">{note.text}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {note.author.name} · {note.author.role.toLowerCase()} ·{" "}
                  <RelativeTime value={note.createdAt} />
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="No notes yet"
            description="Leave context for the next person who opens this page."
          />
        )}
      </div>
    </Section>
  );
}
