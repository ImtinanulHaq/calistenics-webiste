import {
  CalendarDays,
  ClipboardList,
  Dumbbell,
  Image as ImageIcon,
  MapPin,
  Package,
  Film,
  Trophy,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import './content-placeholder.css'

const icons = new Map<string, LucideIcon>([
  ['athletes', UserRound],
  ['community', UserRound],
  ['shop', Package],
  ['events', CalendarDays],
  ['reels', Film],
  ['locations', MapPin],
  ['programs', ClipboardList],
  ['skills', Dumbbell],
  ['movements', Dumbbell],
  ['achievements', Trophy],
])

// Rendered locally. This never becomes a Media entry or an image URL.
export function ContentPlaceholder({ kind }: { kind: string }) {
  const Icon = icons.get(kind) ?? ImageIcon
  return (
    <div
      className="contentPlaceholder"
      data-kind={kind}
      role="img"
      aria-label={Icon === UserRound ? 'Default profile avatar' : 'No image provided'}
    >
      <Icon aria-hidden strokeWidth={1.45} />
    </div>
  )
}
