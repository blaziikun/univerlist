// @vitest-environment happy-dom
// Watch & read's outside data, read as someone else's: Gutendex's search and Standard Ebooks' feed become free books
// only when they are what a book should be (watch-read/freebooks.ts), TMDB's "where to watch" keeps one region's
// services and nothing that isn't one (sources/where-to-watch.ts), and Continue lists only what you've begun, the one
// touched last first (watch-read/stage.ts).
import { describe, expect, it, vi } from "vitest";
import { gutenbergBooks, standardBooks } from "../../src/features/watch-read/freebooks";
import { servicesIn } from "../../src/features/sources/where-to-watch";
import { begun, lastTouched } from "../../src/features/watch-read/stage";
import type { Entry } from "../../src/features/core/model";

vi.mock("../../src/features/sources/box-art", async real => ({
    ...(await real()),
    itunesJSON: () => Promise.reject(new Error("offline")),
}));

describe("free books", () => {
    it("takes Gutenberg books that have an EPUB, with their author as people say it", () => {
        const books = gutenbergBooks({
            results: [
                {
                    id: 145,
                    title: "Middlemarch",
                    authors: [{ name: "Eliot, George" }],
                    formats: {
                        "application/epub+zip": "x",
                        "image/jpeg": "https://www.gutenberg.org/cache/epub/145/pg145.cover.medium.jpg",
                    },
                },
                { id: 9, title: "Audio only", authors: [], formats: { "audio/mpeg": "x" } },
                { id: "x", title: "Bad id", formats: { "application/epub+zip": "x" } },
                {
                    id: 3,
                    title: "Elsewhere",
                    formats: { "application/epub+zip": "x", "image/jpeg": "https://evil.example/a.jpg" },
                },
            ],
        });
        expect(books.map(b => [b.title, b.author, b.ref])).toEqual([
            ["Middlemarch", "George Eliot", "145"],
            ["Elsewhere", "", "3"],
        ]);
        expect(books[0].file).toMatch(/\/api\/books\/gutenberg\/145\.epub$/);
        expect(books[1].cover).toBe("");
        expect(gutenbergBooks("nonsense")).toEqual([]);
    });

    it("takes Standard Ebooks' releases with a download of their own, and nothing pointing elsewhere", () => {
        const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/">
            <entry><title>Middlemarch</title><author><name>George Eliot</name></author><dc:issued>1871-12-01</dc:issued>
                <link href="/ebooks/george-eliot/middlemarch/downloads/george-eliot_middlemarch.epub" rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip"/>
                <link href="/ebooks/george-eliot/middlemarch/downloads/george-eliot_middlemarch.kepub.epub" rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip"/>
                <link href="/images/covers/middlemarch-cover.jpg" rel="http://opds-spec.org/image/thumbnail" type="image/jpeg"/></entry>
            <entry><title>Somewhere else</title><link href="https://evil.example/ebooks/a/b/downloads/x.epub" rel="http://opds-spec.org/acquisition" type="application/epub+zip"/></entry>
        </feed>`;
        const books = standardBooks(xml);
        expect(books).toHaveLength(1);
        expect(books[0]).toMatchObject({
            title: "Middlemarch",
            author: "George Eliot",
            year: 1871,
            ref: "/ebooks/george-eliot/middlemarch/downloads/george-eliot_middlemarch.epub",
            cover: "https://standardebooks.org/images/covers/middlemarch-cover.jpg",
        });
        expect(standardBooks("<not xml")).toEqual([]);
    });
});

describe("where to watch", () => {
    it("keeps your region's services, in TMDB's order, and only TMDB's own page as the link", () => {
        const w = servicesIn(
            {
                results: {
                    GB: {
                        link: "https://www.themoviedb.org/movie/496243-parasite/watch?locale=GB",
                        flatrate: [
                            { provider_name: "Prime Video", logo_path: "/p.jpg", display_priority: 3 },
                            { provider_name: "Netflix", logo_path: "/n.jpg", display_priority: 1 },
                        ],
                        rent: [{ provider_name: "Apple TV", logo_path: "javascript:alert(1)" }],
                    },
                    US: { flatrate: [{ provider_name: "Hulu" }] },
                },
            },
            "GB"
        );
        expect(w?.stream.map(s => s.name)).toEqual(["Netflix", "Prime Video"]);
        expect(w?.stream[0].logo).toBe("https://image.tmdb.org/t/p/w92/n.jpg");
        expect(w?.rent[0].logo).toBe("");
        expect(w?.link).toMatch(/^https:\/\/www\.themoviedb\.org\//);
        expect(servicesIn({ results: { GB: { link: "https://evil.example" } } }, "GB")).toBeNull();
        expect(servicesIn(null, "GB")).toBeNull();
    });
});

describe("Continue", () => {
    const e = (o: Partial<Entry>): Entry => ({ id: "x", title: "T", medium: "anime", status: "active", ...o }) as Entry;
    it("counts as begun only what has something logged or a place kept in the player", () => {
        expect(begun(e({ prog: 0 }), {})).toBe(false);
        expect(begun(e({ prog: 3 }), {})).toBe(true);
        expect(begun(e({ id: "show", prog: 0 }), { "show:0:1": 120 })).toBe(true);
        expect(begun(e({ prog: 0, log: [{ date: "2026-11-01" }] }), {})).toBe(true);
        expect(begun(e({ medium: "film", prog: 0 }), {})).toBe(true);
    });
    it("puts the one touched last first: a session, a change, or AniList's own update", () => {
        const a = e({ lastAt: "2026-11-01T10:00:00Z" }),
            b = e({ lastAt: "2026-10-01T10:00:00Z", log: [{ date: "2026-11-20T10:00:00Z" }] }),
            c = e({ alUpdated: Date.parse("2026-11-25T10:00:00Z") / 1000 });
        expect([a, b, c].sort((x, y) => lastTouched(y) - lastTouched(x))).toEqual([c, b, a]);
    });
});
