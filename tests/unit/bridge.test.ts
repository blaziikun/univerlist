// The Pathagoras bridge's plan: statuses only move forward, new books are added once, only a real offer is read, and a
// change made in Pathagoras only ever reaches a Learning book.
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { planBridge, planChanges, readOffer, sameTitle } from "../../src/features/bridge/plan";
import type { Item } from "../../src/features/core/model";

const book = (id: string, title: string, creator: string, status: Item["status"]) =>
    ({ id, title, creator, status, medium: "book", tags: ["Learning"] }) as Item & { id: string };

describe("the Pathagoras bridge", () => {
    it("moves statuses forward, never back", () => {
        const here = [
            book("a", "Calculus", "Michael Spivak", "want"),
            book("b", "Principles of Mathematical Analysis", "Walter Rudin", "done"),
        ];
        const plan = planBridge(
            [
                { title: "Calculus", creator: "Michael Spivak", status: "active" },
                { title: "Principles of Mathematical Analysis", creator: "Walter Rudin", status: "active" },
            ],
            here
        );
        expect(plan.moves).toEqual([{ id: "a", status: "active" }]);
        expect(plan.adds).toEqual([]);
    });

    it("adds what isn't here once, and tells same-titled books apart by author", () => {
        const here = [book("a", "Calculus", "James Stewart", "done")];
        const plan = planBridge(
            [
                { title: "Calculus", creator: "Michael Spivak", status: "active" },
                { title: "The Rising Sea: Foundations of Algebraic Geometry", creator: "Ravi Vakil", status: "done" },
                { title: "Rising Sea", creator: "Ravi Vakil", status: "done" },
            ],
            here
        );
        expect(plan.adds.map(a => a.title)).toEqual(["Calculus", "The Rising Sea: Foundations of Algebraic Geometry"]);
        expect(sameTitle("The Rising Sea: Foundations…")).toBe("rising sea");
    });

    it("finds a book by its own id first", () => {
        const plan = planBridge(
            [{ title: "Another title", creator: "", status: "done", univerlistId: "a" }],
            [book("a", "Calculus", "x", "active")]
        );
        expect(plan.moves).toEqual([{ id: "a", status: "done" }]);
    });

    it("reads an offer of protocol 1 or 2, and only that", () => {
        expect(
            readOffer({
                kind: "pathagoras-bridge",
                v: 1,
                step: "offer",
                books: [{ title: "x", status: "done" }, { title: "y", status: "want" }, "junk"],
            })
        ).toEqual({ books: [{ title: "x", creator: "", status: "done" }], changes: [], v: 1 });
        expect(readOffer({ kind: "pathagoras-bridge", v: 3, step: "offer", books: [] })).toBeNull();
        expect(readOffer("nope")).toBeNull();
    });

    it("reads the changes in a protocol 2 offer, dropping anything malformed", () => {
        const read = readOffer({
            kind: "pathagoras-bridge",
            v: 2,
            step: "offer",
            books: [],
            changes: [
                { op: "status", title: "Calculus", creator: "Spivak", status: "active" },
                { op: "rate", title: "Calculus", creator: "Spivak", rating: 9 },
                { op: "rate", title: "Calculus", creator: "Spivak", rating: 4 },
                { op: "untag", title: "Dune", creator: "Herbert", univerlistId: "d" },
                { op: "explode", title: "x" },
                { op: "delete", title: "" },
            ],
        });
        expect(read?.changes.map(change => change.op)).toEqual(["status", "rate", "untag"]);
    });

    it("matches changes to books here, a later change to the same book and kind winning", () => {
        const planned = planChanges(
            [
                { op: "status", title: "Calculus", creator: "Michael Spivak", status: "done" },
                { op: "status", title: "Calculus", creator: "Spivak", status: "active" },
                { op: "delete", title: "Not here", creator: "" },
            ],
            [book("a", "Calculus", "Michael Spivak", "done")],
            "Learning"
        );
        expect(planned).toEqual([{ op: "status", title: "Calculus", creator: "Spivak", status: "active", id: "a" }]);
    });

    it("never changes a book that isn't Learning, by title or by its own id", () => {
        const mine = { ...book("n", "Calculus", "Michael Spivak", "done"), tags: [] as string[] };
        const planned = planChanges(
            [
                { op: "delete", title: "Calculus", creator: "Michael Spivak" },
                { op: "delete", title: "Anything", creator: "", univerlistId: "n" },
                { op: "status", title: "Calculus", creator: "Spivak", status: "want" },
            ],
            [mine],
            "Learning"
        );
        expect(planned).toEqual([]);
    });
});

describe("the bridge's page", () => {
    it("is the app's own page, plus only its noindex lines: a change to index.html has to reach bridge.html too", () => {
        const page = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
        const bridge = page("bridge.html")
            .split("\n")
            .filter(l => !/bridge\.html: the app at the address|<meta name="robots" content="noindex">/.test(l))
            .join("\n");
        expect(bridge).toBe(page("index.html"));
        expect(page("bridge.html")).toContain('<meta name="robots" content="noindex">');
    });
});
