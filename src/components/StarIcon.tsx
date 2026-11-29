/** Telegram Stars icon: a rounded gold star. Sized in em so it follows the surrounding text. */
export function StarIcon({ size = "1em", title }: { size?: number | string; title?: string }) {
  return (
    <svg
      className="star-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path
        d="M12 2.8l2.76 5.6 6.17.9-4.47 4.35 1.06 6.15L12 16.9l-5.52 2.9 1.06-6.15L3.07 9.3l6.17-.9L12 2.8z"
        fill="#FFB31A"
        stroke="#FFB31A"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M12 5.6l1.9 3.85 4.25.62L12 12.2z" fill="#FFD866" />
      <path d="M12 12.2l-2.9 6.1L12 16.9z" fill="#F29A00" opacity="0.7" />
    </svg>
  );
}

/** A Star amount: "123 ★". */
export function StarAmount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={`star-amount${className ? ` ${className}` : ""}`}>
      {value.toLocaleString("en-US")}
      <StarIcon title="Stars" />
    </span>
  );
}
