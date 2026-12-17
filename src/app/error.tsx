"use client";
export default function ErrorView({ reset }: { reset: () => void }) {
  return (
    <main>
      <h1>Unable to load Anivio</h1>
      <p>Check the database connection and try again.</p>
      <button onClick={reset}>Retry</button>
    </main>
  );
}
