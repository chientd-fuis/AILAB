export default function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <path d="M13 2l10 5.5v11L13 24 3 18.5v-11z" fill="none" stroke="#22E3FF" strokeWidth="1.6" />
      <circle cx="13" cy="13" r="3.2" fill="#22E3FF" />
    </svg>
  );
}
