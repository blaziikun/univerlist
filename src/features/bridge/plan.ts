// src/features/bridge/plan.ts
// ─────────────────────────────────────────────────────────────────
//  The Pathagoras bridge, worked out before anything changes: which of your books move on, which are new, and what
//  goes back. Pure, so it's tested on its own (tests/unit/bridge.test.ts); bridge/pathagoras.ts carries it out once
//  you allow it.
//
//  Two kinds of change, kept apart (protocol 2). Offered books merge: a status only ever moves forward
//  (want → active → done), so neither app undoes the other by accident. Changes you made on purpose in Pathagoras
//  (a status, backwards included; a rating; taking a book off Learning; deleting it) are applied as made, each one
//  shown before you allow it, and only ever to a Learning book: Pathagoras never sees the rest of your library, so
//  nothing it sends can reach the rest of it, even a book of the same title.
// ─────────────────────────────────────────────────────────────────

import type { Item, Status } from "../core/model";

/** what Pathagoras offers: a book you're reading or have finished there */
export interface Offered {
    title: string;
    creator: string;
    status: "active" | "done";
    univerlistId?: string;
}

/** what goes back: every Learning book, with your rating out of 10 when there is one */
export interface Sent {
    id: string;
    title: string;
    creator: string;
    status: string;
    rating?: number;
}

/** a change made on purpose in Pathagoras, to one book: found by id, else by title and author */
export type Change = { title: string; creator: string; univerlistId?: string } & (
    | { op: "status"; status: "want" | "active" | "done" }
    | { op: "rate"; rating: number }
    | { op: "untag" }
    | { op: "delete" }
);

/** a change, matched to the book it's for here; changes for books that aren't here are dropped */
export type Planned = Change & { id: string; title: string };

export interface Plan {
    /** books here whose status moves on */
    moves: { id: string; status: Status }[];
    /** books Pathagoras has that aren't here */
    adds: Offered[];
}

/** "The Rising Sea: Foundations…" and "rising sea" are the same title: lower case, no accents, article or subtitle */
export function sameTitle(title: string): string {
    return title
        .normalize("NFKD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .split(":")[0]
        .replace(/[^a-z0-9 ]+/g, " ")
        .replace(/^\s*(the|a|an)\s+/, "")
        .replace(/\s+/g, " ")
        .trim();
}
const surnames = (who: string) =>
    new Set(
        sameTitle(who.replace(/,| and | & /g, "|"))
            .split(/\s+/)
            .filter(w => w.length > 2)
    );

const ORDER: Record<string, number> = { want: 0, paused: 0, dnf: 0, active: 1, redo: 1, done: 2 };

/** a Learning book: tagged Learning (every Academic book got the tag when the Learning Centre left) */
export const isLearning = (it: Pick<Item, "tags" | "medium">, tag: string) =>
    it.medium === "book" && (it.tags || []).includes(tag);

/** your book that an offered one is: by UniverList's own id, else the same title and a shared surname */
function findHere(
    offer: Pick<Offered, "title" | "creator" | "univerlistId">,
    books: (Item & { id: string })[]
): (Item & { id: string }) | undefined {
    if (offer.univerlistId) {
        const byId = books.find(b => b.id === offer.univerlistId);
        if (byId) return byId;
    }
    const title = sameTitle(offer.title),
        theirs = surnames(offer.creator);
    const same = books.filter(b => sameTitle(b.title) === title);
    return (
        same.find(b => [...surnames(b.creator || "")].some(s => theirs.has(s))) ?? (theirs.size ? undefined : same[0])
    );
}

export function planBridge(offers: Offered[], books: (Item & { id: string })[]): Plan {
    const plan: Plan = { moves: [], adds: [] };
    for (const offer of offers) {
        const here = findHere(offer, books);
        if (!here) {
            if (!plan.adds.some(a => sameTitle(a.title) === sameTitle(offer.title))) plan.adds.push(offer);
            continue;
        }
        if ((ORDER[offer.status] ?? 0) > (ORDER[here.status] ?? 0))
            plan.moves.push({ id: here.id, status: offer.status });
    }
    return plan;
}

/** changes matched to your Learning books, in the order they were made; a later change to the same book and kind
 *  wins; a change for any other book (not here, or not Learning) is dropped */
export function planChanges(changes: Change[], books: (Item & { id: string })[], tag: string): Planned[] {
    const learning = books.filter(b => isLearning(b, tag));
    const out = new Map<string, Planned>();
    for (const change of changes) {
        const here = findHere(change, learning);
        if (!here) continue;
        out.set(`${here.id}:${change.op}`, { ...change, id: here.id, title: here.title });
    }
    return [...out.values()];
}

/** the changes in an offer, field by field; anything malformed is dropped */
function readChanges(data: unknown): Change[] {
    if (!Array.isArray(data)) return [];
    const out: Change[] = [];
    for (const raw of data.slice(0, 2000)) {
        if (!raw || typeof raw !== "object") continue;
        const c = raw as Record<string, unknown>;
        const title = typeof c.title === "string" ? c.title.slice(0, 500).trim() : "";
        if (!title) continue;
        const base = {
            title,
            creator: typeof c.creator === "string" ? c.creator.slice(0, 300) : "",
            ...(typeof c.univerlistId === "string" ? { univerlistId: c.univerlistId.slice(0, 120) } : {}),
        };
        if (c.op === "status" && (c.status === "want" || c.status === "active" || c.status === "done"))
            out.push({ ...base, op: "status", status: c.status });
        else if (
            c.op === "rate" &&
            typeof c.rating === "number" &&
            Number.isInteger(c.rating) &&
            c.rating >= 1 &&
            c.rating <= 5
        )
            out.push({ ...base, op: "rate", rating: c.rating });
        else if (c.op === "untag" || c.op === "delete") out.push({ ...base, op: c.op });
    }
    return out;
}

/** what Pathagoras is told, from an unknown message: dropped unless it's exactly an offer (protocol 1 or 2) */
export function readOffer(data: unknown): { books: Offered[]; changes: Change[]; v: number } | null {
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;
    const d = data as Record<string, unknown>;
    if (d.kind !== "pathagoras-bridge" || (d.v !== 1 && d.v !== 2) || d.step !== "offer" || !Array.isArray(d.books))
        return null;
    if (d.books.length > 5000) return null;
    const out: Offered[] = [];
    for (const raw of d.books) {
        if (!raw || typeof raw !== "object") continue;
        const b = raw as Record<string, unknown>;
        const title = typeof b.title === "string" ? b.title.slice(0, 500).trim() : "";
        const status = b.status === "active" || b.status === "done" ? b.status : null;
        if (!title || !status) continue;
        out.push({
            title,
            creator: typeof b.creator === "string" ? b.creator.slice(0, 300) : "",
            status,
            ...(typeof b.univerlistId === "string" ? { univerlistId: b.univerlistId.slice(0, 120) } : {}),
        });
    }
    return { books: out, changes: d.v === 2 ? readChanges(d.changes) : [], v: d.v };
}
