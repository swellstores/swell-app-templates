export default function Card({ title, file, action, children }: Readonly<{
  title: string;
  file: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}>) {
  return (
    <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex min-h-8 flex-wrap items-start justify-between gap-x-2">
        <h2 className="pt-1.5 font-semibold">{title}</h2>
        {action}
      </div>
      <div className="mt-2 flex-1 wrap-anywhere text-sm leading-6 text-slate-600">{children}</div>
      <code className="mt-4 block rounded bg-slate-100 px-3 py-2 text-xs wrap-anywhere">{file}</code>
    </section>
  );
}
