import test from "node:test";
import assert from "node:assert/strict";
import { loadErrorMessage } from "./offline.js";

test("offline load failures say the model is not downloaded", () => {
  assert.match(loadErrorMessage(new Error("Failed to fetch"), false), /not downloaded yet.*Connect to the internet once/);
  assert.match(loadErrorMessage(new Error("Failed to fetch"), false), /Failed to fetch/); // original kept for debugging
  assert.equal(loadErrorMessage(new Error("boom"), true), "boom");
});
