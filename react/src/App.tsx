import { useEffect, useState } from 'react'
import reactLogo from './assets/react.svg'
import viteLogo from './assets/vite.svg'
import CatalogAndCart from './components/catalog-card'
import ProductPage from './components/product-page'
import StoreUserCard from './components/store-user-card'
import SwellProvider from './components/swell-provider'
import { connect, Navigate, useLoadOnce } from './swell'
import './App.css'

function App() {
  const connection = useLoadOnce(connect)
  const [path, setPath] = useState(location.pathname)

  useEffect(() => {
    const onBack = () => setPath(location.pathname)
    window.addEventListener('popstate', onBack)
    return () => window.removeEventListener('popstate', onBack)
  }, [])

  function navigate(href: string) {
    history.pushState(null, '', href)
    setPath(location.pathname)
    window.scrollTo(0, 0)
    document.querySelector('main')?.focus({ preventScroll: true })
  }

  if (!connection)
    return (
      <main>
        <title>Swell app</title>
        <p role="status">Connecting to Swell…</p>
      </main>
    )
  const store = 'data' in connection ? connection.data : null
  const product = /^\/products\/([^/]+)\/?$/.exec(path)

  return (
    <main tabIndex={-1}>
      {store ? (
        <SwellProvider connection={store} path={path}>
          <Navigate.Provider value={navigate}>
            {product ? (
              <ProductPage key={path} slug={product[1]} />
            ) : (
              <Home
                storeId={store.config.storeId}
                storefront={Boolean(store.config.headers?.['Swell-Storefront-Id'])}
              />
            )}
          </Navigate.Provider>
        </SwellProvider>
      ) : (
        <Home failed={'failed' in connection} />
      )}
    </main>
  )
}

function Home({ storeId, storefront, failed }: { storeId?: string; storefront?: boolean; failed?: boolean }) {
  return (
    <div className="home">
      <title>Swell app · React + Vite</title>
      <header className="intro">
        <p className="eyebrow">Swell app · React + Vite</p>
        {storeId ? (
          <>
            <h1>Your Swell app is connected.</h1>
            <p>
              Live data from store <code>{storeId}</code>. Try each example and open the file below it to see how it
              works.
            </p>
          </>
        ) : failed ? (
          <>
            <h1>The connection to Swell failed.</h1>
            <p>Check that your preview is running, then try again.</p>
            <button type="button" className="primary" onClick={() => location.reload()}>
              Try again
            </button>
          </>
        ) : (
          <>
            <h1>Not connected to a store.</h1>
            <p>
              Run this command from the app folder, one level above <code>frontend</code>, and open the address it
              prints.
            </p>
            <code className="command">swell app dev</code>
          </>
        )}
      </header>

      {storeId && (
        <>
          <div className="cards">
            <CatalogAndCart />
            <StoreUserCard storefront={storefront} />
          </div>
          <p className="hint">
            Start in <code>src/App.tsx</code>. Preview with <code>swell app dev</code> and deploy with{' '}
            <code>swell app push</code> from the app folder.
          </p>
        </>
      )}

      <nav className="resources" aria-label="Developer resources">
        <a href="https://developers.swell.is" target="_blank" rel="noreferrer">
          Swell docs <span aria-hidden="true">↗</span>
        </a>
        <a href="https://react.dev/" target="_blank" rel="noreferrer">
          <img src={reactLogo} alt="" />
          React
        </a>
        <a href="https://vite.dev/" target="_blank" rel="noreferrer">
          <img src={viteLogo} alt="" />
          Vite
        </a>
        <a href="/app-api/hello" target="_blank" rel="noreferrer">
          API route <code>/app-api/hello</code>
        </a>
      </nav>
    </div>
  )
}

export default App
