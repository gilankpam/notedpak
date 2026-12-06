import test from "node:test";
import assert from "node:assert/strict";
import { parseHash, meetingHash } from "./route.js";

test("parseHash", () => {
  assert.deepEqual(parseHash("#/m/abc"), { view: "meeting", id: "abc" });
  assert.deepEqual(parseHash("#/settings"), { view: "settings" });
  assert.deepEqual(parseHash(""), { view: "ready" });
  assert.deepEqual(parseHash("#/zzz"), { view: "ready" });
  assert.deepEqual(parseHash(meetingHash("a b")), { view: "meeting", id: "a b" });
});
