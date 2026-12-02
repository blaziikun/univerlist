// Daily use: what you do most, from where you are.
//  · +1 straight from an in-progress cover, without opening its card
//  · the right-click menu logs progress too, and deletes with an Undo that puts back its lists and Up next
//  · Back closes a card, then goes back a tab; a refresh opens the same tab and card again (the address, core/address.ts)
//  · a long press on a touch screen opens the same menu
//  · the add form shows what an entry needs; the rest folds under More details
import ENV from "./env.ts";
import { chromium } from "playwright";
import { setup } from "./mocks.ts";
import { ok, evaluator } from "./helpers.ts";
(async () => {
    const b = await chromium.launch(ENV.launch),
        c = await b.newContext({ viewport: { width: 1280, height: 860 } });
    await setup(c);
    const p = await c.newPage(),
        errs: string[] = [];
    p.on("pageerror", e => errs.push(e.message));
    const ev = evaluator(p);
    await p.goto(ENV.APP);
    await p.waitForFunction(() => window.__ulTest?.booted);
    await p.fill("#wl-name", "T");
    await p.click('[data-act="welcome-done"]');
    const ids = await ev(() => {
        __ulTest.meta.settings.autoFetch = false;
        if (__ulTest.auto.ctl) __ulTest.auto.ctl.abort();
        __ulTest.auto.paused = true;
        const o = {
            show: __ulTest.addItem({ medium: "anime", title: "Lantern Garden", status: "active", prog: 3, total: 12 }),
            done: __ulTest.addItem({ medium: "anime", title: "Lantern Road", status: "done", rating: 8 }),
        };
        __ulTest.meta.queue = [o.done];
        __ulTest.goTab("library");
        return o;
    });
    const wait = (ms = 250) => p.waitForTimeout(ms);
    await wait(500);
    const prog = () => ev(id => __ulTest.items.get(id)?.prog, ids.show);

    // ── +1 from the cover ──
    const tile = p.locator(`.fo[data-id="${ids.show}"], .card[data-id="${ids.show}"]`).first();
    await tile.hover();
    await p.click(`[data-act="log-add"][data-id="${ids.show}"]`);
    await wait();
    ok("+1 on an in-progress cover logs one more episode", (await prog()) === 4, await prog());
    ok("…without opening its card", !(await ev(() => !!__ulTest.ui.modal)));
    ok("a finished cover has no +1", !(await p.locator(`[data-act="log-add"][data-id="${ids.done}"]`).count()));

    // ── the right-click menu ──
    await tile.click({ button: "right" });
    await wait();
    await p.click(`#ctx [data-act="log-add"][data-id="${ids.show}"]`);
    await wait();
    ok("the right-click menu logs progress", (await prog()) === 5, await prog());
    await p.keyboard.press("Escape");
    await p.locator(`[data-id="${ids.done}"]`).first().click({ button: "right" });
    await wait();
    await p.click('#ctx [data-act="ctx-delete"]');
    await wait();
    ok("Delete in the right-click menu deletes", !(await ev(id => __ulTest.items.has(id), ids.done)));
    await p.click('.toast button:has-text("Undo")');
    await wait();
    ok(
        "…and Undo puts it back, in Up next too",
        await ev(id => __ulTest.items.has(id) && __ulTest.meta.queue.includes(id), ids.done)
    );

    // ── the address ──
    await ev(() => __ulTest.goTab("overview"));
    await wait();
    await ev(() => __ulTest.goTab("library"));
    await wait();
    const libHash = await ev(() => location.hash);
    ok("a tab is in the address", /^#\/universal\/library$/.test(libHash), libHash);
    await p.locator(`[data-id="${ids.show}"]`).first().click();
    await wait(400);
    const cardHash = await ev(() => location.hash);
    ok("an open card is in the address", cardHash === `${libHash}/${ids.show}`, cardHash);
    await p.reload();
    await p.waitForFunction(() => window.__ulTest?.booted);
    await wait(600);
    ok(
        "a refresh opens the same tab and card",
        await ev(
            id => __ulTest.ui.tab === "library" && __ulTest.ui.modal?.kind === "item" && __ulTest.ui.modal.id === id,
            ids.show
        )
    );
    await ev(() => __ulTest.closeModal());
    await wait();
    ok("closing a card opened by a refresh leaves the tab", (await ev(() => location.hash)) === libHash);
    await p.locator(`[data-id="${ids.show}"]`).first().click();
    await wait(400);
    await p.goBack();
    await wait(400);
    ok(
        "Back closes the card and stays on the tab",
        await ev(() => !__ulTest.ui.modal && __ulTest.ui.tab === "library" && __ulTest.ui.page === "profile")
    );
    await p.goBack();
    await wait(400);
    ok("Back again goes to the tab before", (await ev(() => __ulTest.ui.tab)) === "overview");

    // ── the add form ──
    await ev(() =>
        __ulTest.openModal("add", {
            step: "review",
            medium: "book",
            draft: { title: "Paper Lanterns", medium: "book", status: "want", copy: "none" },
            coverData: "",
        })
    );
    await wait(400);
    const form = await ev(() => {
        const more = document.querySelector<HTMLDetailsElement>("#overlay .morefields");
        return { more: !!more, open: !!more?.open, title: !!document.querySelector("#overlay #a-title") };
    });
    ok(
        "adding by hand shows the title first, the rest folded under More details",
        form.title && form.more && !form.open,
        JSON.stringify(form)
    );
    await ev(() => __ulTest.closeModal());
    await b.close();

    // ── a long press on a phone ──
    const b2 = await chromium.launch(ENV.launch),
        c2 = await b2.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await setup(c2);
    const q = await c2.newPage();
    q.on("pageerror", e => errs.push(e.message));
    const ev2 = evaluator(q);
    await q.goto(ENV.APP);
    await q.waitForFunction(() => window.__ulTest?.booted);
    await q.fill("#wl-name", "T");
    await q.click('[data-act="welcome-done"]');
    const sid = await ev2(() => {
        __ulTest.meta.settings.autoFetch = false;
        __ulTest.auto.paused = true;
        const id = __ulTest.addItem({ medium: "anime", title: "Lantern Garden", status: "active", prog: 3, total: 12 });
        __ulTest.goTab("library");
        return id;
    });
    await q.waitForTimeout(500);
    const box = await q.locator(`[data-act="open"][data-id="${sid}"]`).first().boundingBox();
    const x = (box?.x || 0) + 20,
        y = (box?.y || 0) + 20;
    await ev2(
        ([x, y]) => {
            const el = document.elementFromPoint(x, y)!;
            el.dispatchEvent(
                new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", clientX: x, clientY: y })
            );
        },
        [x, y] as const
    );
    await q.waitForTimeout(700);
    const shown = await ev2(() => {
        const m = document.querySelector<HTMLElement>("#ctx");
        return !!m && !m.hidden && !!m.querySelector('[data-act="ctx-delete"]');
    });
    ok("a long press on a cover opens its menu", shown);
    await b2.close();

    ok("no page errors", !errs.length, errs.join(" | "));
})();
