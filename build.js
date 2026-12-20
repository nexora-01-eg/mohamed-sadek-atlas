#!/usr/bin/env node
/* ATLAS — static build for GitHub Pages. Zero dependencies.
 *
 * Why this exists: the app used to fetch 22 separate JSON files at runtime,
 * so the published page stayed blank until all of them arrived, and the raw
 * data/ folder was downloadable from the public site.
 *
 * This build writes a self-contained site into docs/ :
 *   - every data file is inlined into the HTML (no network round trips)
 *   - profile.json is filtered down to its public fields before inlining
 *   - the raw data/ folder is never copied, so it is not served publicly
 *
 * Run: node build.js
 */
"use strict";
const fs = require("fs"), path = require("path");

const root = __dirname;
const out = path.join(root, "docs");
const dataDir = path.join(root, "data");

const FILES = ["profile","projects","skills","ideas","journey","operating-system","tensions","future","graveyard","learning","tools","lessons","learning-priority","anti-goals","open-questions","patterns","attention-traps","decisions","open-loops","assets","monthly-snapshots","ar"];

/* Fields of data/profile.json that must not ship in the public build:
   age, exact location, and the drafting notes around the copy. */
const PUBLIC_PROFILE_KEYS = ["displayName","tagline","subline","concept","facts","layers","intersection","centralQuestion"];

const PRIVATE_FACT = /years old|Shebin|Menoufia/i;   /* age + home town: source keeps it, the public build does not */

function publicProfile(p){
  const o = {};
  PUBLIC_PROFILE_KEYS.forEach(k => { if (p[k] !== undefined) o[k] = p[k]; });
  if (Array.isArray(o.facts)) o.facts = o.facts.filter(f => (f.visibility || "public") === "public" && !PRIVATE_FACT.test(f.text || ""));
  return o;
}

function readData(){
  const bundle = {};
  for (const f of FILES){
    const file = path.join(dataDir, f + ".json");
    if (!fs.existsSync(file)) { console.warn("missing " + f + ".json — skipped"); continue; }
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    bundle[f] = (f === "profile") ? publicProfile(raw) : raw;
  }
  return bundle;
}

const SHIM = `<script id="atlas-data">window.__ATLAS_DATA__=__BUNDLE__;</script>
<script>
/* Static build: the data above is inlined, so nothing is fetched over the network.
   The shim keeps app.js unchanged while it asks for data/<file>.json. */
(function(){
  var native = (typeof window.fetch === "function") ? window.fetch.bind(window) : null;
  window.fetch = function(input, init){
    var url = String((input && input.url) || input || "");
    var m = url.match(/(?:^\\.?\\/?|\\/)data\\/([A-Za-z0-9_-]+)\\.json$/);
    if (m && window.__ATLAS_DATA__ && window.__ATLAS_DATA__[m[1]]) {
      return Promise.resolve(new Response(JSON.stringify(window.__ATLAS_DATA__[m[1]]), {
        status: 200, headers: { "Content-Type": "application/json" }
      }));
    }
    if (/data-private\\//.test(url)) return Promise.resolve(new Response("", { status: 404 }));
    return native ? native(input, init) : Promise.reject(new Error("offline"));
  };
})();
</script>`;

function build(){
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "js"), { recursive: true });
  fs.mkdirSync(path.join(out, "css"), { recursive: true });

  const bundle = readData();
  const json = JSON.stringify(bundle).replace(/</g, "\\u003c");

  let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const tag = '<script src="js/app.js"></script>';
  if (!html.includes(tag)) throw new Error("index.html: app.js script tag not found");
  html = html.replace(tag, SHIM.replace("__BUNDLE__", json) + "\n" + tag);
  /* public build: no "private / local only" badge on a link anyone can open */
  html = html.replace("</head>", "<style>#privateBadge{display:none!important}</style>\n</head>");
  fs.writeFileSync(path.join(out, "index.html"), html);

  fs.copyFileSync(path.join(root, "js", "app.js"), path.join(out, "js", "app.js"));
  fs.copyFileSync(path.join(root, "css", "styles.css"), path.join(out, "css", "styles.css"));
  fs.writeFileSync(path.join(out, ".nojekyll"), "");

  const kb = Math.round(fs.statSync(path.join(out, "index.html")).size / 1024);
  console.log("built docs/ — index.html " + kb + " KB, data files inlined: " + Object.keys(bundle).length);
  console.log("profile fields published: " + Object.keys(bundle.profile).join(", "));
  console.log("data/ files NOT copied to docs/: profile.json keeps age + location + draft notes out of the public build");
}

build();
