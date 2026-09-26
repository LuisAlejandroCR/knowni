// otp-wait.spec.ts: reading Cavos's "wait before another code" answer.
// The kit throws the raw 429 as a message; the screen needs only the seconds.

import { test } from "node:test";
import assert from "node:assert/strict";

import { otpWaitSeconds } from "../../src/domain/otp-wait.ts";

const RAW =
  'kit/native-auth: /api/oauth/firebase/otp/request -> 429 {"error":"rate_limited","message":"Please wait 24 seconds before requesting another code.","wait_seconds":24}';

test("a 429 from the code request yields its wait_seconds", () => {
  assert.equal(otpWaitSeconds(new Error(RAW)), 24);
});

test("any other failure is not a wait", () => {
  assert.equal(otpWaitSeconds(new Error("kit/native-auth: /api/oauth/firebase/otp/request -> 500 {}")), undefined);
  assert.equal(otpWaitSeconds(new Error("network down")), undefined);
  assert.equal(otpWaitSeconds("-> 429 not json"), undefined);
});

test("a 429 without a usable number is not a wait", () => {
  assert.equal(otpWaitSeconds(new Error('x -> 429 {"wait_seconds":-3}')), undefined);
  assert.equal(otpWaitSeconds(new Error('x -> 429 {"error":"rate_limited"}')), undefined);
});
