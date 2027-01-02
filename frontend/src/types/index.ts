export type Asset = {
  fit?: 'auto' | 'contain' | 'cover'
  zoom?: number
  placements?: string[]
  id: string
  file: string
  small: string
  alt: string
  x: number
  y: number
  description: string
  slot: string
}
export type Item = {
  id: string
  title: string
  body: string
  slug: string
  kind: string
  link: string
  steps: string
  details: string
  category: string
  image_data?: Asset
  extra_data: Asset[]
  starts: string
  capacity: number
  location: string
  featured: boolean
  sample: boolean
  price: string
  shortcode: string
  has_guide?: boolean
  guide?: string
  has_pdf: boolean
  available: boolean
  slide_order?: string[]
  video?: string
  video_data?: Asset
  whatsapp: string
  instagram: string
  facebook: string
  published: boolean
  deleted: boolean
}
export type Person = { id: string; name: string; bio: string }
export type User = Person & {
  created?: string
  role: string
  email: string
  age: number
  consent: boolean
  approved: boolean
  totp: boolean
}
export type Site = {
  imageLimits?: { mb: number; mp: number }
  name: string
  tagline: string
  location: string
  contact: string
  copyright: string
  maps: string
  user: User | null
  assets: Record<string, Asset>
  items: Item[]
  whatsapp: string
  instagram: string
  facebook: string
}
