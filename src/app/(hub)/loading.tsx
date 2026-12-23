export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="grid gap-4 md:grid-cols-2">
      {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-52 animate-pulse rounded-2xl bg-sunken" />)}
    </div>
  );
}
