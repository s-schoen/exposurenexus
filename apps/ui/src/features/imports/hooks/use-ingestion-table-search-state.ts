import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";

import {
  createDataTableListFilterSearchParams,
  createDataTableListFilterState,
  createGroupingSearchParam,
  getSearchParamString,
  resolveGroupingSearchParam,
  validateDataTableListFilterSearch,
} from "@/components/data-table/search-state.ts";

import type { DataTableFilterState } from "@/components/data-table/types.ts";

const selectFilterIds = ["status", "source"];

export function validateIngestionTableSearch(search: Record<string, unknown>) {
  return {
    ...validateDataTableListFilterSearch(search, selectFilterIds),
    ...(getSearchParamString(search.group) ? { group: getSearchParamString(search.group) } : {}),
  };
}

export function useIngestionTableSearchState({ search }: { search: Record<string, unknown> }) {
  const navigate = useNavigate();
  const filterState = useMemo(
    () => createDataTableListFilterState(search, selectFilterIds),
    [search],
  );

  return {
    filterState,
    grouping: resolveGroupingSearchParam(search.group),
    onGroupingChange: (grouping: string | undefined) => {
      void navigate({
        to: "/imports",
        replace: true,
        search: (prev) => ({
          ...prev,
          selected: prev.selected,
          group: createGroupingSearchParam(grouping),
        }),
      });
    },
    onFilterStateChange: (nextState: DataTableFilterState) => {
      void navigate({
        to: "/imports",
        replace: true,
        search: (prev) => ({
          ...prev,
          selected: prev.selected,
          ...createDataTableListFilterSearchParams(nextState, selectFilterIds),
        }),
      });
    },
  };
}
