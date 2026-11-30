import { useQuery } from "@tanstack/react-query";
import { Select } from "antd";
import { useState, type CSSProperties } from "react";

import { client, unwrap, type Schemas } from "./api";
import { useCan } from "./auth";
import { t } from "./i18n";

export type Warehouse = Schemas["Warehouse"];
const HOME = "primzee-admin-warehouse";

/** Staff who can't see stock (support, finance) never ask for it: they get no warehouse choices. */
export function useWarehouses() {
  const can = useCan();
  return useQuery({
    queryKey: ["warehouses"],
    queryFn: () => unwrap(client.GET("/api/v1/admin/warehouses")),
    staleTime: 60_000,
    enabled: can("inventory.view"),
  });
}

/** The warehouse this browser works in (remembered, so a packer in Al Wakrah sets it once); the first one until set. */
export function useHomeWarehouse(): [number | undefined, (id: number) => void] {
  const warehouses = useWarehouses();
  const [saved, setSaved] = useState<number | undefined>(() => {
    try {
      return Number(localStorage.getItem(HOME)) || undefined;
    } catch {
      return undefined;
    }
  });
  const active = (warehouses.data ?? []).filter((w) => w.is_active);
  const id = active.some((w) => w.id === saved) ? saved : active[0]?.id;
  const set = (value: number) => {
    setSaved(value);
    try {
      localStorage.setItem(HOME, String(value));
    } catch {
      /* private window: just not remembered */
    }
  };
  return [id, set];
}

/** Warehouses in use; `all` adds "All warehouses" (value undefined). */
export function WarehouseSelect({
  value,
  onChange,
  id,
  all,
  style,
}: {
  value?: number;
  onChange: (id: number | undefined) => void;
  id?: string;
  all?: boolean;
  style?: CSSProperties;
}) {
  const warehouses = useWarehouses();
  const options = (warehouses.data ?? [])
    .filter((w) => w.is_active)
    .map((w) => ({ value: w.id, label: w.warehouse_name }));
  return (
    <Select
      id={id}
      aria-label={id ? undefined : t("Warehouse")}
      value={value ?? (all ? 0 : undefined)}
      onChange={(v: number) => onChange(v || undefined)}
      loading={warehouses.isPending}
      options={all ? [{ value: 0, label: t("All warehouses") }, ...options] : options}
      style={{ minWidth: 180, ...style }}
    />
  );
}

export function useShelves(warehouseId?: number) {
  const can = useCan();
  return useQuery({
    queryKey: ["shelves", warehouseId],
    queryFn: () =>
      unwrap(
        client.GET("/api/v1/admin/warehouses/{warehouse_id}/shelves", {
          params: { path: { warehouse_id: warehouseId ?? 0 } },
        }),
      ),
    enabled: Boolean(warehouseId) && can("inventory.view"),
    staleTime: 60_000,
  });
}

/** A shelf in one warehouse, searchable by its code; empty means "No shelf yet". */
export function ShelfSelect({
  warehouseId,
  value,
  onChange,
  id,
  ariaLabel,
  allowEmpty = true,
  exclude,
}: {
  warehouseId?: number;
  value?: number | null;
  onChange: (id: number | null) => void;
  id?: string;
  ariaLabel?: string;
  allowEmpty?: boolean;
  exclude?: number | null;
}) {
  const shelves = useShelves(warehouseId);
  return (
    <Select
      id={id}
      aria-label={ariaLabel}
      showSearch
      allowClear={allowEmpty}
      optionFilterProp="label"
      placeholder={allowEmpty ? t("No shelf yet") : t("Pick a shelf")}
      value={value ?? undefined}
      onChange={(v?: number) => onChange(v ?? null)}
      loading={shelves.isFetching}
      notFoundContent={t("No shelves here yet. Add them on the warehouse page.")}
      options={(shelves.data ?? [])
        .filter((s) => s.is_active && s.id !== exclude)
        .map((s) => ({ value: s.id, label: s.code }))}
      style={{ width: 130 }}
    />
  );
}

/** Where boxes sit, in words: the shelf code, or that they haven't been put away. */
export const shelfName = (code?: string | null) => code ?? t("No shelf yet");
