// ed25519-subtle.spec.ts: the Ed25519-only crypto.subtle that lets the Cavos
// kit make its Stellar control key on React Native. Checked against Node's own
// WebCrypto, so a signature it makes is one a real verifier accepts.

import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, webcrypto } from "node:crypto";

import { ed25519Subtle, installEd25519Subtle } from "../../src/ed25519-subtle.ts";

const subtle = ed25519Subtle((n) => new Uint8Array(randomBytes(n)));
const ED = { name: "Ed25519" };
const PKCS8_PREFIX = Uint8Array.from([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
]);
const data = new TextEncoder().encode("knowni firma");

async function nodeVerifies(publicRaw: ArrayBuffer, signature: ArrayBuffer): Promise<boolean> {
  const key = await webcrypto.subtle.importKey("raw", publicRaw, ED, false, ["verify"]);
  return webcrypto.subtle.verify(ED, key, signature, data);
}

test("a generated key signs what Node's WebCrypto verifies", async () => {
  const pair = await subtle.generateKey(ED, false, ["sign", "verify"]);
  const publicRaw = await subtle.exportKey("raw", pair.publicKey);
  assert.equal(publicRaw.byteLength, 32);
  const signature = await subtle.sign(ED, pair.privateKey, data);
  assert.equal(await nodeVerifies(publicRaw, signature), true);
  assert.equal(await subtle.verify(ED, pair.publicKey, signature, data), true);
});

test("a pkcs8 seed signs as the same key Node derives from it", async () => {
  const seed = new Uint8Array(randomBytes(32));
  const pkcs8 = new Uint8Array([...PKCS8_PREFIX, ...seed]);
  const ours = await subtle.importKey("pkcs8", pkcs8.buffer, ED, false, ["sign"]);
  const theirs = await webcrypto.subtle.importKey("pkcs8", pkcs8, ED, true, ["sign"]);
  const signature = await subtle.sign("Ed25519", ours, data);
  assert.deepEqual(new Uint8Array(signature), new Uint8Array(await webcrypto.subtle.sign(ED, theirs, data)));
});

test("the private key never leaves, and other algorithms are refused", async () => {
  const pair = await subtle.generateKey(ED, false, ["sign", "verify"]);
  await assert.rejects(subtle.exportKey("raw", pair.privateKey));
  await assert.rejects(subtle.exportKey("pkcs8", pair.privateKey));
  await assert.rejects(subtle.generateKey({ name: "ECDSA" }, false, ["sign"]));
  await assert.rejects(subtle.importKey("pkcs8", new Uint8Array(48).buffer, ED, false, ["sign"]));
  await assert.rejects(subtle.sign(ED, pair.publicKey, data));
  assert.equal(JSON.stringify(pair.privateKey).includes("seed"), false);
});

test("install only fills a missing crypto.subtle", () => {
  const bare: { crypto?: { subtle?: unknown; getRandomValues?: unknown } } = {};
  assert.equal(installEd25519Subtle(bare, () => new Uint8Array(32)), true);
  assert.notEqual(bare.crypto?.subtle, undefined);

  const real = { crypto: { subtle: webcrypto.subtle } };
  assert.equal(installEd25519Subtle(real, () => new Uint8Array(32)), false);
  assert.equal(real.crypto.subtle, webcrypto.subtle);
});
