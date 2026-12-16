import { describe, expect, it } from "vitest";

import {
  BodyTooLargeError,
  inlineDisposition,
  parseDeclaredLength,
  readBoundedBytes,
} from "./uploads.ts";

function bodyRequest(bytes: Uint8Array, contentLength?: string): Request {
  const headers: Record<string, string> = {
    "content-type": "application/octet-stream",
  };
  if (contentLength !== undefined) headers["content-length"] = contentLength;
  return new Request("http://local/upload", {
    method: "POST",
    headers,
    body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
  });
}

function streamRequest(chunks: Uint8Array[], contentLength?: string): Request {
  const headers: Record<string, string> = {
    "content-type": "application/octet-stream",
  };
  if (contentLength !== undefined) headers["content-length"] = contentLength;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const init = { method: "POST", headers, body: stream, duplex: "half" };
  return new Request("http://local/upload", init);
}

describe("readBoundedBytes", () => {
  it("returns short bodies untouched", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await readBoundedBytes(bodyRequest(bytes), 5 * 1024 * 1024)).toEqual(
      bytes,
    );
  });

  it("returns empty bodies as empty", async () => {
    expect(
      await readBoundedBytes(bodyRequest(new Uint8Array([])), 1024),
    ).toEqual(new Uint8Array([]));
  });

  it("throws before buffering the whole stream when bytes exceed the limit", async () => {
    const chunk = new Uint8Array(1024).fill(7);
    const chunks = Array.from({ length: 8 }, () => chunk);
    await expect(
      readBoundedBytes(streamRequest(chunks), 4096),
    ).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("rejects oversize bodies even when content-length is missing", async () => {
    const chunk = new Uint8Array(1024).fill(7);
    const chunks = Array.from({ length: 8 }, () => chunk);
    await expect(
      readBoundedBytes(streamRequest(chunks), 4096),
    ).rejects.toMatchObject({
      name: "BodyTooLargeError",
      maxBytes: 4096,
    });
  });

  it("rejects oversize bodies when content-length is spoofed low", async () => {
    const bytes = new Uint8Array(6000).fill(7);
    await expect(
      readBoundedBytes(bodyRequest(bytes, "12"), 4096),
    ).rejects.toBeInstanceOf(BodyTooLargeError);
  });
});

describe("parseDeclaredLength", () => {
  it("parses a valid declared length", () => {
    expect(parseDeclaredLength(bodyRequest(new Uint8Array([]), "12"))).toBe(12);
  });

  it("returns null when the header is missing, blank, or not a number", () => {
    expect(parseDeclaredLength(bodyRequest(new Uint8Array([])))).toBe(null);
    expect(parseDeclaredLength(bodyRequest(new Uint8Array([]), "many"))).toBe(
      null,
    );
    expect(parseDeclaredLength(bodyRequest(new Uint8Array([]), "-5"))).toBe(
      null,
    );
  });
});

describe("inlineDisposition", () => {
  it("quotes the filename and strips hostile characters", () => {
    expect(inlineDisposition("return-photo-abc.png")).toBe(
      'inline; filename="return-photo-abc.png"',
    );
    expect(inlineDisposition('a"b\\c.png')).toBe(
      'inline; filename="a_b_c.png"',
    );
  });
});
