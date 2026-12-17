"use client";

import type { CSSProperties } from "react";
import { useState } from "react";

import { Button, FormDialog, TextField } from "@/components/controls";
import { cn } from "@/lib/utils";
import { createCategory, updateCategory } from "./actions";
import { CATEGORY_COLORS } from "./colors";

export type NewCategory = { id: string; name: string; color: string };

export function CategoryDialog({
  category,
  usedColors = [],
  onSaved,
  onCancel,
}: {
  // Edit mode; without it the dialog creates a new category
  category?: NewCategory;
  // Colors of existing categories: faded, but still selectable
  usedColors?: string[];
  onSaved: (category: NewCategory) => void;
  onCancel: () => void;
}) {
  const editing = category !== undefined;
  const [name, setName] = useState(category?.name ?? "");
  const [color, setColor] = useState(
    category?.color ??
      (
        CATEGORY_COLORS.find((c) => !usedColors.includes(c.hex)) ??
        CATEGORY_COLORS[0]
      ).hex,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  const trimmedName = name.trim();

  async function save() {
    if (trimmedName === "" || pending) return;
    setPending(true);
    setError("");
    const result = category
      ? await updateCategory({ id: category.id, name: trimmedName, color })
      : await createCategory({ name: trimmedName, color });
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onSaved({ id: category?.id ?? result.id ?? "", name: trimmedName, color });
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onCancel()}
      title={editing ? "Edytuj kategorię" : "Nowa kategoria"}
      description="Kolor kropki w kalendarzu i w filtrach."
      footer={
        <>
          {error && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {error}
            </p>
          )}
          <Button variant="ghost" onClick={onCancel}>Anuluj</Button>
          <Button
            variant="primary"
            disabled={trimmedName === "" || pending}
            onClick={save}
          >
            {editing ? "Zapisz" : "Dodaj kategorię"}
          </Button>
        </>
      }
    >
      <TextField
        label="Nazwa"
        value={name}
        maxLength={30}
        autoFocus
        onChange={(e) => setName(e.target.value)}
      />

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        <span>
          Kolor{" "}
          <span className="font-normal text-muted-foreground text-xs">
            wyblakłe są już zajęte, ale można je wybrać
          </span>
        </span>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => {
            const selected = c.hex === color;
            const taken = usedColors.includes(c.hex);
            return (
              <button
                key={c.hex}
                type="button"
                aria-label={c.name}
                aria-pressed={selected}
                onClick={() => setColor(c.hex)}
                // The focus outline sits outside the ring of the selected color, so it does not cover it
                className={cn(
                  "size-9 cursor-pointer rounded-md border-2 border-white p-0 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring focus-visible:outline-solid",
                  selected
                    ? "shadow-[0_0_0_2px_var(--swatch)]"
                    : "shadow-[inset_0_0_0_1px_rgba(0,0,0,.08),0_1px_2px_rgba(0,0,0,.05)]",
                  // Only the fill fades, not the opacity, so the focus outline stays fully visible
                  taken && !selected
                    ? "bg-[color-mix(in_srgb,var(--swatch)_35%,white)]"
                    : "bg-(--swatch)",
                )}
                style={
                  {
                    "--swatch": c.hex,
                  } as CSSProperties
                }
              />
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 text-[13px] font-medium">
        Podgląd
        <div className="flex items-center gap-3 rounded-lg border-[1.5px] border-black/[.14] bg-white p-3 font-normal">
          <span className="inline-flex h-7 flex-none items-center gap-1.5 rounded-[8px] border border-black/[.18] bg-muted px-[9px] text-sm font-medium whitespace-nowrap text-foreground">
            <span
              aria-hidden="true"
              className="size-2 rounded-full"
              style={{ background: color }}
            />
            {trimmedName || "Kategoria"}{" "}
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-sm bg-muted px-[5px] text-[11px] tabular-nums">
              0
            </span>
          </span>
          <div
            className="min-w-0 flex-1 rounded-md px-3 py-[7px] text-sm"
            style={{
              background: `${color}12`,
              border: `1px solid ${color}4d`,
            }}
          >
            <div className="font-medium">Angielski</div>
            <div className="text-xs text-soft-foreground tabular-nums">
              18:00–19:00
            </div>
          </div>
        </div>
      </div>
    </FormDialog>
  );
}
