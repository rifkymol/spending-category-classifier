// Adds a Content-Security-Policy <meta> tag to every page of the static demo (`npm run build:demo`).
//
// GitHub Pages can't set response headers, and a static page can't have a per-request nonce, so the
// policy allows the page's own inline scripts by their SHA-256 hashes instead: Next's inline
// scripts (the RSC payload, `self.__next_f.push(...)`) and our pre-paint script are fixed text in
// a static export, so each one hashes the same until the next build, which re-runs this script.
// Everything else must come from the same origin: scripts, styles, fonts, images and fetches.
//
// The tag goes right after <meta charset> (which must stay in the first 1024 bytes) and before
// any script. Meta CSP can't set frame-ancestors, report-uri or sandbox; browsers ignore them
// there, so they are left out (PRIVACY.md). A referrer meta tag stands in for Referrer-Policy.
// Re-running is safe: earlier tags are replaced. scripts/check-demo.mjs verifies the result.
// Plain node, no dependencies. Run from frontend/: node scripts/demo-csp.mjs [out]
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const CSP_META = /<meta http-equiv="Content-Security-Policy"[^>]*>/gi;
const REFERRER_META = /<meta name="referrer"[^>]*>/gi;

export function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith(".html")) yield path;
  }
}

/** The text of every inline <script> (one without src), as the browser hashes it. */
export function inlineScripts(html) {
  const scripts = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/\bsrc\s*=/i.test(m[1])) scripts.push(m[2]);
  }
  return scripts;
}

export const sha256 = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

export function buildDemoCsp(hashes) {
  return [
    ["default-src", "'self'"],
    ["script-src", "'self'", ...hashes],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:"],
    ["font-src", "'self'"],
    ["connect-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'none'"],
  ]
    .map((d) => d.join(" "))
    .join("; ");
}

/** The page with its CSP and referrer meta tags (re)written. */
export function withCsp(html) {
  const clean = html.replace(CSP_META, "").replace(REFERRER_META, "");
  const hashes = [...new Set(inlineScripts(clean).map(sha256))];
  const tags =
    `<meta http-equiv="Content-Security-Policy" content="${buildDemoCsp(hashes)}">` +
    `<meta name="referrer" content="no-referrer">`;
  const charset = /<meta charset="?utf-8"?\s*\/?>/i.exec(clean);
  const head = /<head\b[^>]*>/i.exec(clean);
  if (!head) throw new Error("no <head>");
  if (charset && charset.index > head.index) {
    const at = charset.index + charset[0].length;
    const firstScript = clean.indexOf("<script", head.index);
    if (firstScript !== -1 && firstScript < at) throw new Error("a script comes before <meta charset>");
    return clean.slice(0, at) + tags + clean.slice(at);
  }
  const at = head.index + head[0].length;
  return clean.slice(0, at) + tags + clean.slice(at);
}

function main() {
  const out = resolve(process.argv[2] ?? "out");
  let pages = 0;
  let scripts = 0;
  for (const path of htmlFiles(out)) {
    const html = withCsp(readFileSync(path, "utf8"));
    writeFileSync(path, html);
    pages++;
    scripts += inlineScripts(html).length;
    console.log(`  ${relative(out, path)}: ${inlineScripts(html).length} inline scripts hashed`);
  }
  if (pages === 0) {
    console.error(`demo-csp: no HTML pages in ${out}; run npm run build:demo first`);
    process.exit(1);
  }
  console.log(`demo-csp: CSP meta added to ${pages} pages (${scripts} inline scripts hashed)`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
