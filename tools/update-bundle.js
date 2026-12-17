#!/usr/bin/env node
"use strict";
/*
 * Local signed update-bundle builder for Hotel Desk Offline.
 * The private key must stay outside the ZIP/APK and outside any public repo.
 *
 * Examples:
 *   node tools/update-bundle.js init-key \
 *     --private ../private/update-signing-key.json \
 *     --config content/js/update-config.js
 *   node tools/update-bundle.js build \
 *     --source content --version 1.20.1 --min-embedded 1.20.0 \
 *     --private ../private/update-signing-key.json \
 *     --out ../update-channel --notes "תיקוני באגים"
 */
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ALLOWED_FILES = [
  "style.css",
  "js/engine.js",
  "js/chat.js",
  "js/model.js",
  "js/backup.js",
  "js/store.js",
  "js/app.js",
];

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) out[a.slice(2)] = argv[++i];
    else out._.push(a);
  }
  return out;
}
function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return (
    "{" +
    Object.keys(value)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
      .join(",") +
    "}"
  );
}
function sha256(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}
function assertVersion(v, name) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v || ""))
    throw new Error(name + " must be x.y.z");
}
function readPrivate(file) {
  const jwk = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!jwk.d || !jwk.x || !jwk.y) throw new Error("private key file is incomplete");
  return jwk;
}
function writePrivate(file, jwk) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(jwk, null, 2) + "\n", { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}
function updateConfig(file, jwk) {
  let text = fs.readFileSync(file, "utf8");
  text = text
    .replace(/(\n\s*)x:\s*"[^"]*"/, '$1x: "' + jwk.x + '"')
    .replace(/(\n\s*)y:\s*"[^"]*"/, '$1y: "' + jwk.y + '"');
  fs.writeFileSync(file, text);
}
function initKey(opts) {
  if (!opts.private || !opts.config)
    throw new Error("init-key requires --private and --config");
  let jwk;
  if (fs.existsSync(opts.private)) {
    jwk = readPrivate(opts.private);
    fs.chmodSync(opts.private, 0o600);
    console.log("Using existing private key:", opts.private);
  } else {
    const { privateKey } = crypto.generateKeyPairSync("ec", {
      namedCurve: "P-256",
    });
    jwk = privateKey.export({ format: "jwk" });
    jwk.createdAt = new Date().toISOString();
    jwk.purpose = "Hotel Desk Offline update signing";
    writePrivate(opts.private, jwk);
    console.log("Created private key:", opts.private);
    console.log("BACK UP THIS FILE SECURELY. Losing it means remote updates cannot be signed for installed apps.");
  }
  updateConfig(opts.config, jwk);
  console.log("Updated public key in:", opts.config);
}
function build(opts) {
  for (const k of ["source", "version", "private", "out"])
    if (!opts[k]) throw new Error("build requires --" + k);
  assertVersion(opts.version, "version");
  const minEmbedded = opts["min-embedded"] || "1.20.0";
  assertVersion(minEmbedded, "min-embedded");
  const files = {},
    fileSha256 = {};
  for (const rel of ALLOWED_FILES) {
    const full = path.join(opts.source, rel);
    const text = fs.readFileSync(full, "utf8");
    if (!text || Buffer.byteLength(text) > 1000000)
      throw new Error("bad file size: " + rel);
    files[rel] = text;
    fileSha256[rel] = sha256(text);
  }
  const bundle = {
    format: 1,
    appId: "hotel-desk-offline",
    version: opts.version,
    files,
    fileSha256,
  };
  const bundleText = canonical(bundle) + "\n";
  const bundleBytes = Buffer.from(bundleText);
  if (bundleBytes.length > 2500000) throw new Error("bundle too large");
  const bundleRel = "bundles/hotel-desk-" + opts.version + ".json";
  const manifest = {
    format: 1,
    appId: "hotel-desk-offline",
    version: opts.version,
    minEmbeddedVersion: minEmbedded,
    bundleUrl: bundleRel,
    bundleSha256: sha256(bundleBytes),
    bundleSize: bundleBytes.length,
    publishedAt: new Date().toISOString(),
    notes: String(opts.notes || "").slice(0, 500),
  };
  const jwk = readPrivate(opts.private);
  const key = crypto.createPrivateKey({ key: jwk, format: "jwk" });
  manifest.signature = crypto
    .sign("sha256", Buffer.from(canonical(manifest)), {
      key,
      dsaEncoding: "ieee-p1363",
    })
    .toString("base64url");
  fs.mkdirSync(path.join(opts.out, "bundles"), { recursive: true });
  fs.writeFileSync(path.join(opts.out, bundleRel), bundleBytes);
  fs.writeFileSync(
    path.join(opts.out, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log("Bundle:", path.join(opts.out, bundleRel), bundleBytes.length, "bytes");
  console.log("Manifest:", path.join(opts.out, "manifest.json"));
  console.log("SHA-256:", manifest.bundleSha256);
}
function main() {
  const opts = args(process.argv.slice(2));
  if (opts._[0] === "init-key") initKey(opts);
  else if (opts._[0] === "build") build(opts);
  else {
    console.error("Usage: update-bundle.js init-key|build [options]");
    process.exitCode = 2;
  }
}
if (require.main === module) main();
module.exports = { canonical, sha256, ALLOWED_FILES };
