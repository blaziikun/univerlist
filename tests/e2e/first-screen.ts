// What a first look shows, and what it once got wrong:
//  · the top bar was see-through over a scrolled page: the build kept only -webkit-backdrop-filter, which Chrome and
//    Firefox don't read, so every blur in the app was Safari's alone
//  · "Support UniverList" sat over the page's first screen
//  · a new book's score was doubled as it was saved
//  · the Hub offered "Now playing", which called everything in progress a game
//  · Library health ticked "possible duplicates", which read as having some
import ENV from "./env.ts";
import { chromium } from "playwright";
import { setup } from "./mocks.ts";
import { ok, evaluator } from "./helpers.ts";
(async () => {
    const b = await chromium.launch(ENV.launch),
        c = await b.newContext({ viewport: { width: 1280, height: 800 } });
    await setup(c);
    const p = await c.newPage(),
        errs: string[] = [];
    p.on("pageerror", e => errs.push(e.message));
    const ev = evaluator(p);
    await p.goto(ENV.APP);
    await p.waitForFunction(() => window.__ulTest?.booted);
    await p.fill("#wl-name", "T");
    await p.click('[data-act="welcome-done"]');
    const book = await ev(() => {
        __ulTest.meta.settings.autoFetch = false;
        if (__ulTest.auto.ctl) __ulTest.auto.ctl.abort();
        __ulTest.auto.paused = true;
        for (let i = 0; i < 60; i++)
            __ulTest.addItem({ medium: "anime", title: "Lantern Garden " + i, status: i % 3 ? "done" : "active" });
        const id = __ulTest.addItem({ medium: "book", title: "Paper Lanterns", status: "done", rating: 6 });
        __ulTest.goTab("library");
        return __ulTest.items.get(id)?.rating;
    });
    const wait = (ms = 250) => p.waitForTimeout(ms);
    await wait(400);
    ok("a book added with a score of 6 is saved with 6", book === 6, book);

    // ── the top bar over a scrolled page ──
    await ev(() => scrollTo(0, 600));
    await wait(500);
    const top = await ev(() => {
        const t = document.querySelector("#top")!,
            s = getComputedStyle(t.querySelector(".top")!);
        return { scrolled: t.classList.contains("scrolled"), blur: s.backdropFilter };
    });
    ok(
        "once the page is scrolled the top bar blurs what's under it",
        top.scrolled && /blur\(/.test(top.blur),
        top.blur
    );

    // ── the support link: only at the end of a page ──
    const foot = () =>
        ev(() => {
            const a = document.querySelector<HTMLElement>(".donatefoot");
            return a ? getComputedStyle(a).opacity : "none";
        });
    await ev(() => scrollTo(0, 0));
    await wait(500);
    const atTop = await foot();
    await ev(() => scrollTo(0, 600));
    await wait(500);
    const inMiddle = await foot();
    await ev(() => scrollTo(0, document.documentElement.scrollHeight));
    await wait(500);
    const atEnd = await foot();
    ok(
        "the support link is out of the way at the top and middle of a long page, and there at its end",
        atTop === "0" && inMiddle === "0" && atEnd === "1",
        [atTop, inMiddle, atEnd].join(" ")
    );

    // ── the overview ──
    await ev(() => {
        scrollTo(0, 0);
        __ulTest.goTab("overview");
    });
    await wait(400);
    const health = await ev(() => [...document.querySelectorAll(".hrow.ok")].map(x => x.textContent || ""));
    ok(
        "Library health says what there's none of in words",
        health.some(t => /no possible duplicates/.test(t)) && !health.some(t => /^✓possible/.test(t)),
        health.join(" / ")
    );
    await p.click("text=+ Add a block");
    await wait(300);
    const offered = await ev(() => document.body.innerText);
    ok("the Hub, which leaves games out, doesn't offer Now playing", !/Now playing/.test(offered));
    await p.keyboard.press("Escape");

    ok("no page errors", !errs.length, errs.join(" | "));
    await b.close();
})();
