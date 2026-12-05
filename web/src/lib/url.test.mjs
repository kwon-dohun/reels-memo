import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMediaUrl } from "./url.ts";

test("normalizes Instagram reel, post, and share URLs", () => {
  assert.deepEqual(
    normalizeMediaUrl("https://www.instagram.com/reel/Df1FRQtSiAt/?igsh=abc123"),
    {
      canonicalUrl: "https://www.instagram.com/reel/Df1FRQtSiAt",
      platform: "instagram",
    }
  );

  assert.deepEqual(
    normalizeMediaUrl("https://instagram.com/p/Dfabj-dTCOR/"),
    {
      canonicalUrl: "https://www.instagram.com/p/Dfabj-dTCOR",
      platform: "instagram",
    }
  );

  assert.deepEqual(
    normalizeMediaUrl("https://www.instagram.com/share/_3T3sImVC"),
    {
      canonicalUrl: "https://www.instagram.com/share/_3T3sImVC",
      platform: "instagram",
    }
  );
});

test("extracts only the first URL when multiple URLs are glued together", () => {
  assert.deepEqual(
    normalizeMediaUrl(
      "https://www.instagram.com/share/_2U8nByZhhttps://www.instagram.com/share/_2U8nByZh"
    ),
    {
      canonicalUrl: "https://www.instagram.com/share/_2U8nByZh",
      platform: "instagram",
    }
  );
});

test("normalizes YouTube Shorts and watch URLs", () => {
  assert.deepEqual(
    normalizeMediaUrl("https://www.youtube.com/shorts/abc123XYZ?si=track"),
    {
      canonicalUrl: "https://www.youtube.com/shorts/abc123XYZ",
      platform: "youtube",
    }
  );

  assert.deepEqual(normalizeMediaUrl("https://youtu.be/dQw4w9WgXcQ?t=10"), {
    canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    platform: "youtube",
  });
});

test("blocks non-Instagram/YouTube URLs and SSRF targets", () => {
  for (const bad of [
    "http://169.254.169.254/latest/meta-data/",
    "http://127.0.0.1:7860/health",
    "http://localhost:3000/api/ingest",
    "https://example.com/video.mp4",
    "ftp://instagram.com/reel/abc",
    "not a url",
  ]) {
    assert.throws(() => normalizeMediaUrl(bad));
  }
});
