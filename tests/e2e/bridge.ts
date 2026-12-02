// The Pathagoras bridge, end to end, on the site as Cloudflare serves it (wrangler dev: public/_headers). A stand-in
// for Pathagoras at its real address (the browser is given the page, nothing is fetched) opens /bridge in a window and
// offers books and changes, as Pathagoras does. Checked: /bridge alone keeps its opener; the window lists only changes
// to Learning books (a delete aimed at another book by its own id is dropped); with a deletion listed, Not now has
// the focus and Escape declines; allowed, statuses move on, a book is added with its dates, the rating and the
// deletion are made (out of Up next too), every other book is untouched, and the Learning books go back.
// The service worker stays on, as in every visitor's browser: it must leave /bridge?from=pathagoras to the network, or
// the page comes from its cache with the app's own opener policy and the link to Pathagoras is cut.
// Needs the site's test build: pnpm build:e2e (pnpm test:e2e makes it; skips without it).
import fs from "node:fs";
import path from "node:path";
import ENV from "./env.ts";
import { chromium, type Page } from "playwright";
import { setup } from "./mocks.ts";
import { startSyncServer, until } from "./sync-server.ts";
import { ok, evaluator } from "./helpers.ts";
if (!fs.existsSync(path.join(ENV.SITE, "bridge.html"))) {
    console.log("skip  needs the site's test build (pnpm build:e2e)");
    process.exit(0);
}
const PATHAGORAS = "https://pathagoras.sayel.dev";

(async () => {
    const srv = await startSyncServer(8796);
    const APP = srv.base;

    // the headers: /bridge alone lets its opener stay, every other page cuts it off
    const coop = async (p: string) => (await fetch(APP + p)).headers.get("cross-origin-opener-policy");
    const [atBridge, atBridgeHtml, atApp] = [
        await coop("/bridge?from=pathagoras"),
        await coop("/bridge.html"),
        await coop("/"),
    ];
    ok(
        "/bridge keeps its opener (unsafe-none); the app's own page doesn't (same-origin)",
        atBridge === "unsafe-none" &&
            atApp === "same-origin" &&
            (atBridgeHtml === null || atBridgeHtml === "unsafe-none"),
        `${atBridge} · ${atBridgeHtml} · ${atApp}`
    );

    const b = await chromium.launch(ENV.launch),
        c = await b.newContext();
    await setup(c);
    // the stand-in Pathagoras: given to the browser at Pathagoras's own address, so its messages come from there
    await c.route(PATHAGORAS + "/**", r =>
        r.fulfill({
            contentType: "text/html",
            body: `<!doctype html><title>Pathagoras</title><button id="go">Sync</button><script>
                window.got = [];
                addEventListener("message", e => { if (e.origin === ${JSON.stringify(APP)}) got.push(e.data); });
                document.getElementById("go").onclick = () => {
                    window.w = window.open(${JSON.stringify(APP)} + "/bridge?from=pathagoras", "ul", "width=480,height=640");
                };
            </script>`,
        })
    );
    const errs: string[] = [];
    const p = await c.newPage();
    p.on("pageerror", e => errs.push(e.message));
    const ev = evaluator(p);
    await p.goto(APP + "/");
    await p.waitForTimeout(1200);
    await p.fill("#wl-name", "T");
    await p.click('[data-act="welcome-done"]');
    // a library: three Learning books and one that isn't, which Pathagoras will try to delete by its id
    const ids = await ev(() => {
        const add = (title: string, creator: string, status: string, tags: string[]) =>
            __ulTest.addItem({ title, creator, medium: "book", kind: "Novel", status, tags } as never);
        const spivak = add("Calculus", "Michael Spivak", "want", ["Learning"]),
            tao = add("Analysis I", "Terence Tao", "active", ["Learning"]),
            rudin = add("Principles of Mathematical Analysis", "Walter Rudin", "done", ["Learning"]),
            dune = add("Dune", "Frank Herbert", "active", []);
        __ulTest.meta.queue = [tao, dune];
        __ulTest.markDirty();
        __ulTest.flushSave();
        return { spivak, tao, rudin, dune };
    });
    await p.waitForTimeout(500);

    const pg = await c.newPage();
    pg.on("pageerror", e => errs.push(e.message));
    await pg.goto(PATHAGORAS + "/");
    const offer = {
        kind: "pathagoras-bridge",
        v: 2,
        step: "offer",
        books: [
            { title: "Calculus", creator: "Michael Spivak", status: "active", univerlistId: ids.spivak },
            { title: "Linear Algebra Done Right", creator: "Sheldon Axler", status: "done" },
        ],
        changes: [
            { op: "rate", title: "Calculus", creator: "Spivak", rating: 5 },
            { op: "delete", title: "Analysis I", creator: "Terence Tao" },
            { op: "delete", title: "Anything", creator: "", univerlistId: ids.dune },
            { op: "status", title: "Principles of Mathematical Analysis", creator: "Rudin", status: "active" },
        ],
    };
    /** Sync pressed in the stand-in: the window it opens, once it has said it's ready */
    const open = async (): Promise<Page> => {
        await pg.evaluate(() => ((window as unknown as { got: unknown[] }).got.length = 0));
        const [win] = await Promise.all([c.waitForEvent("page"), pg.click("#go")]);
        win.on("pageerror", e => errs.push(e.message));
        await until(() =>
            pg.evaluate(() =>
                (window as unknown as { got: { step: string; v: number }[] }).got.some(
                    m => m.step === "ready" && m.v === 2
                )
            )
        );
        await pg.evaluate(o => (window as unknown as { w: Window }).w.postMessage(o, o.app), { ...offer, app: APP });
        await win.waitForSelector(".bridge-ask", { timeout: 10000 });
        return win;
    };
    const got = () => pg.evaluate(() => (window as unknown as { got: Record<string, unknown>[] }).got);

    // the first time: read, then declined with Escape
    const w1 = await open();
    const shown = await w1.evaluate(() => ({
        items: [...document.querySelectorAll(".bridge-changes li")].map(li => li.textContent || ""),
        bold: [...document.querySelectorAll(".bridge-changes li.warn")].map(li => li.textContent || ""),
        focused: document.activeElement?.textContent || "",
    }));
    ok(
        "the window lists only changes to Learning books: the delete aimed at Dune by its id isn't there",
        shown.items.length === 3 &&
            !shown.items.some(t => /Dune/.test(t)) &&
            shown.bold.length === 1 &&
            /Analysis I/.test(shown.bold[0]),
        JSON.stringify(shown.items)
    );
    ok(
        "with a deletion listed, Not now has the focus (Enter can't delete)",
        shown.focused === "Not now",
        shown.focused
    );
    // Escape closes the window inside its own keydown, so there's no page left for a keyup: send the keydown alone,
    // and a closed page is the answer, not an error
    await w1.keyboard.down("Escape").catch(e => {
        if (!w1.isClosed()) throw e;
    });
    ok(
        "Escape declines, and tells Pathagoras",
        await until(async () => (await got()).some(m => m.step === "declined")),
        JSON.stringify(await got())
    );
    const untouched = await ev(id => __ulTest.items.get(id)?.status, ids.tao);
    ok("declined: nothing changed", untouched === "active", untouched);

    // the second time: allowed
    const w2 = await open();
    await w2.click(".bridge-ask button.primary");
    ok(
        "allowed: the Learning books go back, with what was added, moved and applied",
        await until(async () => (await got()).some(m => m.step === "books")),
        JSON.stringify(await got()).slice(0, 300)
    );
    const back = (await got()).find(m => m.step === "books") as {
        books: { title: string; status: string; rating?: number }[];
        added: number;
        moved: number;
        applied: number;
    };
    ok(
        "…counted right: 1 added, 1 moved on, 3 applied",
        back && back.added === 1 && back.moved === 1 && back.applied === 3,
        back && `${back.added} ${back.moved} ${back.applied}`
    );
    ok(
        "…and what went back is the Learning books after the changes (Calculus reading, rated 10; no Analysis I; no Dune; no rating for an unrated book)",
        back &&
            back.books.some(x => x.title === "Calculus" && x.status === "active" && x.rating === 10) &&
            !back.books.some(x => x.title === "Analysis I" || x.title === "Dune") &&
            back.books.some(x => x.title === "Principles of Mathematical Analysis" && !("rating" in x)),
        back && JSON.stringify(back.books)
    );
    // the library, as a fresh page sees it once the window has saved and closed
    await until(() => w2.isClosed(), 8000);
    const p2 = await c.newPage();
    await p2.goto(APP + "/");
    await p2.waitForTimeout(1500);
    const after = await evaluator(p2)(i => {
        const all = [...__ulTest.items.values()];
        const axler = all.find(x => x.title === "Linear Algebra Done Right");
        return {
            spivak: __ulTest.items.get(i.spivak)?.status,
            rating: __ulTest.items.get(i.spivak)?.rating,
            tao: __ulTest.items.has(i.tao),
            rudin: __ulTest.items.get(i.rudin)?.status,
            dune: __ulTest.items.get(i.dune)?.status,
            queue: __ulTest.meta.queue,
            axler: axler && {
                status: axler.status,
                tags: axler.tags,
                finished: !!axler.finishedAt,
                started: !!axler.startedAt,
            },
        };
    }, ids);
    ok(
        "in the library: Calculus reading and rated 10, Analysis I deleted (and out of Up next), Rudin back to reading",
        after.spivak === "active" &&
            after.rating === 10 &&
            !after.tao &&
            after.rudin === "active" &&
            !after.queue.includes(ids.tao),
        JSON.stringify(after)
    );
    ok(
        "Dune, not a Learning book, is untouched and still in Up next",
        after.dune === "active" && after.queue.includes(ids.dune)
    );
    ok(
        "Linear Algebra Done Right is added, finished, tagged Learning, with its dates",
        after.axler?.status === "done" &&
            after.axler.tags?.includes("Learning") &&
            after.axler.finished &&
            after.axler.started,
        JSON.stringify(after.axler)
    );

    // the bridge only answers the address it was made for: a page anywhere else that opens it gets nothing
    const other = await c.newPage();
    await c.route("https://elsewhere.example/**", r =>
        r.fulfill({
            contentType: "text/html",
            body: `<!doctype html><button id="go">go</button><script>window.got=[];addEventListener("message",e=>got.push(e.data));document.getElementById("go").onclick=()=>{window.w=window.open(${JSON.stringify(APP)}+"/bridge?from=pathagoras")}</script>`,
        })
    );
    await other.goto("https://elsewhere.example/");
    const [w3] = await Promise.all([c.waitForEvent("page"), other.click("#go")]);
    await w3.waitForTimeout(2500);
    await other.evaluate(o => (window as unknown as { w: Window }).w.postMessage(o, "*"), offer);
    await w3.waitForTimeout(800);
    ok(
        "opened from anywhere else, it says nothing and asks nothing",
        (await other.evaluate(() => (window as unknown as { got: unknown[] }).got.length)) === 0 &&
            !(await w3.$(".bridge-ask")),
        await other.evaluate(() => JSON.stringify((window as unknown as { got: unknown[] }).got))
    );

    ok("no page errors", errs.length === 0, errs.join(" | "));
    await b.close();
    srv.stop();
    process.exit(0);
})();
