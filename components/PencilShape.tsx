/** Zelená tužka s hrotem v bodě 0,0 a tělem doprava; natočení a polohu dává rodič. */
export default function PencilShape() {
  return (
    <>
      <path d="M0 0 15-7v14z" fill="#e6c49a" />
      <path d="M0 0 5-2.4v4.8z" fill="var(--ink)" />
      <path d="M15-7h40v14H15z" fill="var(--accent)" />
      <path d="M15 2h40v5H15z" fill="#000" opacity="0.22" />
      <path d="M55-7h7v14h-7z" fill="#a9a9a9" />
      <path d="M62-7h6a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-6z" fill="#e59a9a" />
    </>
  );
}
