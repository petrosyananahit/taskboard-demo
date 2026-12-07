const paths = {
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  flag: "M6 21V4h11l-2.5 4L17 12H6",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  chat: "M4 5h16v11H10l-4 4v-4H4z",
  send: "M12 19V5M6 11l6-6 6 6",
  reset: "M4 5v5h5M4.6 14.5A8 8 0 1 0 6 7.5L4 10",
};

export const Icon = ({ name, className = "size-4" }: { name: keyof typeof paths; className?: string }) => (
  <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);
