import assert from "node:assert/strict";
import { test } from "node:test";

import { isServiceDateToday } from "../utils/tripStartEligibility.ts";

const now = new Date("2026-12-18T16:30:00.000Z");

test("allows starting only on the service date in Asia/Manila", () => {
  assert.equal(isServiceDateToday("2026-12-19", now), true);
  assert.equal(isServiceDateToday("2026-12-18", now), false);
  assert.equal(isServiceDateToday("2026-12-20", now), false);
});

test("rejects malformed service dates", () => {
  assert.equal(isServiceDateToday("2026-12-19T00:00:00.000Z", now), false);
  assert.equal(isServiceDateToday("not-a-date", now), false);
});
