import type { AddOn } from "../types/bms";

/**
 * The built-in add-on list, used until the app has read the BMS catalog once
 * (services/AddOnCatalog.ts, spec bms/0039). Names match the catalog's.
 */
export const ADD_ONS: AddOn[] = [
  { key: "BOX_20", label: "20x20x20 Box", price: 130 },
  { key: "CLING_WRAP", label: "Cling Wrap", price: 400 },
  { key: "PACKAGING_TAPE", label: "Packaging Tape", price: 50 },
  { key: "BUBBLE_WRAP", label: "Bubble Wrap", price: 1000 },
  { key: "HALF_BUBBLE_WRAP", label: "Half Bubble Wrap", price: 500 },
];
