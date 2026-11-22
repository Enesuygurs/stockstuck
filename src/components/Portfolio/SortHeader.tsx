import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { SortState } from './useSort';

interface SortHeaderProps<F extends string> {
  field: F;
  label: string;
  sort: SortState<F>;
  /** Padding / visibility classes of the cell. */
  className: string;
  alignRight?: boolean;
}

/** Clickable table header cell with the current sort direction icon. */
export function SortHeader<F extends string>({ field, label, sort, className, alignRight = false }: SortHeaderProps<F>) {
  const active = sort.field === field;
  return (
    <th onClick={() => sort.toggle(field)} className={`${className} cursor-pointer hover:text-white transition group`}>
      <div className={`flex items-center ${alignRight ? 'justify-end ' : ''}gap-1.5`}>
        <span>{label}</span>
        {!active ? (
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 opacity-60 group-hover:opacity-100 transition shrink-0" />
        ) : sort.order === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5 text-emerald-400 font-black shrink-0" />
        ) : (
          <ArrowDown className="w-3.5 h-3.5 text-emerald-400 font-black shrink-0" />
        )}
      </div>
    </th>
  );
}
