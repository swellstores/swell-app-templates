import { createElement, type ReactNode } from 'react'

// Parse pasted markup in an inert template. Rebuild only prose and safe links.
const prose = new Set('div p ul ol li b strong em i blockquote table thead tbody tfoot tr td th caption'.split(' '))

function render(node: ChildNode, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent
  if (!(node instanceof HTMLElement)) return null
  const tag = node.localName
  if (['script', 'style', 'template', 'iframe', 'noscript'].includes(tag)) return null
  if (tag === 'br') return <br key={key} />
  const children = Array.from(node.childNodes, render)
  if (prose.has(tag)) return createElement(tag, { key }, children)
  if (/^h[1-6]$/.test(tag)) return <h2 key={key}>{children}</h2>
  if (tag === 'a') {
    const href = node.getAttribute('href')
    if (href && URL.canParse(href, location.href)) {
      const url = new URL(href, location.href)
      if (['https:', 'http:', 'mailto:'].includes(url.protocol))
        return (
          <a key={key} href={url.href}>
            {children}
          </a>
        )
    }
  }
  return children
}

export default function ProductDescription({ html }: { html: string }) {
  const template = document.createElement('template')
  template.innerHTML = html
  return <div className="product-description">{Array.from(template.content.childNodes, render)}</div>
}
