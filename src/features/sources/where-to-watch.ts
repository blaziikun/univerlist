// src/features/sources/where-to-watch.ts
// ─────────────────────────────────────────────────────────────────
//  Where to watch a film or a series: the services that have it in your country, from TMDB (whose list comes from
//  JustWatch). Your country is Settings › Advanced › Film and TV region. It only says where; it plays nothing, and
//  links to TMDB's page for the title, which links on to each service. Asked once per title per visit.
// ─────────────────────────────────────────────────────────────────

import { isRecord, listOf, meta, numOf, textOf } from "../core/core";
import { tmdb } from "./sources";
import { TMDB_ON } from "./proxy";
/** what it needs to know: film or series, and TMDB's number for it (an entry of yours, or a show on Watch) */
export interface Watchable {
    medium?: string;
    ext?: unknown;
}

/** one service, and how it has the title */
export interface Service {
    name: string;
    logo: string;
}
export interface WhereToWatch {
    region: string;
    /** TMDB's page of where to watch it, which links to each service */
    link: string;
    stream: Service[];
    free: Service[];
    rent: Service[];
    buy: Service[];
}
const ASKED = new Map<string, Promise<WhereToWatch | null>>();

/** TMDB's answer for one region, read as someone else's data */
export function servicesIn(answer: unknown, region: string): WhereToWatch | null {
    const all = isRecord(answer) && isRecord(answer.results) ? answer.results : null,
        r = all && isRecord(all[region]) ? all[region] : null;
    if (!r) return null;
    const list = (k: string): Service[] =>
        listOf(r[k])
            .filter(isRecord)
            .sort((a, b) => (numOf(a.display_priority) ?? 99) - (numOf(b.display_priority) ?? 99))
            .map(p => ({
                name: textOf(p.provider_name),
                logo: /^\/[\w.-]+$/.test(textOf(p.logo_path))
                    ? `https://image.tmdb.org/t/p/w92${textOf(p.logo_path)}`
                    : "",
            }))
            .filter(p => p.name)
            .slice(0, 8);
    const link = textOf(r.link),
        out = {
            region,
            link: /^https:\/\/www\.themoviedb\.org\//.test(link) ? link : "",
            stream: list("flatrate"),
            free: [...list("free"), ...list("ads")],
            rent: list("rent"),
            buy: list("buy"),
        };
    return out.stream.length || out.free.length || out.rent.length || out.buy.length ? out : null;
}
/** where a film or series of yours can be watched in your country; null when TMDB doesn't know it or has nothing */
export function whereToWatch(b: Watchable): Promise<WhereToWatch | null> {
    const id = isRecord(b.ext) ? numOf(b.ext.tmdb) : null,
        kind = b.medium === "film" ? "movie" : b.medium === "tv" ? "tv" : "";
    if (!id || !kind || !TMDB_ON()) return Promise.resolve(null);
    const region = (meta.settings.region || "GB").toUpperCase(),
        key = `${kind}/${id}/${region}`;
    let p = ASKED.get(key);
    if (!p) {
        p = tmdb(`/${kind}/${id}/watch/providers`)
            .then(a => servicesIn(a, region))
            .catch(() => null);
        ASKED.set(key, p);
    }
    return p;
}
