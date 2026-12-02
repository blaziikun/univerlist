// The app open in two tabs: the older tab never writes its copy of your settings over what the newer one saved, offers
// to bring the changes in, and still saves single items; what background work finds there goes onto the newer copy.
import ENV from "./env.ts";
import { chromium } from "playwright";
import { setup } from "./mocks.ts";
import { ok } from "./helpers.ts";
(async () => {
    const b = await chromium.launch(ENV.launch),
        c = await b.newContext();
    await setup(c);
    const errs: string[] = [],
        open = async () => {
            const p = await c.newPage();
            p.on("pageerror", e => errs.push(e.message));
            await p.goto(ENV.APP);
            await p.waitForTimeout(900);
            return p;
        };
    const A = await open();
    await A.fill("#wl-name", "T");
    await A.click('[data-act="welcome-done"]');
    await A.waitForTimeout(300);
    await A.evaluate(() => __ulTest.flushSave());
    const B = await open();

    // B renames you and saves; A, still open, then changes something of its own
    await B.evaluate(async () => {
        __ulTest.meta.profile.name = "From B";
        __ulTest.markDirty();
        await __ulTest.flushSave();
    });
    await A.waitForTimeout(300);
    ok(
        "the older tab offers to bring the changes in",
        await A.evaluate(() => /another tab/.test(document.body.innerText))
    );
    const id = await A.evaluate(async () => {
        __ulTest.meta.profile.bio = "From A";
        const id = __ulTest.addItem({ medium: "book", title: "Added in A", status: "want" });
        await __ulTest.flushSave();
        return id;
    });

    const C = await open();
    const st = await C.evaluate(
        id => ({
            name: __ulTest.meta.profile.name,
            bio: __ulTest.meta.profile.bio || "",
            item: __ulTest.items.has(id),
        }),
        id
    );
    ok("…and doesn't write its older settings over the newer ones", st.name === "From B", JSON.stringify(st));
    ok("…while what it added is still kept", st.item, JSON.stringify(st));

    // background work in an older tab (a cover or an id found) after a newer tab changed the same items: only what it
    // found is written, onto the newer copy on disk, and an item deleted in the newer tab stays deleted
    const ids = await C.evaluate(async () => {
        const kept = __ulTest.addItem({ medium: "book", title: "Status from the newer tab", status: "want" });
        const gone = __ulTest.addItem({ medium: "book", title: "Deleted in the newer tab", status: "want" });
        await __ulTest.flushSave();
        return { kept, gone };
    });
    // the newer tab's own background lookups for the two settle first
    await C.waitForTimeout(2000);
    await C.evaluate(() => __ulTest.flushSave());
    const older = await open();
    await C.evaluate(async i => {
        __ulTest.patch(i.kept, { status: "done" });
        __ulTest.change("Delete", i.gone, () => null);
        await __ulTest.flushSave();
    }, ids);
    await older.evaluate(async i => {
        __ulTest.quietPatch(i.kept, { ext: { ...__ulTest.items.get(i.kept)?.ext, wikidata: "Q42" } });
        __ulTest.quietPatch(i.gone, { ext: { wikidata: "Q43" } });
        await __ulTest.flushSave();
    }, ids);
    const after = await (await open()).evaluate(
        i => ({
            status: __ulTest.items.get(i.kept)?.status,
            wikidata: __ulTest.items.get(i.kept)?.ext?.wikidata,
            gone: !__ulTest.items.has(i.gone),
        }),
        ids
    );
    ok(
        "an older tab's background find keeps the newer tab's change: status kept, its id added, the deleted item gone",
        after.status === "done" && after.wikidata === "Q42" && after.gone,
        JSON.stringify(after)
    );

    ok("no page errors", !errs.length, errs.slice(0, 3).join(" | "));
    await b.close();
})().catch(e => {
    console.log("FAIL " + e.message.split("\n")[0]);
    process.exit(1);
});
