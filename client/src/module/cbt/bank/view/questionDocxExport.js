/* eslint-disable no-useless-escape */
import katex from "katex";
import katexStyles from "katex/dist/katex.min.css?inline";
import htmlToDocxBrowserUrl from "@turbodocx/html-to-docx/dist/html-to-docx.browser.js?url";

const QUESTION_TYPE_META = {
  1: { label: "PG Tunggal" },
  2: { label: "PG Multi" },
  3: { label: "Essay Uraian" },
  4: { label: "Essay Singkat" },
  5: { label: "Benar / Salah" },
  6: { label: "Mencocokkan" },
};

const BLOOM_LEVEL_META = {
  1: { short: "C1", label: "Remembering" },
  2: { short: "C2", label: "Understanding" },
  3: { short: "C3", label: "Applying" },
  4: { short: "C4", label: "Analyzing" },
  5: { short: "C5", label: "Evaluating" },
  6: { short: "C6", label: "Creating" },
};

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const QL_FORMULA_REGEX =
  /<span([^>]*)class=["']([^"']*\bql-formula\b[^"']*)["']([^>]*)data-value=["']([^"']+)["']([^>]*)>[\s\S]*?<\/span>/gi;

const INLINE_FORMULA_REGEX = /\$([^$]+)\$/g;
const BLOCK_FORMULA_REGEX = /\$\$([\s\S]+?)\$\$/g;

const MATH_TEXT_PATTERN =
  /\\[a-zA-Z]+|[\^_=]|[+\-*/]|[(){}\[\]]|\d+\s*(?:x|×|÷|\/|\+|\-|\*|=)\s*\d+/;

const NON_MATH_LETTER_PATTERN = /[A-Za-z]{2,}/;

let htmlToDocxLoaderPromise;
let mathJaxLoaderPromise;
const intrinsicImageSizeCache = new Map();
const DEFAULT_MAX_IMAGE_WIDTH = 640;

const looksLikeStandaloneMath = (text = "") => {
  const trimmed = String(text).replace(/\u00a0/g, " ").trim();
  if (!trimmed) return false;
  if (!MATH_TEXT_PATTERN.test(trimmed)) return false;
  if (NON_MATH_LETTER_PATTERN.test(trimmed) && !trimmed.includes("\\")) {
    return false;
  }

  const normalized = trimmed.replace(/\s+/g, "");
  return /^[0-9A-Za-z\\^_=+\-*/().,{}[\]|<>:%×÷]+$/.test(normalized);
};

const hasHtmlMarkup = (value = "") => /<\/?[a-z][\s\S]*>/i.test(String(value));

const normalizeRawContentToHtml = (value) => {
  if (typeof value !== "string" || !value) return "";

  const normalizedValue = value.replace(/\r\n/g, "\n");
  if (hasHtmlMarkup(normalizedValue)) {
    return normalizedValue;
  }

  return escapeHtml(normalizedValue).replace(/\n/g, "<br />");
};

const prepareHtmlContent = (value) => {
  const normalizedInput = normalizeRawContentToHtml(value);
  if (!normalizedInput) return "";

  const normalizedFormulaSpans = normalizedInput.replace(
    QL_FORMULA_REGEX,
    (_, beforeClass, classValue, betweenAttrs, formula, afterAttrs) =>
      `<span${beforeClass}class="${classValue}"${betweenAttrs}data-value="${formula}"${afterAttrs}></span>`,
  );

  if (normalizedFormulaSpans.includes("ql-formula")) {
    return normalizedFormulaSpans;
  }

  return normalizedFormulaSpans
    .replace(
      BLOCK_FORMULA_REGEX,
      (_, formula) =>
        `<p><span class="ql-formula" data-value="${formula.trim()}"></span></p>`,
    )
    .replace(
      INLINE_FORMULA_REGEX,
      (_, formula) => `<span class="ql-formula" data-value="${formula}"></span>`,
    );
};

const toBrowserBuffer = (bytes) => {
  const buffer = new Uint8Array(bytes);

  buffer.toString = (encoding = "utf8") => {
    const normalizedEncoding = String(encoding).toLowerCase();

    if (normalizedEncoding === "base64") {
      return bytesToBase64(buffer);
    }

    if (normalizedEncoding === "hex") {
      return [...buffer]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    }

    if (
      normalizedEncoding === "binary" ||
      normalizedEncoding === "latin1" ||
      normalizedEncoding === "ascii"
    ) {
      return bytesToBinaryString(buffer);
    }

    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder().decode(buffer);
    }

    return decodeURIComponent(escape(bytesToBinaryString(buffer)));
  };

  return buffer;
};

const bytesToBinaryString = (bytes) => {
  const chunks = [];
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    chunks.push(
      String.fromCharCode(...bytes.subarray(index, index + chunkSize)),
    );
  }

  return chunks.join("");
};

const bytesToBase64 = (bytes) => btoa(bytesToBinaryString(bytes));

const base64ToBytes = (value) => {
  const normalizedValue = String(value)
    .replace(/^data:[^,]*,/i, "")
    .replace(/\s/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const paddedValue = normalizedValue.padEnd(
    Math.ceil(normalizedValue.length / 4) * 4,
    "=",
  );
  const binary = atob(paddedValue);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
};

const hexToBytes = (value) => {
  const normalizedValue = String(value).replace(/\s/g, "");
  const bytes = new Uint8Array(Math.floor(normalizedValue.length / 2));

  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(
      normalizedValue.slice(index * 2, index * 2 + 2),
      16,
    );
  }

  return bytes;
};

const stringToBytes = (value, encoding = "utf8") => {
  const normalizedEncoding = String(encoding).toLowerCase();

  if (normalizedEncoding === "base64") {
    return base64ToBytes(value);
  }

  if (normalizedEncoding === "hex") {
    return hexToBytes(value);
  }

  if (
    normalizedEncoding === "binary" ||
    normalizedEncoding === "latin1" ||
    normalizedEncoding === "ascii"
  ) {
    return Uint8Array.from(String(value), (char) => char.charCodeAt(0) & 255);
  }

  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(String(value));
  }

  return Uint8Array.from(unescape(encodeURIComponent(String(value))), (char) =>
    char.charCodeAt(0),
  );
};

const createBrowserBufferPolyfill = () => {
  const BrowserBuffer = {
    from(data, encoding) {
      if (typeof data === "string") {
        return toBrowserBuffer(stringToBytes(data, encoding));
      }

      if (data instanceof ArrayBuffer) {
        return toBrowserBuffer(data);
      }

      if (ArrayBuffer.isView(data)) {
        return toBrowserBuffer(
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        );
      }

      if (Array.isArray(data) || typeof data?.length === "number") {
        return toBrowserBuffer(data);
      }

      return toBrowserBuffer([]);
    },
    isBuffer(value) {
      return value instanceof Uint8Array;
    },
    alloc(size, fill = 0) {
      const buffer = toBrowserBuffer(new Uint8Array(size));
      buffer.fill(fill);
      return buffer;
    },
    allocUnsafe(size) {
      return toBrowserBuffer(new Uint8Array(size));
    },
    byteLength(data, encoding) {
      return this.from(data, encoding).length;
    },
    concat(items, length) {
      const buffers = items.map((item) => this.from(item));
      const totalLength =
        typeof length === "number"
          ? length
          : buffers.reduce((total, item) => total + item.length, 0);
      const output = this.allocUnsafe(totalLength);
      let offset = 0;

      for (const buffer of buffers) {
        output.set(buffer.subarray(0, totalLength - offset), offset);
        offset += buffer.length;
        if (offset >= totalLength) break;
      }

      return output;
    },
  };

  return BrowserBuffer;
};

const installHtmlToDocxBrowserGlobals = () => {
  if (typeof globalThis.global === "undefined") {
    globalThis.global = globalThis;
  }

  if (typeof globalThis.process === "undefined") {
    globalThis.process = { env: {} };
  }

  if (typeof globalThis.Buffer === "undefined") {
    globalThis.Buffer = createBrowserBufferPolyfill();
  }
};

const loadBrowserScript = (src) =>
  new Promise((resolve, reject) => {
    const existingScript = document.querySelector(
      `script[data-html-to-docx="true"][src="${src}"]`,
    );

    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener("error", reject, { once: true });
      if (existingScript.dataset.loaded === "true") {
        resolve();
      }
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset.htmlToDocx = "true";
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });

const loadMathJax = async () => {
  if (!mathJaxLoaderPromise) {
    mathJaxLoaderPromise = (async () => {
      if (!globalThis.MathJax?.tex2svgPromise) {
        globalThis.MathJax = {
          startup: {
            typeset: false,
          },
          svg: {
            fontCache: "none",
          },
        };

        await loadBrowserScript(
          "https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js",
        );
      }

      if (!globalThis.MathJax?.tex2svgPromise) {
        throw new TypeError("Unable to load MathJax SVG renderer");
      }

      if (globalThis.MathJax.startup?.promise) {
        await globalThis.MathJax.startup.promise;
      }

      return globalThis.MathJax;
    })().catch((error) => {
      mathJaxLoaderPromise = null;
      throw error;
    });
  }

  return mathJaxLoaderPromise;
};

const loadHtmlToDocx = async () => {
  if (!htmlToDocxLoaderPromise) {
    htmlToDocxLoaderPromise = (async () => {
      installHtmlToDocxBrowserGlobals();
      await loadBrowserScript(htmlToDocxBrowserUrl);
      const resolved = resolveHtmlToDocx(globalThis.HTMLToDOCX);

      if (!resolved) {
        console.error("html-to-docx global shape:", {
          globalType: typeof globalThis.HTMLToDOCX,
          globalKeys:
            globalThis.HTMLToDOCX && typeof globalThis.HTMLToDOCX === "object"
              ? Object.keys(globalThis.HTMLToDOCX)
              : [],
        });
        throw new TypeError("Unable to resolve html-to-docx export");
      }

      return resolved;
    })().catch((error) => {
      htmlToDocxLoaderPromise = null;
      throw error;
    });
  }

  return htmlToDocxLoaderPromise;
};

const resolveHtmlToDocx = (moduleExports) => {
  const candidates = [
    moduleExports,
    moduleExports?.default,
    moduleExports?.["module.exports"],
    moduleExports?.HTMLToDOCX,
    moduleExports?.default?.default,
    moduleExports?.default?.["module.exports"],
    moduleExports?.default?.HTMLToDOCX,
  ];

  return candidates.find((candidate) => typeof candidate === "function") || null;
};

const escapeHtml = (value = "") =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const replaceInvalidFileNameCharacters = (value) =>
  [...String(value)]
    .map((char) =>
      char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? " " : char,
    )
    .join("");

const sanitizeFileName = (value = "bank-soal") =>
  replaceInvalidFileNameCharacters(value)
    .replace(/\s+/g, " ")
    .trim()
    .replaceAll(" ", "-")
    .toLowerCase() || "bank-soal";

const toAbsoluteUrl = (url) => {
  if (!url) return "";
  if (/^(data:|blob:|https?:)/i.test(url)) return url;
  return new URL(url, window.location.origin).href;
};

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

const fetchAsDataUrl = async (url, imageCache) => {
  const absoluteUrl = toAbsoluteUrl(url);
  if (!absoluteUrl) return "";
  if (imageCache.has(absoluteUrl)) return imageCache.get(absoluteUrl);

  const promise = fetch(absoluteUrl, { credentials: "include" })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.status}`);
      }
      return response.blob();
    })
    .then(blobToDataUrl)
    .catch(() => absoluteUrl);

  imageCache.set(absoluteUrl, promise);
  return promise;
};

const loadImageDimensions = (src) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () =>
      resolve({
        width: image.naturalWidth || image.width || 0,
        height: image.naturalHeight || image.height || 0,
      });
    image.onerror = reject;
    image.src = src;
  });

const getIntrinsicImageSize = async (src) => {
  if (!src) return { width: 0, height: 0 };
  if (intrinsicImageSizeCache.has(src)) {
    return intrinsicImageSizeCache.get(src);
  }

  const promise = loadImageDimensions(src).catch(() => ({ width: 0, height: 0 }));
  intrinsicImageSizeCache.set(src, promise);
  return promise;
};

const parseStyleDeclarations = (style = "") =>
  String(style)
    .split(";")
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .reduce((result, declaration) => {
      const separatorIndex = declaration.indexOf(":");
      if (separatorIndex === -1) return result;
      const property = declaration.slice(0, separatorIndex).trim().toLowerCase();
      const value = declaration.slice(separatorIndex + 1).trim();
      if (!property || !value) return result;
      result[property] = value;
      return result;
    }, {});

const parsePixelValue = (value) => {
  if (value == null) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized || normalized === "auto") return null;
  const matchedValue = normalized.match(/^(-?\d+(?:\.\d+)?)(px)?$/);
  if (!matchedValue) return null;
  const numericValue = Number.parseFloat(matchedValue[1]);
  return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : null;
};

const getImageTargetSize = async (image, dataUrl) => {
  const styles = parseStyleDeclarations(image.getAttribute("style") || "");
  const attrWidth = parsePixelValue(image.getAttribute("width"));
  const attrHeight = parsePixelValue(image.getAttribute("height"));
  const styleWidth = parsePixelValue(styles.width);
  const styleHeight = parsePixelValue(styles.height);
  const intrinsicSize = await getIntrinsicImageSize(dataUrl || image.getAttribute("src"));

  let width = styleWidth ?? attrWidth ?? intrinsicSize.width ?? 0;
  let height = styleHeight ?? attrHeight ?? intrinsicSize.height ?? 0;

  if (!width && height && intrinsicSize.width && intrinsicSize.height) {
    width = (height * intrinsicSize.width) / intrinsicSize.height;
  }

  if (!height && width && intrinsicSize.width && intrinsicSize.height) {
    height = (width * intrinsicSize.height) / intrinsicSize.width;
  }

  if (!width && intrinsicSize.width) {
    width = intrinsicSize.width;
  }

  if (!height && intrinsicSize.height) {
    height = intrinsicSize.height;
  }

  if (width > DEFAULT_MAX_IMAGE_WIDTH && intrinsicSize.width && intrinsicSize.height) {
    const ratio = DEFAULT_MAX_IMAGE_WIDTH / width;
    width = DEFAULT_MAX_IMAGE_WIDTH;
    height = height ? height * ratio : intrinsicSize.height * ratio;
  }

  return {
    width: Math.max(Math.round(width || 0), 0),
    height: Math.max(Math.round(height || 0), 0),
  };
};

const waitForFonts = async () => {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness failures and continue with fallback rendering.
    }
  }
};

const renderFormulaWithMathJax = async (formula) => {
  const mathJax = await loadMathJax();
  const wrapper = await mathJax.tex2svgPromise(formula, { display: false });
  const svg = wrapper?.querySelector?.("svg");

  if (!svg) {
    throw new Error("MathJax SVG output is unavailable");
  }

  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const widthValue =
    Number.parseFloat(svg.getAttribute("width") || "0") * 16 || 0;
  const heightValue =
    Number.parseFloat(svg.getAttribute("height") || "0") * 16 || 0;
  const viewBox = svg.getAttribute("viewBox") || "";
  const [, , vbWidth = widthValue || 8, vbHeight = heightValue || 8] =
    viewBox.split(/\s+/);
  const width = Math.max(Math.ceil(widthValue || Number(vbWidth) || 8), 8);
  const height = Math.max(Math.ceil(heightValue || Number(vbHeight) || 8), 8);
  const svgMarkup = svg.outerHTML.replace(
    "<svg",
    `<svg xmlns="http://www.w3.org/2000/svg" style="background:#ffffff;color:#111827"`,
  );
  const svgBlob = new Blob([svgMarkup], {
    type: "image/svg+xml;charset=utf-8",
  });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = svgUrl;
    });

    const ratio = 2;
    const canvas = document.createElement("canvas");
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Canvas context is unavailable");
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(ratio, ratio);
    context.drawImage(image, 0, 0, width, height);

    return {
      dataUrl: canvas.toDataURL("image/png"),
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
};

const renderFormulaToImage = async (formula, formulaCache) => {
  const key = formula.trim();
  if (!key) return null;
  if (formulaCache.has(key)) return formulaCache.get(key);

  const promise = (async () => {
    try {
      return await renderFormulaWithMathJax(key);
    } catch {
      // Fall through to KaTeX + foreignObject fallback.
    }

    const container = document.createElement("div");
    container.style.position = "fixed";
    container.style.left = "-10000px";
    container.style.top = "0";
    container.style.padding = "6px 8px";
    container.style.background = "#ffffff";
    container.style.color = "#111827";
    container.style.display = "inline-block";
    container.style.fontSize = "18px";
    container.style.lineHeight = "1.4";
    container.innerHTML = katex.renderToString(key, {
      throwOnError: false,
      output: "html",
      displayMode: false,
      strict: "ignore",
    });

    document.body.appendChild(container);
    await waitForFonts();
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const rect = container.getBoundingClientRect();
    const width = Math.max(Math.ceil(rect.width), 8);
    const height = Math.max(Math.ceil(rect.height), 8);
    const renderedHtml = container.innerHTML;
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <foreignObject width="100%" height="100%">
          <div xmlns="http://www.w3.org/1999/xhtml">
            <style>${katexStyles}</style>
            <div style="padding:6px 8px;background:#ffffff;color:#111827;display:inline-block;font-size:18px;line-height:1.4;">
              ${renderedHtml}
            </div>
          </div>
        </foreignObject>
      </svg>
    `;
    const svgBlob = new Blob([svg], {
      type: "image/svg+xml;charset=utf-8",
    });
    const svgUrl = URL.createObjectURL(svgBlob);

    try {
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = svgUrl;
      });

      const ratio = 2;
      const canvas = document.createElement("canvas");
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Canvas context is unavailable");
      }

      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.scale(ratio, ratio);
      context.drawImage(image, 0, 0, width, height);
      return {
        dataUrl: canvas.toDataURL("image/png"),
        width,
        height,
      };
    } finally {
      URL.revokeObjectURL(svgUrl);
      document.body.removeChild(container);
    }
  })().catch(() => null);

  formulaCache.set(key, promise);
  return promise;
};

const replaceEmbeddedMedia = (root) => {
  root.querySelectorAll("audio, video, iframe").forEach((element) => {
    const src = element.getAttribute("src") || "";
    const replacement = document.createElement("p");
    replacement.textContent = src ? `Media: ${toAbsoluteUrl(src)}` : "Media";
    element.replaceWith(replacement);
  });
};

const replaceStandaloneMathTextNodes = (root) => {
  const textNodes = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    textNodes.push(walker.currentNode);
  }

  textNodes.forEach((node) => {
    const parent = node.parentElement;
    if (!parent) return;
    if (parent.closest(".ql-formula, .katex, script, style")) return;

    const textContent = node.textContent || "";
    if (!looksLikeStandaloneMath(textContent)) return;

    const formulaNode = document.createElement("span");
    formulaNode.className = "ql-formula";
    formulaNode.setAttribute("data-value", textContent.trim());
    node.replaceWith(formulaNode);
  });
};

const prepareRichHtml = async (value, imageCache, formulaCache) => {
  if (!value) return "";

  const parser = new DOMParser();
  const documentFragment = parser.parseFromString(
    `<div>${prepareHtmlContent(value)}</div>`,
    "text/html",
  );
  const root = documentFragment.body.firstElementChild;

  if (!root) return "";

  replaceEmbeddedMedia(root);
  replaceStandaloneMathTextNodes(root);

  const candidateElements = root.querySelectorAll("p, li, div, span");
  candidateElements.forEach((element) => {
    if (element.querySelector(".ql-formula, img, audio, video, iframe")) {
      return;
    }

    if (Array.from(element.children).length > 0) return;

    const textContent = element.textContent || "";
    if (!looksLikeStandaloneMath(textContent)) return;

    element.innerHTML = `<span class="ql-formula" data-value="${escapeHtml(textContent.trim())}"></span>`;
  });

  const formulaNodes = [...root.querySelectorAll(".ql-formula[data-value]")];
  for (const node of formulaNodes) {
    const formula = node.getAttribute("data-value") || "";
    const renderedFormula = await renderFormulaToImage(formula, formulaCache);

    if (renderedFormula?.dataUrl) {
      const image = document.createElement("img");
      image.setAttribute("src", renderedFormula.dataUrl);
      image.setAttribute("alt", formula);
      image.setAttribute("title", formula);
      image.setAttribute("data-formula-image", "true");
      image.setAttribute("width", String(renderedFormula.width));
      image.setAttribute("height", String(renderedFormula.height));
      image.setAttribute(
        "style",
        `display:inline-block;vertical-align:middle;width:${renderedFormula.width}px;height:${renderedFormula.height}px;`,
      );
      node.replaceWith(image);
    } else {
      const fallback = document.createElement("span");
      fallback.textContent = formula;
      node.replaceWith(fallback);
    }
  }

  const images = [...root.querySelectorAll("img[src]")];
  for (const image of images) {
    const src = image.getAttribute("src");
    if (!src) continue;

    const dataUrl = await fetchAsDataUrl(src, imageCache);
    if (dataUrl) {
      image.setAttribute("src", dataUrl);
    }

    if (image.getAttribute("data-formula-image") === "true") {
      continue;
    }

    const styles = parseStyleDeclarations(image.getAttribute("style") || "");
    const { width, height } = await getImageTargetSize(image, dataUrl);
    const nextStyleEntries = [
      "display:block",
      "margin:10px 0",
      "object-fit:contain",
    ];

    if (width > 0) {
      image.setAttribute("width", String(width));
      nextStyleEntries.push(`width:${width}px`);
      nextStyleEntries.push(`max-width:${width}px`);
    } else {
      image.removeAttribute("width");
      nextStyleEntries.push("max-width:100%");
    }

    if (height > 0) {
      image.setAttribute("height", String(height));
      nextStyleEntries.push(`height:${height}px`);
    } else {
      image.removeAttribute("height");
      nextStyleEntries.push("height:auto");
    }

    if (styles.float) {
      nextStyleEntries.push(`float:${styles.float}`);
    }

    image.setAttribute("style", nextStyleEntries.join(";"));
  }

  return root.innerHTML;
};

const DOCX_TABLE_ATTRS =
  'border="1" cellpadding="6" cellspacing="0" style="width:100%;border-collapse:collapse;"';

const buildMetaLine = (question) => {
  const typeMeta = QUESTION_TYPE_META[question.q_type] || { label: "Unknown" };
  const bloomMeta = BLOOM_LEVEL_META[question.bloom_level];
  const bloomText = bloomMeta
    ? `${bloomMeta.short} ${bloomMeta.label}`
    : "Belum Diatur";

  return `
    <p class="meta-line">
      <strong>Tipe:</strong> ${escapeHtml(typeMeta.label)}
      &nbsp;&nbsp;|&nbsp;&nbsp;
      <strong>Bloom:</strong> ${escapeHtml(bloomText)}
      &nbsp;&nbsp;|&nbsp;&nbsp;
      <strong>Poin:</strong> ${escapeHtml(question.score_point || 0)}
    </p>
  `;
};

const buildRubricHtml = (question) => {
  if (question.q_type !== 3) return "";

  const rubricItems = Array.isArray(question.preparedRubric)
    ? question.preparedRubric
    : [];

  if (!rubricItems.length) {
    return `<p class="muted">Rubric penilaian belum tersedia.</p>`;
  }

  const rows = rubricItems
    .map(
      (item, index) => `
        <tr>
          <td>${index + 1}</td>
          <td>${item.criteria_name || "-"}</td>
          <td>${item.criteria_description || "-"}</td>
          <td>${escapeHtml(item.max_score || 0)}</td>
        </tr>
      `,
    )
    .join("");

  return `
    <p><strong>Rubric Penilaian:</strong></p>
    <table class="plain-table rubric-table" ${DOCX_TABLE_ATTRS}>
      <thead>
        <tr>
          <th>No</th>
          <th>Aspek</th>
          <th>Deskripsi</th>
          <th>Poin</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
};

const buildOptionsHtml = (question, preparedOptions) => {
  if (!preparedOptions.length) {
    return `<p class="muted">Tidak ada opsi jawaban.</p>`;
  }

  if (question.q_type === 6) {
    const rows = preparedOptions
      .map(
        (option, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${option.label || "-"}</td>
            <td>${option.content || "-"}</td>
          </tr>
        `,
      )
      .join("");

    return `
      <p><strong>Opsi:</strong></p>
      <table class="plain-table" ${DOCX_TABLE_ATTRS}>
        <thead>
          <tr>
            <th>No</th>
            <th>Premis</th>
            <th>Pasangan Jawaban</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  const items = preparedOptions
    .map((option, index) => {
      const marker =
        question.q_type === 4
          ? `${index + 1}.`
          : `${String.fromCharCode(65 + index)}.`;

      return `
        <tr>
          <td class="option-marker-cell"><strong>${marker}</strong></td>
          <td class="option-content-cell">${option.content || "-"}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <p><strong>Opsi:</strong></p>
    <table class="plain-table options-table" ${DOCX_TABLE_ATTRS}>
      <tbody>${items}</tbody>
    </table>
  `;
};

const buildInlineAnswerEntries = (entries) =>
  entries
    .map(({ marker, content }) => `<strong>${marker}</strong> ${content || "-"}`)
    .join("&nbsp;&nbsp;&nbsp;");

const buildAnswerKeyHtml = (question, preparedOptions) => {
  if (question.q_type === 3) {
    return `<p class="answer-key"><strong>Kunci Jawaban:</strong> Penilaian manual</p>`;
  }

  if (question.q_type === 6) {
    if (!preparedOptions.length) {
      return `<p class="answer-key"><strong>Kunci Jawaban:</strong> Tidak tersedia</p>`;
    }

    const rows = preparedOptions
      .map(
        (option, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${option.label || "-"}</td>
            <td>${option.content || "-"}</td>
          </tr>
        `,
      )
      .join("");

    return `
      <p><strong>Kunci Jawaban:</strong></p>
      <table class="plain-table" ${DOCX_TABLE_ATTRS}>
        <thead>
          <tr>
            <th>No</th>
            <th>Premis</th>
            <th>Pasangan Jawaban</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  const correctOptions = preparedOptions.filter(
    (_, index) => question.options?.[index]?.is_correct,
  );

  // Benar/Salah: semua pernyataan bisa berkunci "Salah", jadi tidak butuh opsi benar.
  if (!correctOptions.length && question.q_type !== 5) {
    return `<p class="answer-key"><strong>Kunci Jawaban:</strong> Tidak tersedia</p>`;
  }

  if (question.q_type === 5) {
    const rows = preparedOptions
      .map((option, index) => {
        const marker = `${String.fromCharCode(65 + index)}.`;
        const status = question.options?.[index]?.is_correct ? "Benar" : "Salah";

        return `
          <tr>
            <td class="option-marker-cell"><strong>${marker}</strong></td>
            <td>${option.content || "-"}</td>
            <td><strong>${status}</strong></td>
          </tr>
        `;
      })
      .join("");

    return `
      <p><strong>Kunci Jawaban:</strong></p>
      <table class="plain-table" ${DOCX_TABLE_ATTRS}>
        <thead>
          <tr>
            <th>Opsi</th>
            <th>Pernyataan</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  if (question.q_type === 4) {
    const entries = correctOptions.map((option, index) => ({
      marker: `${index + 1}.`,
      content: option.content,
    }));

    return `
      <p class="answer-key">
        <strong>Kunci Jawaban:</strong>
        ${buildInlineAnswerEntries(entries)}
      </p>
    `;
  }

  const entries = correctOptions.map((option) => {
    const actualIndex = preparedOptions.indexOf(option);
    return {
      marker: `${String.fromCharCode(65 + actualIndex)}.`,
      content: option.content,
    };
  });

  return `
    <p class="answer-key">
      <strong>Kunci Jawaban:</strong>
      ${buildInlineAnswerEntries(entries)}
    </p>
  `;
};

const buildDocumentHtml = ({ bankName, generatedAt, questions }) => {
  const sections = questions
    .map(
      (question, index) => `
        <section class="question-section">
          <p class="question-title"><strong>Soal ${index + 1}</strong></p>
          ${buildMetaLine(question)}
          ${
            question.preparedStimulus
              ? `<div class="question-content"><p><strong>${escapeHtml(
                  question.group_title || "Bacaan",
                )}${
                  question.group_order
                    ? ` · bagian ${escapeHtml(question.group_order)}`
                    : ""
                }</strong></p>${question.preparedStimulus}</div>`
              : ""
          }
          <div class="question-content">${question.preparedContent || ""}</div>
          ${buildOptionsHtml(question, question.preparedOptions || [])}
          ${buildRubricHtml(question)}
          ${buildAnswerKeyHtml(question, question.preparedOptions || [])}
        </section>
      `,
    )
    .join('<hr class="question-separator" />');

  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtml(bankName)}</title>
        <style>
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #0f172a;
            font-size: 12pt;
            line-height: 1.5;
            margin: 0;
          }
          h1 {
            margin: 0 0 8px;
            color: #0f172a;
            font-size: 18pt;
          }
          p {
            margin: 0 0 8px;
          }
          img {
            vertical-align: middle;
          }
          .document-header {
            margin-bottom: 20px;
          }
          .document-subtitle {
            color: #475569;
            margin: 0 0 4px;
          }
          .question-section {
            margin: 0 0 4px;
          }
          .question-title {
            margin: 0 0 4px;
            font-size: 13pt;
          }
          .meta-line {
            color: #475569;
            font-size: 10pt;
            margin: 0 0 10px;
          }
          .question-content {
            margin: 0 0 12px;
          }
          .plain-table {
            width: 100%;
            border-collapse: collapse;
            margin: 0 0 12px;
          }
          .plain-table th,
          .plain-table td {
            padding: 6px 8px;
            vertical-align: top;
            text-align: left;
            border: 1px solid #94a3b8;
          }
          .plain-table th {
            background: #f1f5f9;
            font-weight: 700;
          }
          .plain-table td:first-child,
          .plain-table th:first-child {
            width: 48px;
          }
          .options-table .option-marker-cell {
            width: 48px;
            white-space: nowrap;
            text-align: center;
          }
          .answer-key {
            margin: 8px 0 0;
          }
          .muted {
            color: #64748b;
          }
          .question-separator {
            border: none;
            border-top: 1px solid #cbd5e1;
            margin: 16px 0;
          }
        </style>
      </head>
      <body>
        <div class="document-header">
          <h1>Bank Soal ${escapeHtml(bankName)}</h1>
          <p class="document-subtitle">Jumlah soal: ${questions.length}</p>
          <p class="document-subtitle">Dibuat pada: ${escapeHtml(generatedAt)}</p>
        </div>
        ${sections || '<p class="muted">Belum ada soal untuk diexport.</p>'}
      </body>
    </html>
  `;
};

const triggerDownload = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportQuestionsToDocx = async ({ bankName, questions }) => {
  const imageCache = new Map();
  const formulaCache = new Map();

  const preparedQuestions = await Promise.all(
    questions.map(async (question) => {
      const preparedContent = await prepareRichHtml(
        question.content,
        imageCache,
        formulaCache,
      );
      const preparedStimulus = await prepareRichHtml(
        question.group_stimulus,
        imageCache,
        formulaCache,
      );
      const preparedOptions = await Promise.all(
        (question.options || []).map(async (option) => ({
          ...option,
          content: await prepareRichHtml(option.content, imageCache, formulaCache),
          label: await prepareRichHtml(option.label, imageCache, formulaCache),
        })),
      );
      const preparedRubric = await Promise.all(
        (question.rubric || []).map(async (item) => ({
          ...item,
          criteria_name: escapeHtml(item.criteria_name || ""),
          criteria_description: await prepareRichHtml(
            item.criteria_description,
            imageCache,
            formulaCache,
          ),
        })),
      );

      return {
        ...question,
        preparedContent,
        preparedStimulus,
        preparedOptions,
        preparedRubric,
      };
    }),
  );

  const html = buildDocumentHtml({
    bankName: bankName?.replaceAll("-", " ") || "Bank Soal",
    generatedAt: new Date().toLocaleString("id-ID"),
    questions: preparedQuestions,
  });

  const htmlToDocx = await loadHtmlToDocx();
  const result = await htmlToDocx(html, null, {
    title: bankName?.replaceAll("-", " ") || "Bank Soal",
    creator: "Educore",
    table: {
      row: {
        cantSplit: true,
      },
    },
    footer: false,
    pageNumber: true,
  });

  const blob =
    result instanceof Blob ? result : new Blob([result], { type: DOCX_MIME });
  const fileName = `${sanitizeFileName(bankName || "bank-soal")}.docx`;
  triggerDownload(blob, fileName);
};
