import type { AxiosInstance } from "axios";
import type { SQLiteDatabase } from "expo-sqlite";

import { withExclusiveTransaction } from "../database/database";
import { ADD_ONS } from "../seeders/addOns";
import type { AddOn } from "../types/bms";
import { logHandled } from "../utils/log";

/**
 * The add-ons a driver can record on the post-service form, with their prices, from the BMS
 * booking catalog (spec bms/0039). The backend prices the record from the same catalog, so the
 * total the driver sees matches what the office collects. The last list read is kept in
 * SQLite for offline use; before the first read, the built-in list is used.
 */
const PATH = "/bms/config/protective-materials";

let current: AddOn[] = ADD_ONS;

/** Names compared loosely: case, spaces and "×" against "x". */
const nameKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/×/g, "x").replace(/\s+/g, "");

export function getAddOns(): AddOn[] {
  return current;
}

/** The name the backend knows an add-on by. */
export function addOnName(key: string): string {
  return current.find((addOn) => addOn.key === key)?.label ?? ADD_ONS.find((addOn) => addOn.key === key)?.label ?? key;
}

/** The app's key for an add-on name sent by the backend. */
export function addOnKeyFor(name: string): string {
  const match = (list: AddOn[]) => list.find((addOn) => nameKey(addOn.label) === nameKey(name))?.key;
  return match(current) ?? match(ADD_ONS) ?? name;
}

/**
 * The catalog as app add-ons. A catalog item the app already knew keeps its built-in key, so
 * records saved on the phone before keep their ticks; a new item uses its name as its key.
 */
function fromCatalog(rows: unknown): AddOn[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const item = row as { name?: unknown; price?: unknown; isActive?: unknown };
    const price = Number(item.price);
    if (typeof item.name !== "string" || !item.name.trim() || !Number.isFinite(price) || price < 0 || item.isActive === false) return [];
    const known = ADD_ONS.find((addOn) => nameKey(addOn.label) === nameKey(item.name as string));
    return [{ key: known?.key ?? item.name, label: item.name, price }];
  });
}

/** Loads the list saved on this phone, if there is one. */
export async function loadCachedAddOns(db: SQLiteDatabase): Promise<void> {
  try {
    const rows = await db.getAllAsync<{ key: string; label: string; price: number }>("SELECT key, label, price FROM add_ons ORDER BY sortOrder");
    if (rows.length) current = rows.map((row) => ({ key: row.key, label: row.label, price: Number(row.price) }));
  } catch (error) {
    logHandled("[AddOns] Could not read the saved add-on list; using the built-in one", error);
  }
}

/** Reads the catalog from the backend and saves it. Keeps the current list when the server can't be reached. */
export async function refreshAddOns(api: AxiosInstance, db: SQLiteDatabase): Promise<void> {
  try {
    const { data } = await api.get<unknown>(PATH);
    const list = fromCatalog(data);
    if (!list.length) return;
    await withExclusiveTransaction(db, async (txn) => {
      await txn.runAsync("DELETE FROM add_ons");
      for (const [index, addOn] of list.entries()) {
        await txn.runAsync("INSERT INTO add_ons (key, label, price, sortOrder) VALUES (?, ?, ?, ?)", addOn.key, addOn.label, addOn.price, index);
      }
    });
    current = list;
  } catch (error) {
    logHandled("[AddOns] Could not refresh the add-on list; keeping the saved one", error);
  }
}
