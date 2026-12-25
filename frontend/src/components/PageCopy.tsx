import type { Item } from '../types'
import { Photo } from './Common'

export function PageCopy({ page, image = false }: { page?: Item; image?: boolean }) {
  if (!page) return null
  return (
    <>
      {page.body && <p>{page.body}</p>}
      {page.details?.split('\n\n').map((block, i) => {
        const [heading, ...body] = block.split('\n')
        return body.length ? (
          <div className="reading" key={i}>
            <h3>{heading}</h3>
            <p>{body.join(' ')}</p>
          </div>
        ) : (
          <p key={i}>{heading}</p>
        )
      })}
      {image && page.image_data && (
        <div className="storyPhoto">
          <Photo asset={page.image_data} />
        </div>
      )}
      {page.extra_data?.map((asset) => (
        <div key={asset.id} className="storyPhoto">
          <Photo asset={asset} />
        </div>
      ))}
    </>
  )
}
