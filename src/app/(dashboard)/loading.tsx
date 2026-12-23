export default function Loading() {
  return (
    <section role="status" aria-label="Opening workspace page" className="space-y-5">
      <div className="h-8 w-48 rounded bg-cream-200" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {[1,2,3,4].map(i => <div key={i} className="h-28 rounded-card border border-surface-border bg-white" />)}
      </div>
    </section>
  )
}
