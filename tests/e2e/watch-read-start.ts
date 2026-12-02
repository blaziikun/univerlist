// Watch & read, opened with nothing set up: where your videos and books come from, in place of an empty page; free
// books on Read; and Continue lists only what you've begun, the one touched last first, with what comes next.
import ENV from "./env.ts";
import { chromium } from "playwright";
import { setup } from "./mocks.ts";
import { ok, evaluator } from "./helpers.ts";
(async () => {
    const b = await chromium.launch(ENV.launch),
        c = await b.newContext({ viewport: { width: 1280, height: 900 } });
    await setup(c);
    const p = await c.newPage(),
        errs: string[] = [];
    p.on("pageerror", e => errs.push(e.message));
    const ev = evaluator(p);
    await p.goto(ENV.APP);
    await p.waitForFunction(() => window.__ulTest?.booted);
    await p.fill("#wl-name", "T");
    await p.click('[data-act="welcome-done"]');
    await ev(() => {
        __ulTest.meta.settings.autoFetch = false;
        if (__ulTest.auto.ctl) __ulTest.auto.ctl.abort();
        __ulTest.auto.paused = true;
        const day = 864e5,
            at = (d: number) => new Date(Date.now() - d * day).toISOString();
        __ulTest.addItem({ medium: "tv", title: "Harbour Lights", status: "active", prog: 2, total: 8, lastAt: at(9) });
        __ulTest.addItem({
            medium: "anime",
            title: "Lantern Garden",
            status: "active",
            prog: 5,
            total: 12,
            lastAt: at(1),
        });
        __ulTest.addItem({
            medium: "anime",
            title: "Never Begun",
            status: "active",
            prog: 0,
            total: 12,
            lastAt: at(0),
        });
        __ulTest.addItem({ medium: "manga", title: "Paper Moons", status: "active", prog: 40, lastAt: at(2) });
    });
    await p.evaluate(() => document.querySelector<HTMLElement>('[data-act="go-stage"]')!.click());
    await p.waitForTimeout(500);
    const watch = await ev(() => ({
        start: document.querySelector(".sstart h3")?.textContent || "",
        cont: [...document.querySelectorAll(".stcont .sli .st")].map(x => x.firstChild?.textContent || ""),
        next: document.querySelector(".stcont .sli .st small")?.textContent || "",
        files: [...document.querySelectorAll(".shead .btn")].map(x => x.textContent),
    }));
    ok(
        "Watch with nothing set up says where videos come from",
        /Where your videos come from/.test(watch.start),
        watch.start
    );
    ok(
        "Continue lists only what you've begun, the one touched last first",
        JSON.stringify(watch.cont) === JSON.stringify(["Lantern Garden", "Harbour Lights"]),
        JSON.stringify(watch.cont)
    );
    ok("…with what comes next", /6 next/.test(watch.next), watch.next);
    ok("the bar says Open files, not Upload", watch.files.includes("Open files"), JSON.stringify(watch.files));

    await p.keyboard.press("]");
    await p.waitForTimeout(500);
    const read = await ev(() => ({
        page: __ulTest.ui.page,
        start: document.querySelector(".sstart h3")?.textContent || "",
        free: !!document.querySelector("details.freebooks"),
        cont: [...document.querySelectorAll(".stcont .sli .st")].map(x => x.firstChild?.textContent || ""),
    }));
    ok(
        "Read says where books come from",
        read.page === "read" && /Where your books come from/.test(read.start),
        read.start
    );
    ok("…and offers free books", read.free);
    ok("…and Continue reading has the manga", read.cont.includes("Paper Moons"), JSON.stringify(read.cont));
    await p.click("details.freebooks > summary");
    await p.waitForTimeout(200);
    ok(
        "opened from a file, free books say they come through the site",
        /through the site/.test(await ev(() => document.querySelector("details.freebooks")!.textContent || ""))
    );
    ok("no page errors", !errs.length, errs.join(" | "));
    await b.close();
})();
