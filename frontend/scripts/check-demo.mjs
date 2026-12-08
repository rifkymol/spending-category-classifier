// Checks the built static demo in out/ (`npm run build:demo`, then scripts/demo-csp.mjs).
// Fails (exit 1) if:
//   - any built file mentions an API origin: the default 127.0.0.1:8000 / localhost:8000, or the
//     NEXT_PUBLIC_API_URL value when one is set;
//   - any built file contains the corrections database's name ("scc-labels") or indexedDB: the demo
//     build must not include lib/labelsStore.ts (next.config.ts swaps in labelsStore.demo.ts);
//   - any built JS or HTML holds an http(s) origin other than ALLOWED_ORIGINS (so every fetch
//     goes to this same site);
//   - an HTML page lacks the CSP meta tag before its first script, the policy differs from
//     demo-csp.mjs's, or an inline script's SHA-256 hash is not listed in it;
//   - the demo fixtures hold a run of 10+ digits other than the known synthetic ones (an account,
//     card or phone number would be one), or a fixture is missing.
// Then prints the total size of out/.
// Plain node, no dependencies. Run from frontend/: node scripts/check-demo.mjs [out]
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const out = resolve(process.argv[2] ?? "out");
const BASE = "/spending-category-classifier";
const REPO_URL = "https://github.com/rifkymol/spending-category-classifier";

// Absolute URLs the build may contain, none of them fetched:
const ALLOWED_ORIGINS = new Map([
  // The banner's link to the repository, and core-js's license comment.
  ["https://github.com", (url) => url === REPO_URL || url.startsWith("https://github.com/zloirock/core-js")],
  ["http://www.w3.org", () => true], // XML namespaces (SVG, XHTML, MathML) used by React and Recharts
  // Links inside library error messages: React, Next, Redux Toolkit and Immer (used by Recharts).
  ["https://react.dev", (url) => url.startsWith("https://react.dev/errors/")],
  ["https://nextjs.org", (url) => url.startsWith("https://nextjs.org/docs/")],
  ["https://redux.js.org", (url) => url.startsWith("https://redux.js.org/Errors")],
  ["https://redux-toolkit.js.org", (url) => url.startsWith("https://redux-toolkit.js.org/Errors")],
  ["https://bit.ly", (url) => url === "https://bit.ly/3cXEKWf"],
]);
// A host with no dot ("http://n" as a base for `new URL`, core-js's `new URL("https://a")`
// feature tests) is not an internet origin; localhost is caught by the API origin check above.
const dotless = (origin) => /^https?:\/\/[^./:]+(:\d+)?$/.test(origin) && !/\/\/localhost\b/.test(origin);

// The synthetic reference numbers in data/sample_transactions.csv and backend/tests/bca_fixture.py.
const SYNTHETIC_DIGITS = new Set([
  "1234567890",
  "2309011234",
  "936000000000000001",
  "936000000000000002",
  "936000000000000003",
  "936000000000000004",
]);
const FIXTURES = ["sample-csv", "sample-pdf"].flatMap((s) => [
  `${s}.en.json`,
  `${s}.id.json`,
  `${s}.report.csv`,
  ...["en", "id"].flatMap((l) => [`${s}.report.${l}.xlsx`, `${s}.report.${l}.pdf`]),
]);

const problems = [];
const fail = (msg) => problems.push(msg);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

let files;
try {
  files = [...walk(out)];
} catch {
  console.error(`check-demo: ${out} not found; run npm run build:demo first`);
  process.exit(1);
}
const rel = (path) => relative(out, path).split("\\").join("/");
const isText = (path) => /\.(html|js|mjs|css|txt|json|rsc)$/.test(path);
const isCode = (path) => /\.(html|js|mjs|txt|rsc)$/.test(path);

// ---- API origins and the corrections database -------------------------------------
const apiNeedles = ["127.0.0.1:8000", "localhost:8000"];
const custom = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
if (custom) apiNeedles.push(custom.replace(/^https?:\/\//, ""));
let textFiles = 0;
for (const path of files.filter(isText)) {
  textFiles++;
  const text = readFileSync(path, "utf8");
  for (const needle of apiNeedles) if (text.includes(needle)) fail(`${rel(path)}: contains the API origin ${needle}`);
  if (text.includes("scc-labels")) fail(`${rel(path)}: contains the corrections database name "scc-labels"`);
  if (/indexedDB/i.test(text)) fail(`${rel(path)}: mentions indexedDB`);
}

// ---- absolute URLs in code ----------------------------------------------------------
const urlsSeen = new Map();
for (const path of files.filter(isCode)) {
  const text = readFileSync(path, "utf8");
  for (const m of text.matchAll(/https?:\/\/[^\s"'`<>()\\,;{}[\]]*/g)) {
    const url = m[0].replace(/[.:]+$/, "");
    let origin;
    try {
      origin = new URL(url).origin;
    } catch {
      origin = url;
    }
    const allowed = ALLOWED_ORIGINS.get(origin);
    // A bare scheme ("https://" built up in code) has no host and goes nowhere by itself.
    if (url === "http://" || url === "https://") continue;
    if (dotless(origin)) continue;
    if (!allowed || !allowed(url)) fail(`${rel(path)}: absolute URL ${url} is not allowed`);
    urlsSeen.set(origin, (urlsSeen.get(origin) ?? 0) + 1);
  }
}

// ---- CSP meta on every page -----------------------------------------------------------
const sha256 = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
const EXPECTED = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
];
const pages = files.filter((p) => p.endsWith(".html"));
if (pages.length === 0) fail("no HTML pages in out/");
let hashed = 0;
for (const path of pages) {
  const html = readFileSync(path, "utf8");
  const metas = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/gi)];
  if (metas.length !== 1) {
    fail(`${rel(path)}: expected one CSP meta tag, found ${metas.length}`);
    continue;
  }
  const meta = metas[0];
  const firstScript = html.indexOf("<script");
  if (firstScript !== -1 && firstScript < meta.index) fail(`${rel(path)}: a script comes before the CSP meta tag`);
  if (meta.index > html.indexOf("</head>") || meta.index < html.indexOf("<head")) fail(`${rel(path)}: CSP meta is not in <head>`);
  if (!/<meta name="referrer" content="no-referrer">/.test(html)) fail(`${rel(path)}: no referrer meta tag`);

  const directives = meta[1].split(";").map((d) => d.trim());
  for (const d of EXPECTED) if (!directives.includes(d)) fail(`${rel(path)}: CSP lacks "${d}"`);
  const scriptSrc = directives.find((d) => d.startsWith("script-src "));
  const sources = scriptSrc ? scriptSrc.split(/\s+/).slice(1) : [];
  if (!sources.includes("'self'")) fail(`${rel(path)}: script-src lacks 'self'`);
  for (const s of sources) {
    if (s !== "'self'" && !/^'sha256-[A-Za-z0-9+/]+=*'$/.test(s)) fail(`${rel(path)}: script-src allows ${s}`);
  }
  if (directives.length !== EXPECTED.length + 1) fail(`${rel(path)}: CSP has unexpected directives`);

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) {
      const src = /\bsrc\s*=\s*"([^"]*)"/i.exec(m[1])?.[1] ?? "";
      if (!src.startsWith(`${BASE}/`)) fail(`${rel(path)}: script src ${src} is not on this site`);
      continue;
    }
    hashed++;
    if (!sources.includes(sha256(m[2]))) fail(`${rel(path)}: inline script ${m[2].slice(0, 40)}… is not in script-src`);
  }
  if (/\son[a-z]+\s*=/i.test(html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, ""))) {
    fail(`${rel(path)}: has an inline event handler attribute (blocked by the CSP)`);
  }
}
const index = files.find((p) => rel(p) === "index.html");
if (!index) fail("out/index.html is missing");
else if (!readFileSync(index, "utf8").includes(REPO_URL)) fail("index.html has no demo banner link");

// ---- fixtures: synthetic only ---------------------------------------------------------
for (const name of FIXTURES) {
  if (!files.some((p) => rel(p) === `demo/${name}`)) fail(`demo/${name} is missing`);
}
const digitRuns = new Set();
for (const path of files.filter((p) => rel(p).startsWith("demo/") && /\.(json|csv)$/.test(p))) {
  for (const m of readFileSync(path, "utf8").matchAll(/\d{10,}/g)) {
    digitRuns.add(m[0]);
    if (!SYNTHETIC_DIGITS.has(m[0])) fail(`${rel(path)}: ${m[0].length}-digit run is not a known synthetic number`);
  }
}

// ---- size -----------------------------------------------------------------------------
const bytes = files.reduce((sum, p) => sum + statSync(p).size, 0);

if (problems.length) {
  console.error(`check-demo failed:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `check-demo: OK. ${pages.length} pages with a hash CSP (${hashed} inline scripts), ${textFiles} text files ` +
    `free of API origins and the corrections database; absolute URLs only to ` +
    `${[...urlsSeen].map(([o, n]) => `${o} (${n})`).join(", ") || "none"}; ` +
    `fixtures synthetic (${digitRuns.size} known 10+ digit numbers).`,
);
console.log(`check-demo: out/ is ${(bytes / 1024).toFixed(0)} KiB in ${files.length} files.`);
