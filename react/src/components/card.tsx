import type { ReactNode } from 'react'

export default function Card({
  title,
  file,
  action,
  children,
}: {
  title: string
  file: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="card">
      <header>
        <h2>{title}</h2>
        {action}
      </header>
      <div className="card-body">{children}</div>
      <code className="file">{file}</code>
    </section>
  )
}
