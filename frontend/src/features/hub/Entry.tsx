import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { openHub } from '../../app/locality'
import { api } from '../../services/api'
import type { User } from '../../types'

const Hub = lazy(openHub)
export const sessionKey = ['training-session']

function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) =>
      api<{ user: User | null }>('hub/auth/session', undefined, 'GET', signal),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
}

export type TrainingSession = ReturnType<typeof useSession>

// Only a committed route starts authentication. Link intent warms code alone.
export function Entry() {
  const session = useSession()
  return (
    <Suspense
      fallback={
        <div className="hubOpening" role="status">
          Opening Performance Hub…
        </div>
      }
    >
      <Hub session={session} />
    </Suspense>
  )
}
