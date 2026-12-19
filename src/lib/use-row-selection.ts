"use client";

import { useCallback, useMemo, useRef, useState } from "react";

/**
 * Tick-box selection for a filtered table.
 *
 * Selection is scoped to what is on screen: the ids kept in state are narrowed
 * to the rows currently passed in, so "N selected" always counts rows the
 * person can actually see and a bulk action can never reach a record they have
 * filtered away. Narrowing happens while rendering rather than in an effect, so
 * changing a filter does not cost an extra render pass.
 */
export function useRowSelection<T extends { id: string }>(rows: T[]) {
  const [storedIds, setStoredIds] = useState<ReadonlySet<string>>(new Set());
  // Where the last tick happened, so Shift-click can select a range.
  const anchorIndex = useRef<number | null>(null);

  const visibleIds = useMemo(() => rows.map((row) => row.id), [rows]);

  /** The stored ids minus any that have since been filtered out of the list. */
  const selectedIds = useMemo(() => {
    if (storedIds.size === 0) return storedIds;
    const visible = new Set(visibleIds);
    let stale = false;
    for (const id of storedIds) {
      if (!visible.has(id)) {
        stale = true;
        break;
      }
    }
    if (!stale) return storedIds;
    return new Set([...storedIds].filter((id) => visible.has(id)));
  }, [storedIds, visibleIds]);

  const selectedCount = selectedIds.size;
  const allSelected = rows.length > 0 && selectedCount === rows.length;
  const someSelected = selectedCount > 0 && !allSelected;

  const clear = useCallback(() => {
    anchorIndex.current = null;
    setStoredIds(new Set());
  }, []);

  const toggleAll = useCallback(() => {
    anchorIndex.current = null;
    setStoredIds(allSelected ? new Set() : new Set(visibleIds));
  }, [allSelected, visibleIds]);

  /**
   * Ticks or unticks one row. With Shift held, every row between the previous
   * tick and this one takes this row's new state, the way a file list behaves.
   */
  const toggleRow = useCallback(
    (index: number, shiftKey = false) => {
      const id = visibleIds[index];
      if (id === undefined) return;

      // Built from the narrowed set, so stale ids never accumulate.
      const next = new Set(selectedIds);
      const selecting = !next.has(id);

      const from = anchorIndex.current;
      if (shiftKey && from !== null && from !== index) {
        const [start, end] = from < index ? [from, index] : [index, from];
        for (let cursor = start; cursor <= end; cursor++) {
          const rangeId = visibleIds[cursor];
          if (rangeId === undefined) continue;
          if (selecting) next.add(rangeId);
          else next.delete(rangeId);
        }
      } else if (selecting) {
        next.add(id);
      } else {
        next.delete(id);
      }

      anchorIndex.current = index;
      setStoredIds(next);
    },
    [selectedIds, visibleIds]
  );

  const isSelected = useCallback((id: string) => selectedIds.has(id), [selectedIds]);

  /** The selected rows, in the order they appear on screen. */
  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(row.id)),
    [rows, selectedIds]
  );

  const selectedIdList = useMemo(() => selectedRows.map((row) => row.id), [selectedRows]);

  return {
    selectedIds,
    selectedIdList,
    selectedRows,
    selectedCount,
    allSelected,
    someSelected,
    isSelected,
    toggleRow,
    toggleAll,
    clear,
  };
}
