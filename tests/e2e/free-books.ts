// Free books on the site, under its real security headers: Project Gutenberg searched, a book opened in the reader and
// put on your shelf as reading, and Standard Ebooks' newest releases listed. The site's Worker is stood in for here
// (its /books route has its own tests: tests/unit/proxy.test.ts); what's checked is the page's side.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import ENV from "./env.ts";
import { zipSync, strToU8 } from "fflate";
import { chromium } from "playwright";
import { setup } from "./mocks.ts";
import { ok, evaluator, listen } from "./helpers.ts";

const DIST = ENV.SITE;
if (!fs.existsSync(path.join(DIST, "index.html"))) {
    console.log("skip  needs the site's test build (pnpm build:e2e)");
    process.exit(0);
}
const CSP = (/Content-Security-Policy:\s*(.+)/.exec(fs.readFileSync(path.join(DIST, "_headers"), "utf8")) || [])[1];
const TYPES: Record<string, string> = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff2": "font/woff2",
    ".webmanifest": "application/manifest+json",
    ".json": "application/json",
};
const XH = (body: string) =>
    `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body>${body}</body></html>`;
const EPUB = zipSync({
    mimetype: strToU8("application/epub+zip"),
    "META-INF/container.xml": strToU8(
        '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'
    ),
    "OEBPS/content.opf": strToU8(
        '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="c1" href="one.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>'
    ),
    "OEBPS/one.xhtml": strToU8(XH('<p id="t">Miss Brooke had that kind of beauty.</p>')),
});
const FEED = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Middlemarch</title><author><name>George Eliot</name></author>
<link href="/ebooks/george-eliot/middlemarch/downloads/george-eliot_middlemarch.epub" rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip"/></entry></feed>`;
const asked: string[] = [];
const srv = http.createServer((req, res) => {
    const u = new URL(req.url!, "http://x");
    if (u.pathname.startsWith("/api/books/")) {
        asked.push(u.pathname + u.search);
        if (u.pathname === "/api/books/gutenberg") {
            res.writeHead(200, { "content-type": "application/json" });
            return res.end(
                JSON.stringify({
                    results: [
                        {
                            id: 145,
                            title: "Middlemarch",
                            authors: [{ name: "Eliot, George" }],
                            formats: { "application/epub+zip": "x" },
                        },
                    ],
                })
            );
        }
        if (u.pathname === "/api/books/standard") {
            res.writeHead(200, { "content-type": "application/atom+xml" });
            return res.end(FEED);
        }
        res.writeHead(200, { "content-type": "application/epub+zip" });
        return res.end(Buffer.from(EPUB));
    }
    let p = decodeURIComponent(u.pathname);
    if (p === "/") p = "/index.html";
    const f = path.join(DIST, p);
    if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
        res.writeHead(404);
        return res.end();
    }
    res.writeHead(200, {
        "content-type": TYPES[path.extname(f)] || "application/octet-stream",
        ...(p.endsWith(".html") && CSP ? { "content-security-policy": CSP } : {}),
    });
    res.end(fs.readFileSync(f));
});
(async () => {
    const base = `http://127.0.0.1:${await listen(srv)}`;
    const b = await chromium.launch(ENV.launch),
        c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    await setup(c);
    const p = await c.newPage(),
        errs: string[] = [];
    p.on("pageerror", e => errs.push(e.message));
    p.on("console", m => m.type() === "error" && /Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const ev = evaluator(p);
    await p.goto(base + "/");
    await p.waitForFunction(() => window.__ulTest?.booted);
    await p.fill("#wl-name", "T");
    await p.click('[data-act="welcome-done"]');
    await ev(() => {
        __ulTest.meta.settings.autoFetch = false;
        __ulTest.auto.paused = true;
        __ulTest.ui.page = "read";
        __ulTest.render();
    });
    await p.waitForTimeout(400);
    await p.click("details.freebooks > summary");
    await p.fill("#fb-q", "middlemarch");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".fbrow", { timeout: 8000 });
    ok(
        "Project Gutenberg is searched through the site, and its books listed",
        asked.some(a => a.startsWith("/api/books/gutenberg?q=middlemarch")) &&
            /Middlemarch/.test(await ev(() => document.querySelector(".fbrow")!.textContent || "")),
        asked.join(" ")
    );
    await p.click(".fbrow");
    await p
        .waitForFunction(() => !!document.querySelector("#reader") && __ulTest.RD.chapters?.length, null, {
            timeout: 10000,
        })
        .catch(() => {});
    const opened = await ev(() => {
        const it = [...__ulTest.items.values()].find(x => x.title === "Middlemarch");
        return {
            reader: !!__ulTest.RD.chapters?.length,
            item: !!it,
            status: it?.status,
            creator: it?.creator,
            gutenberg: it?.ext?.gutenberg,
        };
    });
    ok("the book opens in the reader", opened.reader, JSON.stringify(opened));
    ok(
        "…and goes on your shelf as a book you're reading, by its author, with Gutenberg's number",
        opened.item && opened.status === "active" && opened.creator === "George Eliot" && opened.gutenberg === 145,
        JSON.stringify(opened)
    );
    ok("…its file asked for through the site", asked.includes("/api/books/gutenberg/145.epub"));
    await p.keyboard.press("Escape");
    await p.waitForTimeout(300);
    await p.click('.fbsrc button:has-text("Standard Ebooks")');
    await p.waitForSelector(".fbrow", { timeout: 8000 });
    ok(
        "Standard Ebooks' new releases are listed",
        /George Eliot/.test(await ev(() => document.querySelector(".fbrow")!.textContent || ""))
    );
    ok("nothing broke the site's security rules, no page errors", !errs.length, errs.join(" | "));
    await b.close();
    srv.close();
})();
