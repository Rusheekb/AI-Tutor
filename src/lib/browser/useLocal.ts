"use client";

import { useEffect, useState } from "react";
import { REFRESH_EVENT, ready } from "./local";

export type Loaded<T> = { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; data: T };

/**
 * Reads from this browser's database once it has loaded, and again whenever
 * a screen says the data changed. `key` re-reads when what is asked for changes.
 */
export function useLocal<T>(read: () => T, key = ""): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ state: "loading" });

  useEffect(() => {
    let current = true;
    const load = () => {
      ready()
        .then(() => {
          if (current) setLoaded({ state: "ready", data: read() });
        })
        .catch((error: unknown) => {
          console.error(error);
          if (current) setLoaded({ state: "failed", message: error instanceof Error && error.message ? error.message : "The app could not load. Reload the page to try again." });
        });
    };
    load();
    window.addEventListener(REFRESH_EVENT, load);
    return () => {
      current = false;
      window.removeEventListener(REFRESH_EVENT, load);
    };
    // `read` is a fresh closure on every render; `key` says when it means something new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return loaded;
}
