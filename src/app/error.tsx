"use client";
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>Unable to load Anivio</h1>
      <p>Something went wrong while loading this page. Please try again.</p>
      <button onClick={reset}>Retry</button>
    </main>
  );
}
