export default function Loading() {
  return (
    <main aria-label="Loading">
      <div className="grid">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="cover" />
        ))}
      </div>
    </main>
  );
}
