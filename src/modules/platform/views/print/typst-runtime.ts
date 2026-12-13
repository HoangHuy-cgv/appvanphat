import type { TypstCompiler } from "@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler.mjs";
import type {
  RenderSession,
  TypstRenderer,
} from "@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer.mjs";

import { apiFetch } from "../read-json.ts";
import { isRecord } from "../../model/record.ts";

/** Optional byte overrides allowing Vitest/Node execution without HTTP asset fetches. */
export type TypstRuntimeOverrides = {
  compilerWasmBytes?: Uint8Array | ArrayBuffer | undefined;
  rendererWasmBytes?: Uint8Array | ArrayBuffer | undefined;
  fonts?: Uint8Array[] | undefined;
  logoSvgBytes?: Uint8Array | undefined;
  appendixBytes?: Uint8Array | undefined;
  appendixExt?: string | undefined;
  extraAppendixBytes?: Array<Uint8Array | undefined> | undefined;
  extraAppendixExts?: Array<string | undefined> | undefined;
};

/** Compiled Typst PDF bytes and per-page SVG strings. */
export type CompiledTypstDocument = {
  pdfBytes: Uint8Array;
  svgPages: string[];
};

/** Resolved appendix asset metadata mapped into the Typst virtual shadow filesystem. */
export type TypstAppendixAsset = {
  virtualPath: string;
  pageCount: number;
};

type CompilerModule =
  typeof import("@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler.mjs");
type RendererModule =
  typeof import("@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer.mjs");

type TypstRuntime = {
  compilerMod: CompilerModule;
  rendererMod: RendererModule;
  compiler: TypstCompiler;
  renderer: TypstRenderer;
  logoSvgBytes: Uint8Array;
};

type TypstArtifactResult = {
  hasError?: boolean | undefined;
  result?: Uint8Array | undefined;
  diagnostics?: unknown[] | undefined;
};

const FONT_URLS = [
  "/fonts/be-vietnam-pro-400.ttf",
  "/fonts/be-vietnam-pro-400-italic.ttf",
  "/fonts/be-vietnam-pro-700.ttf",
] as const;

const LOGO_URL = "/brand/logo-vanphat-mark.svg";

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

let runtimePromise: Promise<TypstRuntime> | null = null;
let compileQueue: Promise<void> = Promise.resolve();

function toArrayBuffer(bytes: Uint8Array | ArrayBuffer): ArrayBuffer {
  if (bytes instanceof ArrayBuffer) return bytes;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function fetchAssetBytes(
  url: string,
  label: string,
): Promise<Uint8Array> {
  const response = await apiFetch(url);
  if (!response.ok) {
    throw new Error(
      `Không thể tải tài nguyên ${label} (HTTP ${String(response.status)})`,
    );
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function loadCompilerWasmBuffer(
  override?: Uint8Array | ArrayBuffer,
): Promise<ArrayBuffer> {
  if (override !== undefined) return toArrayBuffer(override);
  const { default: compilerBinUrl } =
    await import("virtual:typst-compiler-wasm-bin");
  const response = await apiFetch(compilerBinUrl);
  if (!response.ok) {
    throw new Error(
      `Không thể tải Typst compiler (HTTP ${String(response.status)})`,
    );
  }
  const rawBytes = new Uint8Array(await response.arrayBuffer());
  const isWasm =
    rawBytes.byteLength >= 4 &&
    rawBytes[0] === 0x00 &&
    rawBytes[1] === 0x61 &&
    rawBytes[2] === 0x73 &&
    rawBytes[3] === 0x6d;
  if (isWasm) return toArrayBuffer(rawBytes);

  const isGzip =
    rawBytes.byteLength >= 2 && rawBytes[0] === 0x1f && rawBytes[1] === 0x8b;
  if (!isGzip) {
    throw new Error("Dữ liệu Typst compiler WASM không hợp lệ");
  }
  if (typeof DecompressionStream !== "function") {
    throw new Error("Trình duyệt không hỗ trợ DecompressionStream('gzip')");
  }
  const sourceStream = new Blob([toArrayBuffer(rawBytes)]).stream();
  const decompressed = sourceStream.pipeThrough(
    new DecompressionStream("gzip"),
  );
  return await new Response(decompressed).arrayBuffer();
}

async function loadRendererWasmBuffer(
  override?: Uint8Array | ArrayBuffer,
): Promise<ArrayBuffer> {
  if (override !== undefined) return toArrayBuffer(override);
  const { default: rendererWasmUrl } =
    await import("@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url");
  const bytes = await fetchAssetBytes(rendererWasmUrl, "Typst renderer");
  return toArrayBuffer(bytes);
}

async function initializeRuntime(
  overrides?: TypstRuntimeOverrides,
): Promise<TypstRuntime> {
  const [
    compilerMod,
    rendererMod,
    compilerWasmBuffer,
    rendererWasmBuffer,
    fonts,
    logoSvgBytes,
  ] = await Promise.all([
    import("@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler.mjs"),
    import("@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer.mjs"),
    loadCompilerWasmBuffer(overrides?.compilerWasmBytes),
    loadRendererWasmBuffer(overrides?.rendererWasmBytes),
    overrides?.fonts !== undefined
      ? Promise.resolve(overrides.fonts)
      : Promise.all(FONT_URLS.map((url) => fetchAssetBytes(url, url))),
    overrides?.logoSvgBytes !== undefined
      ? Promise.resolve(overrides.logoSvgBytes)
      : fetchAssetBytes(LOGO_URL, LOGO_URL),
  ]);

  await Promise.all([
    compilerMod.default({ module_or_path: compilerWasmBuffer }),
    rendererMod.default({ module_or_path: rendererWasmBuffer }),
  ]);

  const compilerBuilder = new compilerMod.TypstCompilerBuilder();
  compilerBuilder.set_dummy_access_model();
  for (const fontBytes of fonts) {
    await compilerBuilder.add_raw_font(fontBytes);
  }
  const compiler = await compilerBuilder.build();

  const rendererBuilder = new rendererMod.TypstRendererBuilder();
  const renderer = await rendererBuilder.build();

  return { compilerMod, rendererMod, compiler, renderer, logoSvgBytes };
}

function getRuntime(overrides?: TypstRuntimeOverrides): Promise<TypstRuntime> {
  if (runtimePromise === null) {
    runtimePromise = initializeRuntime(overrides).catch((error) => {
      runtimePromise = null;
      throw error;
    });
  }
  return runtimePromise;
}

function buildWatermarkSvgBytes(logoSvgBytes: Uint8Array): Uint8Array {
  const raw = textDecoder.decode(logoSvgBytes);
  const withOpacity = raw.replace(/<path\b/g, '<path fill-opacity="0.045"');
  return textEncoder.encode(withOpacity);
}

function inferExtensionFromBytes(bytes: Uint8Array): string | null {
  if (bytes.byteLength >= 4) {
    if (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46
    ) {
      return "pdf";
    }
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      return "png";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      return "jpg";
    }
    if (
      bytes.byteLength >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return "webp";
    }
  }
  return null;
}

function inferAppendixExtension(
  bytes: Uint8Array,
  url?: string,
  contentType?: string,
  explicitExt?: string,
): "png" | "jpg" | "webp" | "pdf" | null {
  const normalizedExplicit = explicitExt?.replace(/^\./, "").toLowerCase();
  if (
    normalizedExplicit === "png" ||
    normalizedExplicit === "webp" ||
    normalizedExplicit === "pdf"
  ) {
    return normalizedExplicit;
  }
  if (normalizedExplicit === "jpg" || normalizedExplicit === "jpeg")
    return "jpg";

  const byMagic = inferExtensionFromBytes(bytes);
  if (
    byMagic === "png" ||
    byMagic === "jpg" ||
    byMagic === "webp" ||
    byMagic === "pdf"
  ) {
    return byMagic;
  }

  const ct = (contentType ?? "").toLowerCase();
  if (ct.includes("pdf")) return "pdf";
  if (ct.includes("png")) return "png";
  if (ct.includes("jpeg") || ct.includes("jpg")) return "jpg";
  if (ct.includes("webp")) return "webp";

  const cleanUrl =
    (url ?? "").split("?")[0]?.split("#")[0]?.toLowerCase() ?? "";
  if (cleanUrl.endsWith(".pdf")) return "pdf";
  if (cleanUrl.endsWith(".png")) return "png";
  if (cleanUrl.endsWith(".jpg") || cleanUrl.endsWith(".jpeg")) return "jpg";
  if (cleanUrl.endsWith(".webp")) return "webp";
  return null;
}

async function transcodeWebpToPng(
  bytes: Uint8Array,
): Promise<Uint8Array | null> {
  if (
    typeof createImageBitmap !== "function" ||
    typeof document === "undefined"
  ) {
    return null;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(
      new Blob([toArrayBuffer(bytes)], { type: "image/webp" }),
    );
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (ctx === null) return null;
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/png"),
    );
    if (pngBlob === null) return null;
    return new Uint8Array(await pngBlob.arrayBuffer());
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

function asArtifact(value: unknown): TypstArtifactResult {
  if (!isRecord(value)) return {};
  return {
    hasError: typeof value.hasError === "boolean" ? value.hasError : undefined,
    result: value.result instanceof Uint8Array ? value.result : undefined,
    diagnostics: Array.isArray(value.diagnostics)
      ? value.diagnostics
      : undefined,
  };
}

function probePdfPageCount(
  compiler: TypstCompiler,
  virtualPath: string,
): number {
  let pageCount = 0;
  for (let page = 1; page <= 10; page += 1) {
    compiler.add_source(
      "/probe.typ",
      `#image("${virtualPath}", page: ${String(page)})`,
    );
    const probeWorld = compiler.snapshot("/", "/probe.typ", []);
    try {
      const artifact = asArtifact(probeWorld.get_artifact(0, 2));
      if (
        artifact.hasError ||
        !(artifact.result instanceof Uint8Array) ||
        artifact.result.length === 0
      ) {
        break;
      }
      pageCount = page;
    } finally {
      probeWorld.free();
    }
  }
  return pageCount;
}

function slotVirtualPath(
  ext: "png" | "jpg" | "webp" | "pdf",
  slot: number,
): string {
  const suffix = slot === 0 ? "" : `-${String(slot + 1)}`;
  return `/appendix${suffix}.${ext}`;
}

async function prepareAppendixAtSlot(
  compiler: TypstCompiler,
  slot: number,
  source: {
    bytes?: Uint8Array | undefined;
    url?: string | undefined;
    contentType?: string | undefined;
    explicitExt?: string | undefined;
  },
): Promise<TypstAppendixAsset | null> {
  let bytes: Uint8Array | undefined = source.bytes;
  let contentType: string | undefined = source.contentType;

  if (bytes === undefined) {
    if (!source.url) return null;
    try {
      const response = await apiFetch(source.url);
      if (!response.ok) return null;
      contentType = response.headers.get("content-type") ?? undefined;
      if (contentType?.toLowerCase().includes("text/html")) return null;
      bytes = new Uint8Array(await response.arrayBuffer());
      if (inferExtensionFromBytes(bytes) === null) return null;
    } catch {
      return null;
    }
  }

  if (bytes.byteLength === 0) return null;
  const ext = inferAppendixExtension(
    bytes,
    source.url,
    contentType,
    source.explicitExt,
  );
  if (ext === null) return null;

  const virtualPath = slotVirtualPath(ext, slot);
  if (ext === "pdf") {
    compiler.map_shadow(virtualPath, bytes);
    const pageCount = probePdfPageCount(compiler, virtualPath);
    if (pageCount === 0) return null;
    return { virtualPath, pageCount };
  }

  if (ext === "webp") {
    const pngBytes = await transcodeWebpToPng(bytes);
    if (pngBytes !== null) {
      const pngPath = slotVirtualPath("png", slot);
      compiler.map_shadow(pngPath, pngBytes);
      return { virtualPath: pngPath, pageCount: 1 };
    }
    compiler.map_shadow(virtualPath, bytes);
    return { virtualPath, pageCount: 1 };
  }

  compiler.map_shadow(virtualPath, bytes);
  return { virtualPath, pageCount: 1 };
}

async function prepareAppendix(
  compiler: TypstCompiler,
  appendixUrl?: string,
  overrides?: TypstRuntimeOverrides,
): Promise<TypstAppendixAsset | null> {
  return prepareAppendixAtSlot(compiler, 0, {
    bytes: overrides?.appendixBytes,
    url: appendixUrl,
    explicitExt: overrides?.appendixExt,
  });
}

function formatDiagnostics(prefix: string, diagnostics?: unknown[]): string {
  if (!diagnostics || diagnostics.length === 0) return prefix;
  const messages = diagnostics.map((item) =>
    typeof item === "string" ? item : JSON.stringify(item),
  );
  return `${prefix}: ${messages.join("; ")}`;
}

type PageDimension = {
  widthPt: number;
  heightPt: number;
};

function readNumberAttr(tag: string, attrName: string): number | null {
  const match = new RegExp(`${attrName}="([0-9.]+)"`).exec(tag);
  if (!match || match[1] === undefined) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function splitViaDomParser(
  rawSvg: string,
  dimensions: PageDimension[],
): string[] | null {
  if (
    typeof DOMParser === "undefined" ||
    typeof XMLSerializer === "undefined"
  ) {
    return null;
  }
  const doc = new DOMParser().parseFromString(rawSvg, "image/svg+xml");
  if (doc.querySelector("parsererror") !== null) return null;
  const root = doc.documentElement;
  if (root.nodeName.toLowerCase() !== "svg") return null;

  const serializer = new XMLSerializer();
  const preambleParts: string[] = [];
  const pageNodes: Element[] = [];
  for (let i = 0; i < root.children.length; i += 1) {
    const child = root.children.item(i);
    if (child === null) continue;
    const tag = child.localName.toLowerCase();
    if (tag === "g" && child.classList.contains("typst-page")) {
      pageNodes.push(child);
    } else if (tag === "style" || tag === "defs") {
      preambleParts.push(serializer.serializeToString(child));
    }
  }

  if (pageNodes.length === 0) return null;
  const preamble = containSelectionOverlayToTextFrame(preambleParts.join(""));

  return pageNodes.map((pageNode, index) => {
    const clonedNode = pageNode.cloneNode(true);
    if (!(clonedNode instanceof Element))
      throw new Error("Không tách được trang xem trước Typst");
    const cloned: Element = clonedNode;
    cloned.setAttribute("transform", "translate(0, 0)");
    const dim = dimensions[index];
    const width =
      Number(cloned.getAttribute("data-page-width")) ||
      Math.ceil(dim?.widthPt ?? 595.28);
    const height =
      Number(cloned.getAttribute("data-page-height")) ||
      Math.ceil(dim?.heightPt ?? 841.89);
    const pageMarkup = serializer.serializeToString(cloned);
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:h5="http://www.w3.org/1999/xhtml" class="typst-doc" viewBox="0 0 ${String(width)} ${String(height)}" width="${String(width)}" height="${String(height)}">${preamble}${pageMarkup}</svg>`;
  });
}

function findMatchingGroupEnd(svg: string, groupStart: number): number {
  let depth = 0;
  let index = groupStart;
  while (index < svg.length) {
    const nextLt = svg.indexOf("<", index);
    if (nextLt === -1) break;
    if (svg.startsWith("</g>", nextLt)) {
      depth -= 1;
      const closeEnd = nextLt + 4;
      if (depth === 0) return closeEnd;
      index = closeEnd;
      continue;
    }
    if (svg.startsWith("<g", nextLt)) {
      const charAfter = svg[nextLt + 2];
      if (
        charAfter === " " ||
        charAfter === ">" ||
        charAfter === "\t" ||
        charAfter === "\n"
      ) {
        let tagEnd = nextLt + 2;
        let quote: string | null = null;
        while (tagEnd < svg.length) {
          const ch = svg[tagEnd];
          if (quote !== null) {
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === ">") {
            break;
          }
          tagEnd += 1;
        }
        const selfClosing = tagEnd > nextLt && svg[tagEnd - 1] === "/";
        if (!selfClosing) depth += 1;
        index = tagEnd + 1;
        continue;
      }
    }
    index = nextLt + 1;
  }
  return svg.length;
}

function splitViaTagScan(
  rawSvg: string,
  dimensions: PageDimension[],
): string[] {
  const svgTagClose = rawSvg.indexOf(">");
  if (svgTagClose === -1) return [];
  const firstPageIdx = rawSvg.indexOf('<g class="typst-page"');
  if (firstPageIdx === -1) return [];

  const preamble = containSelectionOverlayToTextFrame(
    rawSvg.slice(svgTagClose + 1, firstPageIdx),
  );
  const pages: string[] = [];
  let cursor = firstPageIdx;
  let pageIndex = 0;

  while (cursor !== -1 && cursor < rawSvg.length) {
    const groupEnd = findMatchingGroupEnd(rawSvg, cursor);
    const rawGroup = rawSvg.slice(cursor, groupEnd);
    const openEnd = rawGroup.indexOf(">");
    const openTag = openEnd === -1 ? "" : rawGroup.slice(0, openEnd + 1);
    const resetGroup = rawGroup.replace(
      /(<g\b[^>]*?\btransform=")[^"]*(")/,
      "$1translate(0, 0)$2",
    );
    const dim = dimensions[pageIndex];
    const width =
      readNumberAttr(openTag, "data-page-width") ??
      Math.ceil(dim?.widthPt ?? 595.28);
    const height =
      readNumberAttr(openTag, "data-page-height") ??
      Math.ceil(dim?.heightPt ?? 841.89);
    pages.push(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:h5="http://www.w3.org/1999/xhtml" class="typst-doc" viewBox="0 0 ${String(width)} ${String(height)}" width="${String(width)}" height="${String(height)}">${preamble}${resetGroup}</svg>`,
    );
    pageIndex += 1;
    cursor = rawSvg.indexOf('<g class="typst-page"', groupEnd);
  }

  return pages;
}

function containSelectionOverlayToTextFrame(preamble: string): string {
  return preamble
    .replace("position: fixed", "position: absolute")
    .replace("</style>", "foreignObject{position:relative}</style>");
}

/** Split multi-page Typst SVG output into standalone per-page SVG strings. */
export function splitTypstSvgPages(
  rawSvg: string,
  dimensions: PageDimension[],
): string[] {
  const parsed = splitViaDomParser(rawSvg, dimensions);
  if (parsed !== null && parsed.length > 0) return parsed;
  return splitViaTagScan(rawSvg, dimensions);
}

function enqueueCompile<T>(task: () => Promise<T>): Promise<T> {
  const run = compileQueue.then(task, task);
  compileQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Compile a Typst document via the singleton WASM runtime, returning PDF bytes and per-page SVGs. */
export function compileTypstDocument(
  options: {
    buildSource: (
      appendix: TypstAppendixAsset | null,
      extraByUrl?: Map<string, TypstAppendixAsset> | undefined,
    ) => string;
    appendixUrl?: string | undefined;
    extraAppendixUrls?: string[] | undefined;
  },
  overrides?: TypstRuntimeOverrides,
): Promise<CompiledTypstDocument> {
  return enqueueCompile(async () => {
    const runtime = await getRuntime(overrides);
    const { compiler, renderer, rendererMod } = runtime;
    const logoBytes = overrides?.logoSvgBytes ?? runtime.logoSvgBytes;

    compiler.reset_shadow();
    compiler.map_shadow("/logo.svg", logoBytes);
    compiler.map_shadow("/watermark.svg", buildWatermarkSvgBytes(logoBytes));

    const appendix = await prepareAppendix(
      compiler,
      options.appendixUrl,
      overrides,
    );
    const extraByUrl = new Map<string, TypstAppendixAsset>();
    for (const [index, url] of (options.extraAppendixUrls ?? []).entries()) {
      if (extraByUrl.has(url)) continue;
      const asset = await prepareAppendixAtSlot(compiler, index + 1, {
        bytes: overrides?.extraAppendixBytes?.[index],
        url,
        explicitExt: overrides?.extraAppendixExts?.[index],
      });
      if (asset !== null) extraByUrl.set(url, asset);
    }
    const mainSource = options.buildSource(appendix, extraByUrl);
    compiler.add_source("/main.typ", mainSource);

    const world = compiler.snapshot("/", "/main.typ", []);
    let vectorIr: Uint8Array;
    let pdfBytes: Uint8Array;
    try {
      const irArtifact = asArtifact(world.get_artifact(0, 2));
      if (
        irArtifact.hasError ||
        !(irArtifact.result instanceof Uint8Array) ||
        irArtifact.result.length === 0
      ) {
        throw new Error(
          formatDiagnostics(
            "Lỗi biên dịch bản xem trước Typst",
            irArtifact.diagnostics,
          ),
        );
      }
      const pdfArtifact = asArtifact(world.get_artifact(1, 2));
      if (
        pdfArtifact.hasError ||
        !(pdfArtifact.result instanceof Uint8Array) ||
        pdfArtifact.result.length === 0
      ) {
        throw new Error(
          formatDiagnostics("Lỗi xuất PDF Typst", pdfArtifact.diagnostics),
        );
      }
      vectorIr = new Uint8Array(irArtifact.result);
      pdfBytes = new Uint8Array(pdfArtifact.result);
    } finally {
      world.free();
    }

    const sessionOpts = new rendererMod.CreateSessionOptions();
    sessionOpts.format = "vector";
    sessionOpts.artifact_content = vectorIr;
    let session: RenderSession;
    try {
      session = renderer.create_session(sessionOpts);
    } catch (error) {
      sessionOpts.free();
      throw error;
    }

    let svgPages: string[];
    try {
      const pagesInfo = session.pages_info;
      const pageDimensions: PageDimension[] = [];
      try {
        for (let i = 0; i < pagesInfo.page_count; i += 1) {
          const pageInfo = pagesInfo.page(i);
          try {
            pageDimensions.push({
              widthPt: pageInfo.width_pt,
              heightPt: pageInfo.height_pt,
            });
          } finally {
            pageInfo.free();
          }
        }
      } finally {
        pagesInfo.free();
      }
      const rawSvg = renderer.svg_data(session, 7);
      svgPages = splitTypstSvgPages(rawSvg, pageDimensions);
    } finally {
      session.free();
    }

    if (svgPages.length === 0) {
      throw new Error("Không tạo được trang xem trước từ tài liệu Typst");
    }

    return { pdfBytes, svgPages };
  });
}
