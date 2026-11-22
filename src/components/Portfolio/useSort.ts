import { useCallback, useState } from 'react';

export type SortOrder = 'asc' | 'desc';

export interface SortState<F extends string> {
  field: F;
  order: SortOrder;
  toggle: (field: F) => void;
}

/** Column sort state: clicking the active column flips the order; a new column starts at its default order. */
export function useSort<F extends string>(initialField: F, initialOrder: SortOrder, ascendingByDefault: readonly F[]): SortState<F> {
  const [state, setState] = useState<{ field: F; order: SortOrder }>({ field: initialField, order: initialOrder });

  const toggle = useCallback(
    (field: F) => {
      setState((prev) =>
        prev.field === field
          ? { field, order: prev.order === 'asc' ? 'desc' : 'asc' }
          : { field, order: ascendingByDefault.includes(field) ? 'asc' : 'desc' },
      );
    },
    [ascendingByDefault],
  );

  return { field: state.field, order: state.order, toggle };
}
