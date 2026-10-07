/**
 * Verification script for Vertical Slice 14 — "NoroFile" (S3 pre-signed URLs).
 *
 * Exercises the pure logic (no DB, no network) so the object-key isolation,
 * filename sanitization, tenant-prefix guard and BYOK config parsing are proven
 * offline:
 *
 *   npm run build -w noroset-backend   # emits dist/ first
 *   node ./scripts/verify-slice-14.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const {
  sanitizeFilename,
  buildObjectKey,
  isTenantScopedKey,
  objectUrl,
  parseTenantS3Config,
  writeTenantS3Config,
  globalS3ConfigFromEnv,
  presignExpiresSeconds,
  maxFileSizeBytes,
  DEFAULT_MAX_FILE_SIZE_BYTES,
  DEFAULT_PRESIGN_EXPIRES_SECONDS,
} = require("../dist/modules/core/norofile-s3.js");
const { NOROFILE_S3_SECRET_KEY } = require("../dist/modules/core/secret-vault.js");
const { normalizeFileMetadata } = require("../dist/modules/core/form-fields.js");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// ---------------------------------------------------------------------------
console.log("Object-key tenant isolation + filename sanitization");
// ---------------------------------------------------------------------------
const TENANT = "11111111-1111-1111-1111-111111111111";
const WORKSPACE = "22222222-2222-2222-2222-222222222222";

check("key is prefixed `tenantId/workspaceId/`", () => {
  const key = buildObjectKey(TENANT, WORKSPACE, "resume.pdf", "abc-123");
  assert.ok(key.startsWith(`${TENANT}/${WORKSPACE}/`));
  assert.ok(key.endsWith("-resume.pdf"));
});

check("path separators are stripped from filenames (no traversal)", () => {
  assert.ok(!sanitizeFilename("../../etc/passwd").includes("/"));
  assert.ok(!sanitizeFilename("..\\..\\win.ini").includes("\\"));
});

check("control characters are removed", () => {
  assert.equal(sanitizeFilename("a\u0000b\u001fc.txt"), "abc.txt");
});

check("tenant-scoped guard accepts own prefix and rejects foreign keys", () => {
  assert.ok(isTenantScopedKey(`${TENANT}/ws/file.pdf`, TENANT));
  assert.ok(!isTenantScopedKey(`00000000-0000-0000-0000-000000000000/ws/file.pdf`, TENANT));
  assert.ok(!isTenantScopedKey(TENANT, TENANT), "bare tenant id is not a valid key");
  assert.ok(!isTenantScopedKey("", TENANT));
});

check("objectUrl is a stable `s3://bucket/key` reference", () => {
  assert.equal(objectUrl("my-bucket", "a/b.pdf"), "s3://my-bucket/a/b.pdf");
});

// ---------------------------------------------------------------------------
console.log("Tolerant BYOK config parser (branding_tokens.norofile)");
// ---------------------------------------------------------------------------
check("parses non-secret fields and drops junk", () => {
  const parsed = parseTenantS3Config({
    endpoint: "https://s3.example.com",
    region: "ir",
    bucket: "org-bucket",
    accessKeyId: "AKIAXYZ",
    forcePathStyle: true,
    s3SecretKey: "should-not-be-here",
  });
  assert.equal(parsed.bucket, "org-bucket");
  assert.equal(parsed.accessKeyId, "AKIAXYZ");
  assert.equal(parsed.forcePathStyle, true);
  assert.equal(parsed.s3SecretKey, undefined, "secret never survives the parser");
});

check("writeTenantS3Config emits JSONB-safe shape with no secret", () => {
  const written = writeTenantS3Config({ bucket: "b", region: "r", accessKeyId: "a" });
  assert.equal(written.bucket, "b");
  assert.equal(written.s3SecretKey, undefined);
  assert.deepEqual(Object.keys(written).sort(), ["accessKeyId", "bucket", "region"]);
});

check("global env config requires bucket + access key + secret", () => {
  assert.equal(globalS3ConfigFromEnv({}), null);
  assert.equal(
    globalS3ConfigFromEnv({ S3_BUCKET: "b", S3_ACCESS_KEY_ID: "a", S3_SECRET_ACCESS_KEY: "s" })
      .bucket,
    "b",
  );
});

check("presign TTL / max size defaults and env overrides", () => {
  assert.equal(presignExpiresSeconds({}), DEFAULT_PRESIGN_EXPIRES_SECONDS);
  assert.equal(presignExpiresSeconds({ S3_PRESIGN_EXPIRES_SECONDS: "300" }), 300);
  assert.equal(maxFileSizeBytes({}), DEFAULT_MAX_FILE_SIZE_BYTES);
  assert.equal(maxFileSizeBytes({ S3_MAX_FILE_SIZE_BYTES: "1000" }), 1000);
});

// ---------------------------------------------------------------------------
console.log("Secret vault namespacing + file metadata normalization");
// ---------------------------------------------------------------------------
check("S3 secret lives under the norofile namespace key", () => {
  assert.equal(NOROFILE_S3_SECRET_KEY, "norofile:s3SecretKey");
});

check("file metadata normalizes into the JSONB envelope", () => {
  const meta = normalizeFileMetadata({
    key: "t/ws/id-name.pdf",
    url: "s3://b/t/ws/id-name.pdf",
    name: "name.pdf",
    size: 1024,
    mimeType: "application/pdf",
  });
  assert.deepEqual(meta, {
    key: "t/ws/id-name.pdf",
    url: "s3://b/t/ws/id-name.pdf",
    name: "name.pdf",
    size: 1024,
    mimeType: "application/pdf",
  });
});

check("legacy string file values are preserved (backward compatible)", () => {
  assert.equal(normalizeFileMetadata("old-name.pdf"), "old-name.pdf");
  assert.equal(normalizeFileMetadata("  spaced.pdf  "), "spaced.pdf");
});

check("garbage file values degrade safely", () => {
  assert.equal(normalizeFileMetadata(12345), "");
  assert.equal(normalizeFileMetadata(null), "");
});

console.log(`\nSlice 14 verification passed: ${passed} checks.`);
