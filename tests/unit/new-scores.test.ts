// @vitest-environment happy-dom
// A score that arrives now is already out of 10 (core/core.ts NEW_SCORE). Only a book stored by the old Reading Room,
// out of 5, is doubled, and only once. Playing is about games alone (insights/mode-pages.ts), a tab about only what a
// mode leaves out doesn't belong in it (core/shell.ts tabFits), and the Types chart adds up to everything
// (library/statblocks.ts withOther).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addItem, history, items, migrateItem, DEFAULT_MODES } from "../../src/features/core/core";
import { runImport } from "../../src/features/core/events";
import { tabFits } from "../../src/features/core/shell";
import { readImportFile } from "../../src/features/import-export/importers";
import { playingView } from "../../src/features/insights/mode-pages";
import { withOther } from "../../src/features/library/statblocks";

vi.mock("../../src/features/sources/box-art", async real => ({
    ...(await real()),
    itunesJSON: () => Promise.reject(new Error("offline")),
}));

beforeEach(() => {
    document.body.innerHTML = `<div id="app"><header id="top"></header><aside id="side"></aside><main id="main"></main></div><div id="overlay"></div>`;
});
afterEach(() => {
    items.clear();
    history.length = 0;
});

describe("a book's score", () => {
    it("is kept as typed when the book is added", () => {
        const id = addItem({ title: "Dune", medium: "book", rating: 6 });
        expect(items.get(id)?.rating).toBe(6);
    });

    it("comes in from Goodreads as twice its stars, not four times", async () => {
        const p = await readImportFile(
            new File(
                [
                    "Title,Author,Exclusive Shelf,My Rating\nDune,Frank Herbert,read,5\nEmma,Jane Austen,read,3\nUlysses,James Joyce,read,2\n",
                ],
                "goodreads.csv"
            )
        );
        runImport(p);
        const score = (t: string) => [...items.values()].find(b => b.title === t)?.rating;
        expect([score("Dune"), score("Emma"), score("Ulysses")]).toEqual([10, 6, 4]);
    });

    it("is doubled once when it was stored out of 5 by the Reading Room, and never again", () => {
        const once = migrateItem({ title: "Emma", medium: "book", status: "finished", rating: 4 });
        expect(once.rating).toBe(8);
        expect(migrateItem(once).rating).toBe(8);
    });
});

describe("Playing", () => {
    it("counts games only, whatever else is in progress", () => {
        const show = migrateItem({ title: "Frieren", medium: "anime", status: "active", prog: 14, total: 28 }),
            game = migrateItem({ title: "Hades", medium: "game", status: "active", prog: 12, total: 22 }),
            later = migrateItem({ title: "Celeste", medium: "game", status: "want", total: 8 });
        const v = playingView([
            { ...show, id: "a" },
            { ...game, id: "b" },
            { ...later, id: "c" },
        ]);
        expect(v.now.map(b => b.title)).toEqual(["Hades"]);
        expect(v.back).toBe(1);
        expect(v.hrs).toBe(8);
    });

    it("isn't a tab of a mode that leaves games out, and is one of a mode that holds them", () => {
        const hub = DEFAULT_MODES.find(m => m.id === "universal"),
            games = DEFAULT_MODES.find(m => m.id === "games");
        expect(hub && tabFits(hub, "playing")).toBe(false);
        expect(hub && tabFits(hub, "diary")).toBe(true);
        expect(games && tabFits(games, "playing")).toBe(true);
    });
});

describe("the Types chart", () => {
    it("adds up to everything: what the top rows leave out is Other", () => {
        expect(
            withOther(
                [
                    ["Anime", 5],
                    ["Novel", 3],
                ],
                10
            )
        ).toEqual([
            ["Anime", 5],
            ["Novel", 3],
            ["Other", 2],
        ]);
        expect(withOther([["Anime", 5]], 5)).toEqual([["Anime", 5]]);
    });
});
