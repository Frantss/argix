export function Symbols() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="0"
      height="0"
      aria-hidden="true"
      class="absolute"
    >
      <defs>
        <symbol id="dark" viewBox="0 0 24 24">
          <path d="M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z" />
        </symbol>
        <symbol id="light" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" />
        </symbol>
        <symbol id="system" viewBox="0 0 24 24">
          <path d="M2 4h20v13H2zM12 17v4m-5 0h10" />
        </symbol>
        <symbol id="copy" viewBox="0 0 24 24">
          <path d="M8 8h13v13H8zM4 16H3V3h13v1" />
        </symbol>
        <symbol id="apply" viewBox="0 0 24 24">
          <path d="m4 12 5 5L20 6" />
        </symbol>
        <symbol id="cancel" viewBox="0 0 24 24">
          <path d="m5 5 14 14M19 5 5 19" />
        </symbol>
        <symbol id="reset" viewBox="0 0 24 24">
          <path d="M3 4v6h6M3 10a9 9 0 1 1 2 8" />
        </symbol>
      </defs>
    </svg>
  );
}
export function Logo() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 405 88"
      fill="currentColor"
      shape-rendering="crispEdges"
    >
      <g fill-rule="evenodd">
        <path d="M0 70V10H10V0H60V10H70V70H50V50H20V70ZM20 17V34H50V17Z" />
        <path d="M80 70V0H140V10H150V40H140V50H150V70H130V55H120V47H100V70ZM100 17V31H130V17Z" />
        <path d="M170 0H230V17H180V53H210V43H195V28H230V70H170V60H160V10H170Z" />
        <path d="M240 0H290V16H275V54H290V70H240V54H255V16H240Z" />
        <path d="M300 0H320V10H330V20H340V10H350V0H370V20H360V30H350V40H360V50H370V70H350V60H340V50H330V60H320V70H300V50H310V40H320V30H310V20H300Z" />
      </g>
      <path d="M381 56H405V70H381Z" />
    </svg>
  );
}
export function Github() {
  return (
    <a
      class="icon"
      href="https://github.com/Frantss/argix"
      aria-label="Argix on GitHub"
      title="Argix on GitHub"
    >
      <span class="sr-only">Argix on GitHub</span>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="currentColor"
        stroke="none"
      >
        <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.61c.58.11.79-.25.79-.56v-2.18c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.04 1.77 2.72 1.26 3.39.96.11-.75.4-1.26.73-1.55-2.58-.3-5.29-1.29-5.29-5.74 0-1.27.45-2.31 1.19-3.12-.12-.29-.52-1.47.11-3.07 0 0 .97-.31 3.19 1.19a11 11 0 0 1 5.8 0c2.22-1.5 3.19-1.19 3.19-1.19.63 1.6.23 2.78.11 3.07.74.81 1.19 1.85 1.19 3.12 0 4.46-2.72 5.44-5.31 5.73.42.36.79 1.07.79 2.16v3.2c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z" />
      </svg>
    </a>
  );
}
export function Icon(props: { name: string }) {
  return (
    <svg aria-hidden="true">
      <use href={`#${props.name}`} />
    </svg>
  );
}
