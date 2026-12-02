// src/features/core/address.ts
// ─────────────────────────────────────────────────────────────────
//  Where you are, in the address: #/<mode>/<tab>, a card on top as #/<mode>/<tab>/<entry>, and #/settings/<section>
//
//  Each new place is a step in the browser's history, so Back closes a card, then goes back a tab or a mode, the way
//  you came; a refresh or a copied link opens the same place. Stepping from one card to the next, a filter or a sort
//  change only rewrites the step you're on. The player keeps its own #watch/… (watch-read/route.ts) and a sign-in link
//  its #link=…: both are left alone. Nothing here is read from the address but a mode, a tab, a section and an entry
//  you already have; anything else in it is ignored.
// ─────────────────────────────────────────────────────────────────

import { allModes, items, ui } from "./core";

/** a place in the app: the page, and on a mode's page its mode, tab and the card open over it */
export interface Spot {
    page: string;
    mode: string;
    tab: string;
    sec: string;
    item: string | null;
}
const PREFIX = "#/";
const PAGES = ["watch", "read"];
const word = (s: string) => /^[\w-]{1,64}$/.test(s);

/** the address of a place */
export function spotHash(s: Spot): string {
    const e = encodeURIComponent;
    if (s.page === "settings") return `${PREFIX}settings${s.sec ? "/" + e(s.sec) : ""}`;
    if (PAGES.includes(s.page)) return PREFIX + s.page;
    return `${PREFIX}${e(s.mode)}/${e(s.tab)}${s.item ? "/" + e(s.item) : ""}`;
}
/** the place an address names, or null when it isn't one of the app's (the player's, a sign-in link, nothing) */
export function spotOf(hash: string): Spot | null {
    if (!hash.startsWith(PREFIX)) return null;
    let parts: string[];
    try {
        parts = hash.slice(PREFIX.length).split("/").map(decodeURIComponent);
    } catch (_) {
        return null;
    }
    const [a = "", b = "", c = ""] = parts;
    if (a === "settings") return word(b) || !b ? { page: "settings", mode: "", tab: "", sec: b, item: null } : null;
    if (PAGES.includes(a) && parts.length === 1) return { page: a, mode: "", tab: "", sec: "", item: null };
    if (!word(a) || !word(b) || parts.length > 3 || c.length > 200) return null;
    return { page: "profile", mode: a, tab: b, sec: "", item: c || null };
}
/** where the app is now */
function spotNow(): Spot {
    const m = ui.modal;
    return {
        page: ui.page,
        mode: ui.mode,
        tab: ui.tab,
        sec: ui.setSec || "",
        item: m && m.kind === "item" && m.id ? m.id : null,
    };
}
/** whether the address belongs to something else that keeps its own (the player, a sign-in link) */
const othersOwn = (h: string) => /^#(watch\/|link=)/.test(h);

// the step this tab added for the card on top, so closing it takes that step away again
let cardStep = false;
// set while the app follows the address itself, so following it doesn't add another step
let following = false;
// a card has just closed, and what that means for the history is being decided (addressSync)
let closing = false;

// a card's own step is marked in the history, so after a refresh the app still knows the page is the step under it
const CARD = { ul: "card" };
const onCardStep = () => {
    const st: unknown = history.state;
    return typeof st === "object" && st !== null && (st as { ul?: unknown }).ul === "card";
};
function write(hash: string, push: boolean) {
    const state = cardStep && spotOf(hash)?.item ? CARD : null;
    try {
        if (push) history.pushState(state, "", hash);
        else history.replaceState(state, "", hash);
    } catch (_) {
        // a page opened from a file can't always rewrite its history
    }
}
/** the address follows the app: called after every redraw. A new mode, tab, page or card is a step of its own */
export function addressSync() {
    if (!booted || /\/bridge/.test(location.pathname)) return;
    const h = location.hash;
    if (othersOwn(h)) return;
    const now = spotNow(),
        want = spotHash(now);
    if (h === want) return;
    const was = spotOf(h);
    if (following || !was) {
        write(want, false);
        return;
    }
    const samePlace = was.page === now.page && was.mode === now.mode && was.tab === now.tab && was.sec === now.sec;
    if (samePlace && !was.item && now.item) {
        // a card opened over the page
        cardStep = true;
        write(want, true);
    } else if (samePlace && was.item && !now.item) {
        // the card closed by its own ✕ or Escape: the step it added goes too. Decided a moment later, once whatever
        // closed it has finished: a card closed because you pressed Watch on it leaves its step, so Back from the
        // player comes back to the card
        if (closing) return;
        closing = true;
        setTimeout(() => {
            closing = false;
            const still = location.hash === h,
                at = spotNow(),
                same = at.page === was.page && at.mode === was.mode && at.tab === was.tab && !at.item;
            if (!still) return;
            if (same && cardStep) {
                cardStep = false;
                quietBack();
            } else write(spotHash(at), !same);
        }, 0);
    } else if (samePlace) write(want, false);
    else {
        cardStep = false;
        write(want, true);
    }
}
/** what the app does to go to a place (set by navigation.ts, which already knows how) */
export interface Goer {
    page(page: string, sec: string): void;
    mode(id: string): void;
    tab(k: string): void;
    card(id: string | null): void;
}
let go: Goer | null = null;
let booted = false;
// how many Back steps the app has taken itself (a card or the player closing): those it has already followed
let ownBacks = 0;
/** Back, taken by the app itself for a step it added (watch-read/route.ts uses it too): the app is already where
 *  that step leads, so it isn't followed again; the address is brought up to date with where the app is instead */
export function quietBack() {
    ownBacks++;
    history.back();
}
/** the address changed by itself (Back, Forward, a link): the app goes where it says */
function moved() {
    if (ownBacks) {
        ownBacks--;
        addressSync();
        return;
    }
    const h = location.hash;
    if (othersOwn(h) || !go) return;
    const s = spotOf(h);
    if (!s) return;
    following = true;
    try {
        follow(s);
    } finally {
        following = false;
    }
}
function follow(s: Spot) {
    if (!go) return;
    const now = spotNow();
    if (s.page !== "profile") {
        if (now.item) go.card(null);
        if (now.page !== s.page || (s.page === "settings" && s.sec && now.sec !== s.sec)) go.page(s.page, s.sec);
        return;
    }
    if (!allModes().some(m => m.id === s.mode)) return;
    if (now.page !== "profile" || now.mode !== s.mode) go.mode(s.mode);
    if (spotNow().tab !== s.tab) go.tab(s.tab);
    const item = s.item && items.has(s.item) ? s.item : null;
    cardStep = !!item && onCardStep();
    if (item !== spotNow().item) go.card(item);
}
/** after a refresh or from a link: the place the address names, if it names one. True when it did */
export function addressRestore(): boolean {
    const s = spotOf(location.hash);
    if (!s || !go) return false;
    following = true;
    try {
        follow(s);
    } finally {
        following = false;
    }
    // a card open when the page loaded: if this tab opened it as a step of its own, closing it goes back a step;
    // if it came in with a link, closing it rewrites the address
    cardStep = !!s.item && onCardStep();
    return true;
}
/** start-up is done: from now on the address follows the app */
export function addressReady() {
    booted = true;
    addressSync();
}
export function initAddress(g: Goer) {
    go = g;
    // popstate comes for Back, Forward and a hash typed or followed in a link alike (hashchange would be a second call)
    addEventListener("popstate", moved);
}
