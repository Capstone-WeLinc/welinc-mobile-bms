import assert from "node:assert/strict";
import { test } from "node:test";

import { canOfferPostTripInspection } from "../utils/postTripEligibility.ts";

test("offers the post-trip inspection to a driver once the post-service form is submitted", () => {
  assert.equal(canOfferPostTripInspection({ postServiceFormSubmitted: true }, true), true);
});

test("does not offer it before the post-service form is submitted", () => {
  assert.equal(canOfferPostTripInspection({ postServiceFormSubmitted: false }, true), false);
});

test("does not offer it to a helper or a non-driver", () => {
  assert.equal(canOfferPostTripInspection({ postServiceFormSubmitted: true }, false), false);
});
