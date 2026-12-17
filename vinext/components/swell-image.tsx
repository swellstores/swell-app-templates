"use client";

// Swell's CDN accepts a width in pixels. Leave the aspect ratio to the store.
export default function SwellImage({ src, alt, name, width, eager = false }: Readonly<{
  src?: string;
  alt: string;
  name: string;
  width: number;
  eager?: boolean;
}>) {
  let sized = src;
  if (src && URL.canParse(src)) {
    const url = new URL(src);
    url.searchParams.set("width", String(width * 2));
    sized = url.href;
  }
  return (
    <span className="product-media" data-initial={name.match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase("en-US")}>
      {sized && (
        <img key={sized} src={sized} alt={alt} loading={eager ? "eager" : "lazy"}
          ref={image => {
            // A server-rendered image can fail before React attaches onError.
            if (image?.complete) image.hidden = image.naturalWidth === 0;
          }}
          onError={event => { event.currentTarget.hidden = true; }} />
      )}
    </span>
  );
}
