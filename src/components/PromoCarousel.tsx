"use client";

import { useRef, useState } from "react";

const SLIDES = [
  { src: "/promo/new-verification-blue.webp", label: "Blue" },
  { src: "/promo/new-verification-purple.webp", label: "Purple" },
  { src: "/promo/new-verification-gray.webp", label: "Grey" },
  { src: "/promo/new-verification-red.webp", label: "Red" },
];

/**
 * Swipeable banner images with dots on top. The current dot is brighter and wider;
 * tapping a dot scrolls to that image.
 */
export function PromoCarousel() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  function onScroll() {
    const track = trackRef.current;
    if (!track) return;
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== index) {
      setIndex(i);
      window.Telegram?.WebApp?.HapticFeedback?.selectionChanged();
    }
  }

  function goTo(i: number) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollTo({ left: i * track.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="carousel">
      <div
        ref={trackRef}
        className="carousel-track"
        onScroll={onScroll}
        aria-roledescription="carousel"
        aria-label="New Verification examples"
      >
        {SLIDES.map((s, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={s.src}
            src={s.src}
            alt={`A Telegram channel profile with the OnyxVerify badge next to its name (${s.label.toLowerCase()} background)`}
            width={900}
            height={599}
            loading={i === 0 ? "eager" : "lazy"}
            draggable={false}
          />
        ))}
      </div>
      <div className="carousel-dots" role="tablist" aria-label="Choose image">
        {SLIDES.map((s, i) => (
          <button
            key={s.src}
            role="tab"
            aria-selected={i === index}
            aria-label={`Image ${i + 1} of ${SLIDES.length}`}
            className={i === index ? "dot active" : "dot"}
            onClick={() => goTo(i)}
          />
        ))}
      </div>
    </div>
  );
}
