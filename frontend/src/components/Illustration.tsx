import type { Item } from '../types'
import { Photo } from './Common'

const skillNames = new Set(
  'planche front-lever back-lever human-flag handstand handstand-push-up 90-degree-push-up muscle-up front-lever-pull-up l-sit v-sit pistol-squat dragon-flag elbow-lever one-arm-pull-up frog-stand skin-the-cat nordic-curl handstand-walk'.split(
    ' ',
  ),
)
const programs = new Map([
  ['totally-beginner', 'incline'],
  ['weight-loss', 'squat'],
  ['weight-gain', 'pull-up'],
  ['muscle-building', 'push-up'],
  ['general-fitness', 'park'],
  ['strength-development', 'one-arm-pull-up'],
  ['calisthenics-skill-development', 'handstand'],
])
export function Diagram({ pose, label }: { pose: string; label?: string }) {
  return (
    <img
      className="formDiagram"
      width={640}
      height={400}
      src={'/assets/form-v1/' + pose + '.svg'}
      loading="lazy"
      decoding="async"
      alt={
        (label || pose.replaceAll('-', ' ')) +
        ' · ' +
        pose.replaceAll('-', ' ') +
        ' technique illustration'
      }
    />
  )
}
export function EntryPicture({ item, thumbnail = false }: { item: Item; thumbnail?: boolean }) {
  const asset = item.image_data || (thumbnail ? item.extra_data[0] : undefined)
  if (item.kind === 'athletes' && item.body && item.details && !asset && !item.extra_data.length) {
    return (
      <div className="crewInitials" aria-hidden="true">
        {item.title
          .split(/\s+/)
          .map((word) => word[0])
          .join('')
          .slice(0, 3)}
      </div>
    )
  }
  if (
    item.kind === 'skills' &&
    item.has_guide &&
    skillNames.has(item.slug) &&
    (!asset || asset.slot === 'skills-' + item.slug)
  ) {
    return <Diagram pose={item.slug} label={item.title} />
  }
  const training = item.kind === 'programs' && programs.get(item.slug)
  if (training && !asset && !item.extra_data.length && item.has_guide)
    return <Diagram pose={training} />
  return (
    <Photo
      thumbnail={thumbnail}
      asset={asset}
      fallback={item.extra_data.length ? undefined : item.kind}
    />
  )
}
