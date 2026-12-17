import { useContext, type ReactNode } from 'react'

import { Navigate } from '../swell'

// Keep the same cart client on both screens. Modified clicks still open real URLs.
export default function StoreLink({
  href,
  children,
  className,
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  const navigate = useContext(Navigate)
  return (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        navigate(href)
      }}
    >
      {children}
    </a>
  )
}
