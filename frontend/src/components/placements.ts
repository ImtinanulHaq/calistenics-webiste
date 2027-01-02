// Reference viewports 1440 × 900 and 390 × 844. Variable frames mirror
// .wrap, .split, .heroInner and .storyPhoto in site.css.
type View = { name: string; ratio: number; mobile?: boolean }
const desktop = (ratio: number): View => ({ name: 'Desktop', ratio })
const phone = (ratio: number): View => ({ name: 'Mobile', ratio, mobile: true })
const style = getComputedStyle(document.documentElement)
const layout = (key: string) => Number(style.getPropertyValue('--photo-' + key))
const storyWidth = (((1440 * layout('wrap')) / 100) * (100 - layout('gap'))) / 200
const storyHeight = (1440 * layout('story')) / 100
const mobileStory = phone((390 * layout('narrow')) / 100 / layout('story-mobile'))
const story = [desktop(storyWidth / storyHeight), mobileStory]
const heroWidth = (1440 * (100 - layout('hero-left'))) / 100
const card = [desktop(layout('card')), phone(layout('mobile'))]
const directory = [{ name: 'Directory', ratio: layout('directory') }]
const detail = { name: 'Detail · original ratio', ratio: 0 }
const hub = { name: 'Hub library', ratio: layout('hub') }
const wide = [desktop(layout('card')), phone(layout('wide')), detail]
export const placements = {
  hero: {
    title: 'Homepage hero & slides',
    width: Math.round(heroWidth),
    views: [
      desktop(heroWidth / ((1440 * layout('hero-height')) / 100)),
      phone(390 / ((layout('hero-mobile') / 100) * 844)),
    ],
  },
  about: { title: 'Homepage · About Us', width: Math.round(storyWidth), views: story },
  story: { title: 'Story & split page', width: Math.round(storyWidth), views: story },
  page: {
    title: 'Page & gallery',
    width: 720,
    views: [desktop(720 / storyHeight), mobileStory],
  },
  card: { title: 'Collection card', width: 568, views: [...card, detail] },
  program: { title: 'Training program', width: 568, views: [...card, detail, hub] },
  movement: { title: 'Movements', width: 568, views: [wide[0], wide[1], hub] },
  tile: { title: 'Location, activity or achievement', width: 568, views: card },
  skill: { title: 'Skills', width: 568, views: [...wide, hub] },
  product: { title: 'Product & gallery', width: 568, views: wide },
  athlete: {
    title: 'Athlete',
    width: 600,
    views: [...directory, { name: 'Profile', ratio: layout('athlete') }],
  },
  community: { title: 'Community member', width: 480, views: directory },
  reel: { title: 'Reel cover', width: 640, views: [{ name: 'Player', ratio: layout('reel') }] },
  logo: { title: 'Site logo', width: 38, views: [{ name: 'Navigation', ratio: 1 }] },
  library: { title: 'Media library · choose a preview', width: 720, views: [detail] },
}
export type Placement = keyof typeof placements
export function placementFor(path: string): Placement {
  const [kind, slug] = path.split('/')
  switch (kind) {
    case 'homepage':
      return slug === 'hero' ? 'hero' : slug === 'about' ? 'about' : 'story'
    case 'settings':
      return slug === 'logo' ? 'logo' : 'library'
    case 'pages':
      return slug === 'calisthenics' ? 'page' : 'story'
    case 'programs':
      return 'program'
    case 'movements':
      return 'movement'
    case 'skills':
      return 'skill'
    case 'community':
      return 'community'
    case 'athletes':
      return 'athlete'
    case 'shop':
      return 'product'
    case 'reels':
      return 'reel'
    case 'locations':
    case 'activities':
    case 'achievements':
      return 'tile'
    case 'events':
      return 'card'
    default:
      return 'library'
  }
}
