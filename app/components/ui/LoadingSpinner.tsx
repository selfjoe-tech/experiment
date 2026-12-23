export default function LoadingSpinner() {
  return (
    <svg role="status" aria-label="Loading" viewBox="0 0 48 48" width="56" height="56"
      className="shrink-0 text-white motion-safe:animate-[spin_900ms_steps(12)_infinite]"
      fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
      {Array.from({length: 12}, (_, index) => (
        <path key={index} d="M24 4v8" transform={`rotate(${index * 30} 24 24)`}
          opacity={(index + 1) / 12} />
      ))}
    </svg>
  );
}
