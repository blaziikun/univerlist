// src/features/watch-read/freebooks.ts
// ─────────────────────────────────────────────────────────────────
//  Free books: public-domain books to read here, from Project Gutenberg and Standard Ebooks
//
//  The one place Read takes books that aren't yours: books nobody owns any more, from two public libraries. Gutenberg
//  is searched through Gutendex; Standard Ebooks offers its newest releases openly (its full catalogue is for its
//  patrons). Neither answers another website's page, so the site's Worker asks for them (worker/proxy.ts, /books), and
//  only for these. Opening one adds it to your library as a book you're reading, and the reader logs it as usual.
//  Only on the site: the one-file build has no Worker to ask.
// ─────────────────────────────────────────────────────────────────

import {
    addItem,
    cleanTitle,
    findExisting,
    isRecord,
    items,
    listOf,
    NEW_SCORE,
    numOf,
    textOf,
    toast,
} from "../core/core";
import { RD, readStart } from "./read";

/** a free book, as the libraries describe it */
export interface FreeBook {
    src: "gutenberg" | "standard";
    title: string;
    author: string;
    year: number | null;
    cover: string;
    /** where its EPUB is fetched from, through the site's Worker */
    file: string;
    /** its number at Project Gutenberg, or its path at Standard Ebooks */
    ref: string;
}
/** whether there's a Worker to ask: the site, not a file opened from disk */
export const freeBooksHere = () => /^https?:$/.test(location.protocol);
const api = (path: string) => `${location.origin}/api/books/${path}`;

/** "Brontë, Charlotte" as people say it */
const personName = (n: string) => {
    const [last, first] = n.split(/,\s*/);
    return first ? `${first} ${last}` : n;
};
/** Gutendex's answer, read as someone else's data: anything that isn't what a book should be is left out */
export function gutenbergBooks(answer: unknown): FreeBook[] {
    if (!isRecord(answer)) return [];
    return listOf(answer.results)
        .filter(isRecord)
        .flatMap((b): FreeBook[] => {
            const id = numOf(b.id),
                title = textOf(b.title).trim(),
                formats = isRecord(b.formats) ? b.formats : {};
            if (!id || !title || !Object.keys(formats).some(k => k.startsWith("application/epub"))) return [];
            const who = listOf(b.authors).filter(isRecord)[0],
                cover = textOf(formats["image/jpeg"]);
            return [
                {
                    src: "gutenberg",
                    title: cleanTitle(title.replace(/\s*\$[a-z]\s*/gi, ": ")),
                    author: who ? personName(textOf(who.name)) : "",
                    year: null,
                    cover: /^https:\/\/www\.gutenberg\.org\//.test(cover) ? cover : "",
                    file: api(`gutenberg/${id}.epub`),
                    ref: String(id),
                },
            ];
        })
        .slice(0, 32);
}
/** Standard Ebooks' New Releases feed (OPDS), read the same way: each book's title, author, cover and EPUB */
export function standardBooks(xml: string): FreeBook[] {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) return [];
    const base = "https://standardebooks.org";
    return [...doc.getElementsByTagName("entry")]
        .flatMap((e): FreeBook[] => {
            const links = [...e.getElementsByTagName("link")],
                epub = links.find(
                    l =>
                        /acquisition/.test(l.getAttribute("rel") || "") &&
                        l.getAttribute("type") === "application/epub+zip" &&
                        !/kepub|advanced/i.test(l.getAttribute("href") || "")
                ),
                img = links.find(l => /opds-spec\.org\/image\/thumbnail/.test(l.getAttribute("rel") || ""));
            let path = "";
            try {
                const u = new URL(epub?.getAttribute("href") || "", base);
                if (u.origin === base) path = u.pathname;
            } catch (_) {}
            const title = e.getElementsByTagName("title")[0]?.textContent?.trim() || "";
            if (!title || !/^\/ebooks\/[a-z0-9-/]+\/downloads\/[a-z0-9_.-]+\.epub$/.test(path)) return [];
            let cover = "";
            try {
                const c = new URL(img?.getAttribute("href") || "", base);
                if (c.origin === base) cover = c.href;
            } catch (_) {}
            const issued = e.getElementsByTagName("dc:issued")[0]?.textContent || "";
            return [
                {
                    src: "standard",
                    title: cleanTitle(title),
                    author:
                        e.getElementsByTagName("author")[0]?.getElementsByTagName("name")[0]?.textContent?.trim() || "",
                    year: /^\d{4}/.test(issued) ? Number(issued.slice(0, 4)) : null,
                    cover,
                    file: api(`standard/file?path=${encodeURIComponent(path)}`),
                    ref: path,
                },
            ];
        })
        .slice(0, 40);
}
export async function searchGutenberg(q: string): Promise<FreeBook[]> {
    const r = await fetch(api(`gutenberg?q=${encodeURIComponent(q.trim().slice(0, 120))}`));
    if (!r.ok) throw new Error("http " + r.status);
    return gutenbergBooks(await r.json());
}
export async function standardNew(): Promise<FreeBook[]> {
    const r = await fetch(api("standard"));
    if (!r.ok) throw new Error("http " + r.status);
    return standardBooks(await r.text());
}
/** reads a free book: it's in your library as one you're reading (found again if it's there already), then opens */
export async function readFree(b: FreeBook) {
    toast("Opening " + b.title + "…");
    let file: File;
    try {
        const r = await fetch(b.file);
        if (!r.ok) throw new Error("http " + r.status);
        file = new File([await r.blob()], b.title.replace(/[\\/:*?"<>|]+/g, " ") + ".epub", {
            type: "application/epub+zip",
        });
    } catch (_) {
        toast("Couldn't fetch that book. Try again in a moment.");
        return;
    }
    const ext = b.src === "gutenberg" ? { gutenberg: Number(b.ref) } : { standardebooks: b.ref };
    let id = findExisting(b.title, b.author, "book", ext);
    if (!id || !items.has(id))
        id = addItem({
            medium: "book",
            kind: "Novel",
            title: b.title,
            creator: b.author,
            year: b.year,
            cover: b.cover || undefined,
            status: "active",
            startedAt: new Date().toISOString(),
            ext,
            ...NEW_SCORE,
        });
    RD.item = id;
    RD.files = [{ file, ch: null }];
    readStart(0);
}
