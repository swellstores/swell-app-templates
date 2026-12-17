import { useLoadOnce } from '../swell'
import Card from './card'

type Viewer = { storeUser: { name?: string } | null; storefront?: boolean; message?: string }

async function getViewer(): Promise<Viewer> {
  const response = await fetch('/app-api/store-user')
  if (!response.ok) throw new Error('Viewer lookup failed')
  return response.json()
}

function DashboardUser() {
  const result = useLoadOnce(getViewer)
  if (!result) return <p>Checking who is viewing…</p>
  if ('failed' in result) return <p>The viewer could not be checked. Please try again.</p>
  const { storeUser, message } = result.data
  if (storeUser) {
    return (
      <p>
        Signed in as <strong>{storeUser.name || 'a store user'}</strong>.{message && ` ${message}`}
      </p>
    )
  }
  return (
    <>
      <p>You’re browsing as a visitor.</p>
      <p>
        Preview a dashboard user with <code>swell app dev --store-user</code>.
      </p>
    </>
  )
}

// Storefront viewers are shoppers. Only a dashboard example needs the Worker lookup.
export default function StoreUserCard({ storefront }: { storefront?: boolean }) {
  return (
    <Card title="Dashboard user" file="worker/index.ts">
      {storefront ? (
        <p>You’re browsing as a shopper. In the dashboard, this card shows the signed-in user.</p>
      ) : (
        <DashboardUser />
      )}
    </Card>
  )
}
