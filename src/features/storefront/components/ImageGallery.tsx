import { useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { Button, IconButton } from "../../../components/ui/button";
import { useReducedMotion } from "../../../lib/motion";
import { cn } from "../../../lib/utils";
import type { ProductVideo } from "../../commerce/types";
import { scrollStripClass } from "../lib";

const SWIPE_THRESHOLD = 40;

const arrowButton =
  "absolute top-1/2 -translate-y-1/2 rounded-full disabled:opacity-0";

type Media =
  { kind: "image"; src: string } | { kind: "video"; video: ProductVideo };

/**
 * The video slide: poster + play button; after a click it becomes an inline player with controls.
 * It never autoplays on its own, and with reduced motion even the click only reveals the controls.
 */
function VideoSlide({ video, alt }: { video: ProductVideo; alt: string }) {
  const [shown, setShown] = useState(false);
  const reduced = useReducedMotion();
  const player = useRef<HTMLVideoElement>(null);
  if (shown)
    return (
      <video
        ref={player}
        src={video.url}
        poster={video.posterUrl}
        controls
        playsInline
        preload="metadata"
        aria-label={`${alt}, product video`}
        className="h-full w-full bg-black object-contain"
      />
    );
  return (
    <>
      <img
        src={video.posterUrl}
        alt=""
        width={640}
        height={640}
        className="h-full w-full object-cover"
      />
      <Button
        variant="secondary"
        aria-label={`Play video: ${alt}`}
        onClick={() => {
          setShown(true);
          // The click is the user's choice to play; reduced motion still waits for the controls.
          if (!reduced) queueMicrotask(() => void player.current?.play?.());
        }}
        className="absolute left-1/2 top-1/2 size-16 -translate-x-1/2 -translate-y-1/2 rounded-full p-0"
      >
        <Play size={28} aria-hidden="true" />
      </Button>
    </>
  );
}

/**
 * Product media: an optional video first, then images. Thumbnails, prev/next buttons, ←/→ keys on
 * the slide and swipe on touch.
 */
export function ImageGallery({
  images,
  alt,
  video,
}: {
  images: string[];
  alt: string;
  video?: ProductVideo;
}) {
  const [index, setIndex] = useState(0);
  const touchStart = useRef<number | null>(null);
  const media: Media[] = [
    ...(video ? [{ kind: "video", video } as const] : []),
    ...images.map((src) => ({ kind: "image", src }) as const),
  ];
  const count = media.length;
  const current = Math.min(index, Math.max(count - 1, 0));

  if (!count)
    return (
      <div className="grid aspect-square place-items-center rounded-lg bg-muted text-sm text-muted-foreground">
        No images
      </div>
    );

  const go = (next: number) => setIndex(Math.min(Math.max(next, 0), count - 1));
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") go(current - 1);
    else if (e.key === "ArrowRight") go(current + 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(count - 1);
    else return;
    e.preventDefault();
  };
  const onTouchStart = (e: TouchEvent) => {
    touchStart.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touchStart.current;
    const end = e.changedTouches[0]?.clientX;
    touchStart.current = null;
    if (start === null || end === undefined) return;
    if (start - end > SWIPE_THRESHOLD) go(current + 1);
    else if (end - start > SWIPE_THRESHOLD) go(current - 1);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={`${alt} images`}
      className="min-w-0"
    >
      <div
        tabIndex={0}
        role="group"
        aria-roledescription="slide"
        aria-label={`${media[current].kind === "video" ? "Video" : "Image"} ${current + 1} of ${count}`}
        onKeyDown={onKeyDown}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="relative aspect-square touch-pan-y overflow-hidden rounded-lg bg-muted"
      >
        {media[current].kind === "video" ? (
          <VideoSlide
            key={media[current].video.url}
            video={media[current].video}
            alt={alt}
          />
        ) : (
          <img
            src={media[current].src}
            alt={count > 1 ? `${alt}, image ${current + 1} of ${count}` : alt}
            width={640}
            height={640}
            className="h-full w-full object-cover"
          />
        )}
        {count > 1 && (
          <>
            <IconButton
              variant="secondary"
              aria-label="Previous image"
              disabled={current === 0}
              onClick={() => go(current - 1)}
              className={cn(arrowButton, "left-2")}
            >
              <ChevronLeft size={20} aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="secondary"
              aria-label="Next image"
              disabled={current === count - 1}
              onClick={() => go(current + 1)}
              className={cn(arrowButton, "right-2")}
            >
              <ChevronRight size={20} aria-hidden="true" />
            </IconButton>
            <span
              aria-live="polite"
              className="absolute bottom-2 right-2 rounded-sm bg-background/90 px-2 py-0.5 text-xs tabular-nums"
            >
              {current + 1} / {count}
            </span>
          </>
        )}
      </div>
      {count > 1 && (
        <ul
          className={`mt-3 flex gap-2 overflow-x-auto p-0.5 ${scrollStripClass}`}
        >
          {media.map((item, i) => (
            <li key={`${i}-${item.kind}`} className="shrink-0">
              <Button
                variant="ghost"
                aria-label={`Show ${item.kind} ${i + 1} of ${count}`}
                aria-current={i === current ? "true" : undefined}
                onClick={() => go(i)}
                className={cn(
                  "relative block h-16 w-16 overflow-hidden border-2 p-0",
                  i === current ? "border-primary" : "border-transparent",
                )}
              >
                <img
                  src={item.kind === "video" ? item.video.posterUrl : item.src}
                  alt=""
                  loading="lazy"
                  width={64}
                  height={64}
                  className="h-full w-full object-cover"
                />
                {item.kind === "video" && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 grid place-items-center bg-foreground/30 text-background"
                  >
                    <Play size={20} />
                  </span>
                )}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
