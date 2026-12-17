import { createElement, type ReactNode } from "react";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

// Descriptions can contain pasted HTML. Keep the store's prose and layout,
// without copying arbitrary elements, inline styles or event handlers into the page.
const prose = new Set("div p ul ol li b strong em i blockquote table thead tbody tfoot tr td th caption".split(" "));

function render(node: DefaultTreeAdapterTypes.ChildNode, key: number): ReactNode {
  if ("value" in node) return node.value;
  if (!("tagName" in node)) return null;
  const tag = node.tagName;
  if (["script", "style", "template", "svg", "iframe", "noscript"].includes(tag)) return null;
  if (tag === "br") return <br key={key} />;
  const children = node.childNodes.map(render);
  if (prose.has(tag)) return createElement(tag, { key }, children);
  if (/^h[1-6]$/.test(tag)) return <h2 key={key}>{children}</h2>;
  if (tag === "a") {
    const href = node.attrs.find(attr => attr.name === "href")?.value;
    if (href && URL.canParse(href, "https://store.invalid")) {
      const url = new URL(href, "https://store.invalid");
      if (["https:", "http:", "mailto:"].includes(url.protocol)) return <a key={key} href={href}>{children}</a>;
    }
  }
  return children;
}

export default function ProductDescription({ html }: { html: string }) {
  return <div className="product-description">{parseFragment(html).childNodes.map(render)}</div>;
}
