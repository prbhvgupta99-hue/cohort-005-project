// PROTOTYPE — floating variant switcher. Throwaway; never merge to main.
import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const PROTOTYPE_VARIANT_COOKIE = "proto_feed_variant";

/** Reads `?variant=`, falling back to the cookie so the choice survives navigation. */
export function readPrototypeVariant(request: Request, keys: string[]) {
  const fromUrl = new URL(request.url).searchParams.get("variant");
  const fromCookie = request.headers
    .get("Cookie")
    ?.match(new RegExp(`${PROTOTYPE_VARIANT_COOKIE}=([^;]+)`))?.[1];
  const variant = fromUrl ?? fromCookie ?? keys[0];
  return keys.includes(variant) ? variant : keys[0];
}

export function PrototypeSwitcher({
  variants,
  current,
}: {
  variants: { key: string; name: string }[];
  current: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const index = Math.max(
    0,
    variants.findIndex((v) => v.key === current)
  );

  function go(delta: number) {
    const next = variants[(index + delta + variants.length) % variants.length];
    document.cookie = `${PROTOTYPE_VARIANT_COOKIE}=${next.key}; path=/; samesite=lax`;
    const params = new URLSearchParams(location.search);
    params.set("variant", next.key);
    navigate(`${location.pathname}?${params}`, { replace: true });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable)
      )
        return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (import.meta.env.PROD) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-full bg-fuchsia-700 px-2 py-1.5 text-sm font-medium text-white shadow-xl ring-2 ring-white">
      <button
        onClick={() => go(-1)}
        className="rounded-full p-1 hover:bg-white/20"
        aria-label="Previous variant"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-56 text-center">
        PROTOTYPE {variants[index].key} ({variants[index].name})
      </span>
      <button
        onClick={() => go(1)}
        className="rounded-full p-1 hover:bg-white/20"
        aria-label="Next variant"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
