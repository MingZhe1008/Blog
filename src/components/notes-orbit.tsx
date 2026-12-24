export function NotesOrbit() {
  return (
    <svg
      className="nr-orbit"
      viewBox="0 0 875 148"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="nr-arc">
          <stop stopColor="var(--shade)" stopOpacity="0" />
          <stop offset=".44" stopColor="var(--shade)" stopOpacity=".46" />
          <stop offset=".65" stopColor="var(--light)" stopOpacity=".88" />
          <stop offset="1" stopColor="var(--shade)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="nr-bloom">
          <stop stopColor="var(--light)" stopOpacity=".78" />
          <stop offset=".055" stopColor="var(--shade)" stopOpacity=".65" />
          <stop offset=".35" stopColor="var(--shade)" stopOpacity=".24" />
          <stop offset="1" stopColor="var(--shade)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nr-earth" cx=".61" cy="0" r=".54">
          <stop stopColor="var(--shade)" stopOpacity=".27" />
          <stop offset="1" stopColor="var(--shade)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nr-fade" x2="0" y2="1">
          <stop stopColor="white" />
          <stop offset=".5" stopColor="white" />
          <stop offset="1" stopColor="black" />
        </linearGradient>
        <mask id="nr-end">
          <rect width="875" height="148" fill="url(#nr-fade)" />
        </mask>
        <g id="nr-spark">
          <circle r="2.6" fill="var(--extra)" />
          <path
            d="M0-13L1.4-1.5 11 0 1.4 1.5 0 13 -1.4 1.5 -11 0 -1.4-1.5Z"
            fill="var(--light)"
          />
        </g>
      </defs>
      <g mask="url(#nr-end)">
        <path d="M90 157 Q490 12 878 131V170H90Z" fill="url(#nr-earth)" />
        <path
          d="M90 157Q490 12 878 131"
          stroke="url(#nr-arc)"
          strokeWidth="1.2"
        />
        <path d="M83 151 Q480 8 874 127" stroke="url(#nr-arc)" opacity=".35" />
        <path
          d="M105 167 Q503 2 821 25 Q917 40 602 111 Q383 157 121 170"
          stroke="url(#nr-arc)"
          opacity=".62"
          strokeWidth=".85"
        />
        <path
          d="M32 125 Q395 122 683 47 T790 64"
          stroke="url(#nr-arc)"
          strokeDasharray="2 5"
          opacity=".65"
        />
        <ellipse cx="601" cy="78" rx="190" ry="57" fill="url(#nr-bloom)" />
        <circle cx="601" cy="78" r="60" fill="url(#nr-bloom)" />
        <use href="#nr-spark" transform="translate(601 78) scale(1.06)" />
        <use href="#nr-spark" transform="translate(383 81) scale(.46)" />
        <use href="#nr-spark" transform="translate(727 37) scale(.42)" />
        <circle cx="519" cy="48" r="3.1" fill="var(--light)" />
        <circle cx="519" cy="48" r="7" stroke="var(--light)" opacity=".28" />
        <circle cx="785" cy="60" r="2.2" fill="var(--light)" />
      </g>
    </svg>
  );
}
