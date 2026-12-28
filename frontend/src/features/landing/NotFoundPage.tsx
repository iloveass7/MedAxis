import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-display text-[28px] font-bold">Page not found</h1>
      <p className="text-on-surface-variant">The link may be old, or the address mistyped.</p>
      <Link to="/" className="text-primary font-semibold hover:underline">
        Go to the home page
      </Link>
    </main>
  );
}
