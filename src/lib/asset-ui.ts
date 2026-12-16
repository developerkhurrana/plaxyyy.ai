import type { Ratio } from "./types";

/** Tailwind aspect-ratio class for a generation ratio — keeps media tiles from jumping on load. */
export function aspectClassForRatio(ratio: Ratio): string {
  switch (ratio) {
    case "1:1":
      return "aspect-square";
    case "4:5":
      return "aspect-[4/5]";
    case "9:16":
      return "aspect-[9/16]";
  }
}
