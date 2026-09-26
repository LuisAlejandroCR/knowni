// ed25519-subtle.ts: an Ed25519-only crypto.subtle for React Native, where the
// Cavos kit (0.2.5) builds its Stellar control key with WebCrypto and Hermes has
// none. Testnet bench only: the seed lives in JS memory, not the Secure Enclave — D-87.

import { ed25519 } from "@noble/curves/ed25519";

type Random = (byteLength: number) => Uint8Array;
type Algorithm = string | { readonly name: string };
type KeyUsage = "sign" | "verify";

// Opaque like a CryptoKey: the seed sits in a WeakMap, never on the object.
export interface Ed25519Key {
  readonly type: "private" | "public";
  readonly algorithm: { readonly name: "Ed25519" };
  readonly extractable: boolean;
  readonly usages: readonly KeyUsage[];
}

// DER header of a PKCS#8 Ed25519 private key; the 32-byte seed follows.
const PKCS8_PREFIX = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20];

const seeds = new WeakMap<Ed25519Key, Uint8Array>();
const publics = new WeakMap<Ed25519Key, Uint8Array>();

const refuse = (what: string): never => {
  throw new Error(`ed25519-subtle: ${what} is not supported (Ed25519 only)`);
};

function ed25519Only(algorithm: Algorithm): void {
  const name = typeof algorithm === "string" ? algorithm : algorithm.name;
  if (name !== "Ed25519") refuse(`algorithm ${name}`);
}

const bytes = (data: ArrayBuffer | ArrayBufferView): Uint8Array =>
  data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

const buffer = (data: Uint8Array): ArrayBuffer => Uint8Array.from(data).buffer;

function keysFor(seed: Uint8Array, usages: readonly KeyUsage[]): { privateKey: Ed25519Key; publicKey: Ed25519Key } {
  const publicRaw = ed25519.getPublicKey(seed);
  const algorithm = { name: "Ed25519" } as const;
  const privateKey: Ed25519Key = { type: "private", algorithm, extractable: false, usages: usages.filter((u) => u === "sign") };
  const publicKey: Ed25519Key = { type: "public", algorithm, extractable: true, usages: usages.filter((u) => u === "verify") };
  seeds.set(privateKey, Uint8Array.from(seed));
  publics.set(privateKey, publicRaw);
  publics.set(publicKey, publicRaw);
  return { privateKey, publicKey };
}

export function ed25519Subtle(random: Random) {
  return {
    async generateKey(algorithm: Algorithm, _extractable: boolean, usages: readonly KeyUsage[]) {
      ed25519Only(algorithm);
      const seed = random(32);
      try {
        return keysFor(seed, usages);
      } finally {
        seed.fill(0);
      }
    },

    async importKey(
      format: string,
      data: ArrayBuffer | ArrayBufferView,
      algorithm: Algorithm,
      _extractable: boolean,
      usages: readonly KeyUsage[],
    ): Promise<Ed25519Key> {
      ed25519Only(algorithm);
      const raw = bytes(data);
      if (format === "raw" && raw.length === 32) {
        const publicKey: Ed25519Key = { type: "public", algorithm: { name: "Ed25519" }, extractable: true, usages };
        publics.set(publicKey, Uint8Array.from(raw));
        return publicKey;
      }
      if (format !== "pkcs8") return refuse(`import format ${format}`);
      const valid = raw.length === 48 && PKCS8_PREFIX.every((byte, i) => raw[i] === byte);
      if (!valid) return refuse("this PKCS#8 encoding");
      return keysFor(raw.subarray(16), usages).privateKey;
    },

    async exportKey(format: string, key: Ed25519Key): Promise<ArrayBuffer> {
      if (key.type !== "public") return refuse("exporting a private key");
      if (format !== "raw") return refuse(`export format ${format}`);
      return buffer(publics.get(key) ?? refuse("an unknown key"));
    },

    async sign(algorithm: Algorithm, key: Ed25519Key, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer> {
      ed25519Only(algorithm);
      const seed = key.type === "private" ? seeds.get(key) : undefined;
      if (seed === undefined) return refuse("signing without a private key");
      return buffer(ed25519.sign(bytes(data), seed));
    },

    async verify(
      algorithm: Algorithm,
      key: Ed25519Key,
      signature: ArrayBuffer | ArrayBufferView,
      data: ArrayBuffer | ArrayBufferView,
    ): Promise<boolean> {
      ed25519Only(algorithm);
      const publicRaw = publics.get(key) ?? refuse("an unknown key");
      return ed25519.verify(bytes(signature), bytes(data), publicRaw);
    },
  };
}

// Fills crypto.subtle only when the runtime has none; a real one always wins.
export function installEd25519Subtle(target: { crypto?: { subtle?: unknown } }, random: Random): boolean {
  if (target.crypto?.subtle !== undefined) return false;
  target.crypto ??= {};
  target.crypto.subtle = ed25519Subtle(random);
  return true;
}
