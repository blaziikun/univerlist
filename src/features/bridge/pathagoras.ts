// src/features/bridge/pathagoras.ts
// ─────────────────────────────────────────────────────────────────
//  The bridge to Pathagoras (pathagoras.sayel.dev), the learning app that's the learning part of this library.
//
//  Pathagoras opens /bridge?from=pathagoras in a small window. Once your library has loaded here:
//    1. this page tells Pathagoras it's ready (postMessage, to Pathagoras's exact address only)
//    2. Pathagoras offers the books you're reading or have finished there
//    3. this page asks you, showing what would change; nothing happens until you allow it
//    4. allowed: offered statuses move forward (never back), books it has that aren't here are added, tagged Learning,
//       the changes you made on purpose there are applied as made (protocol 2: a status, a rating, off Learning, or
//       deleted; Learning books only), and every Learning book goes back; then the window closes. Not allowed (Not
//       now, or Escape): it says so, and closes. With a deletion in the list, Not now has the focus, so Enter can't
//       delete anything
//  Messages from anywhere else, or from anything but the window that opened this one, are ignored. The page needs its
//  opener, so /bridge is the one address that isn't Cross-Origin-Opener-Policy: same-origin (public/_headers), and the
//  service worker leaves it to the network (vite.config.ts). The protocol is Pathagoras's docs/univerlist-bridge.md.
// ─────────────────────────────────────────────────────────────────

import { addItem, change, items, LEARNING_TAG, meta, nowISO } from "../core/core";
import { isBooted } from "../core/events";
import type { Item } from "../core/model";
import { setStatus } from "../library/item-actions";
import { type Change, isLearning, type Planned, planBridge, planChanges, readOffer, type Sent } from "./plan";

const PATHAGORAS = "https://pathagoras.sayel.dev";
/** the newest protocol this side speaks; it answers each offer in the protocol it came in */
const VERSION = 2;

const isBridge = () => location.pathname.replace(/\.html$/, "") === "/bridge";

export function startPathagorasBridge(): void {
    if (!isBridge() || new URLSearchParams(location.search).get("from") !== "pathagoras") return;
    const opener = window.opener as Window | null;
    if (!opener) return;
    const sayIn =
        (v: number) =>
        (step: string, extra: object = {}) =>
            opener.postMessage({ kind: "univerlist-bridge", v, step, ...extra }, PATHAGORAS);
    addEventListener("message", event => {
        if (event.origin !== PATHAGORAS || event.source !== opener) return;
        const offer = readOffer(event.data);
        if (offer) ask(offer.books, offer.changes, sayIn(offer.v));
    });
    const wait = setInterval(() => {
        if (!isBooted()) return;
        clearInterval(wait);
        // ready, in every protocol this side speaks: an older Pathagoras listens for 1
        for (let v = 1; v <= VERSION; v++) sayIn(v)("ready");
    }, 100);
}

const learningBooks = () =>
    [...items.entries()].map(([id, it]) => ({ ...it, id })).filter(it => isLearning(it, LEARNING_TAG));
const allBooks = () => [...items.entries()].map(([id, it]) => ({ ...it, id })).filter(it => it.medium === "book");

/** one change, in words, for the window */
function described(change: Planned): string {
    const title = `"${change.title}"`;
    if (change.op === "status")
        return `${title}: ${change.status === "done" ? "finished" : change.status === "active" ? "reading" : "want to read"}`;
    if (change.op === "rate") return `${title}: rated ${change.rating} out of 5 (${change.rating * 2} out of 10 here)`;
    if (change.op === "untag") return `${title}: taken off Learning (it stays in your library)`;
    return `${title}: deleted from your library`;
}

function ask(
    offers: NonNullable<ReturnType<typeof readOffer>>["books"],
    asked: Change[],
    say: (step: string, extra?: object) => void
) {
    const plan = planBridge(offers, allBooks());
    const changes = planChanges(asked, allBooks(), LEARNING_TAG);
    const box = document.createElement("div");
    box.className = "bridge-ask";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "bridge-title");
    const line = (text: string) => {
        const p = document.createElement("p");
        p.textContent = text;
        return p;
    };
    const title = document.createElement("h2");
    title.id = "bridge-title";
    title.textContent = "Sync with Pathagoras?";
    const allow = document.createElement("button"),
        no = document.createElement("button");
    allow.textContent = "Allow";
    allow.className = "btn primary";
    no.textContent = "Not now";
    no.className = "btn";
    const buttons = document.createElement("div");
    buttons.className = "row";
    buttons.append(allow, no);
    box.append(
        title,
        line(
            `Pathagoras will see your ${learningBooks().length} Learning books (tagged Learning, or of kind Academic).`
        ),
        line(
            `Here, ${plan.moves.length} would move on (statuses only go forward) and ${plan.adds.length} would be added, tagged Learning.`
        ),
        ...(changes.length
            ? [
                  line(`And ${changes.length} change${changes.length === 1 ? "" : "s"} you made in Pathagoras:`),
                  list(changes),
              ]
            : []),
        line("Nothing else in your library is read or changed."),
        buttons
    );
    document.body.append(box);
    // Enter answers whichever has the focus: never Allow while something would be deleted
    (changes.some(c => c.op === "delete") ? no : allow).focus();
    no.onclick = () => {
        say("declined");
        close();
    };
    addEventListener("keydown", e => {
        if (e.key === "Escape" && box.isConnected && box.contains(no)) no.click();
    });
    allow.onclick = () => {
        for (const m of plan.moves) setStatus(m.id, m.status);
        for (const c of changes) apply(c);
        // added with the dates setting the status by hand would give them, so they count in Stats and Year in review
        const now = nowISO();
        for (const a of plan.adds)
            addItem({
                title: a.title,
                creator: a.creator,
                medium: "book",
                kind: "Academic",
                tags: [LEARNING_TAG],
                status: a.status,
                startedAt: now,
                ...(a.status === "done" ? { finishedAt: now } : {}),
            } as Partial<Item> & { title: string });
        const books: Sent[] = learningBooks().map(b => ({
            id: b.id,
            title: b.title,
            creator: b.creator || "",
            status: b.status,
            // 0 is unrated here: only a real rating goes
            ...(typeof b.rating === "number" && b.rating > 0 ? { rating: b.rating } : {}),
        }));
        say("books", { books, added: plan.adds.length, moved: plan.moves.length, applied: changes.length });
        box.replaceChildren(line("Done. This window closes in a moment."));
        // a moment for the library to save before the window goes
        setTimeout(close, 1500);
    };
}

/** the changes as a list, deletions marked */
function list(changes: Planned[]): HTMLElement {
    const ul = document.createElement("ul");
    ul.className = "bridge-changes";
    for (const change of changes) {
        const li = document.createElement("li");
        li.textContent = described(change);
        if (change.op === "delete") li.className = "warn";
        ul.append(li);
    }
    return ul;
}

/** one change made on purpose in Pathagoras, carried out as made */
function apply(c: Planned): void {
    if (c.op === "status") setStatus(c.id, c.status);
    else if (c.op === "rate")
        change("Rating from Pathagoras", c.id, b => (b ? { ...b, rating: c.rating * 2 } : undefined));
    else if (c.op === "untag")
        change("Off Learning, from Pathagoras", c.id, b =>
            b ? { ...b, tags: (b.tags || []).filter(tag => tag !== LEARNING_TAG) } : undefined
        );
    // as the library's own delete does: out of Up next too
    else
        change(
            "Deleted, from Pathagoras",
            c.id,
            b => {
                if (!b) return undefined;
                meta.queue = meta.queue.filter(id => id !== c.id);
                return null;
            },
            { metaKeys: ["queue"] }
        );
}
