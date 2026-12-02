<!--
    src/features/library/card/WhereToWatch.svelte
    ─────────────────────────────────────────────────────────────────
      "Where to watch" on a film's or series' card and its Watch page: the services that have it in your country
      (sources/where-to-watch.ts), with a link to TMDB's page, which links on to each. JustWatch is credited, as TMDB
      asks. Nothing shows when it isn't known.
    ─────────────────────────────────────────────────────────────────
-->

<script lang="ts">
    import { type Watchable, whereToWatch, type WhereToWatch } from "../../sources/where-to-watch";

    let { b }: { b: Watchable } = $props();
    let w = $state<WhereToWatch | null>(null);
    $effect(() => {
        let live = true;
        w = null;
        whereToWatch(b).then(x => {
            if (live) w = x;
        });
        return () => {
            live = false;
        };
    });
    const rows = $derived(
        w
            ? ([
                  ["Stream", w.stream],
                  ["Free", w.free],
                  ["Rent", w.rent],
                  ["Buy", w.buy],
              ] as const).filter(([, l]) => l.length)
            : []
    );
</script>

{#if w}<div class="sec w2w"><p class="label">Where to watch <span class="hint">in {w.region}</span></p>
    {#each rows as [k, list] (k)}<div class="w2wrow"><span class="w2wk">{k}</span><span class="w2wl">{#each list as s (s.name)}<span class="w2ws" title={s.name}>{#if s.logo}<img src={s.logo} alt="" loading="lazy" referrerpolicy="no-referrer">{/if}<span>{s.name}</span></span>{/each}</span></div>{/each}
    <p class="hint credit">{#if w.link}<a class="link" href={w.link} target="_blank" rel="noopener noreferrer">Open the links on TMDB ↗</a> · {/if}Data from JustWatch. Change your country in Settings › Advanced.</p></div>{/if}
