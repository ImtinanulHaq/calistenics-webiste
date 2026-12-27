import { Link } from 'react-router-dom'
import { MessageCircle, Mail, ArrowUpRight, Users } from 'lucide-react'
import { useSite } from '../services/api'
import type { Item } from '../types'

export function Contacts({ product, athlete }: { product?: Item; athlete?: Item }) {
  const site = useSite()
  const { whatsapp, instagram, facebook } = athlete || site
  const message = product
    ? 'I would like to order ' +
      product.title +
      (product.price ? ' (PKR ' + product.price + ')' : '') +
      '. Please confirm availability, payment and delivery. ' +
      window.location.origin +
      '/shop/' +
      product.slug
    : ''
  const instructions =
    product && site.items.find((x) => x.kind === 'pages' && x.slug === 'shop')?.details
  const wa = whatsapp?.replace(/\D/g, '')
  const ig = instagram && !instagram.includes('/your_community')
  const fb = facebook && !facebook.includes('/your_community')
  const mail = site.contact && !site.contact.endsWith('.example') && !site.contact.endsWith('.test')
  if (athlete && !wa && !ig && !fb) return null
  return (
    <div className="contactBlock">
      {instructions && <p style={{ whiteSpace: 'pre-line' }}>{instructions}</p>}
      <div className="buttons">
        {wa && (
          <a
            className="btn"
            href={'https://wa.me/' + wa + (message ? '?text=' + encodeURIComponent(message) : '')}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={18} />
            {product ? 'Order on ' : ''}WhatsApp{' '}
            {athlete || product ? '' : '+' + wa.replace(/^(92)(\d{3})(\d+)$/, '$1 $2 $3')}
          </a>
        )}
        {ig && (
          <a className="btn outlineBtn" href={instagram} target="_blank" rel="noopener noreferrer">
            {product ? 'Order on ' : ''}Instagram <ArrowUpRight size={17} />
          </a>
        )}
        {!product && fb && (
          <a className="btn outlineBtn" href={facebook} target="_blank" rel="noopener noreferrer">
            Facebook <ArrowUpRight size={17} />
          </a>
        )}
        {!athlete && mail && (
          <a
            className="btn outlineBtn"
            href={
              'mailto:' +
              site.contact +
              '?subject=' +
              encodeURIComponent(
                product ? 'Order enquiry · ' + product.title : 'Joining The Cali Crew',
              )
            }
          >
            <Mail size={18} />
            {site.contact}
          </a>
        )}
        {!athlete &&
          !product &&
          site.items
            .filter((x) => x.kind === 'social')
            .map((x) => (
              <a className="action" href={x.link} key={x.id}>
                {x.title}
              </a>
            ))}
        {!athlete && location.pathname !== '/contact' && (!product || (!wa && !ig)) && (
          <Link className="action" to="/contact">
            Contact form <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
    </div>
  )
}
export function Badges({ item }: { item: Item }) {
  return (
    <div className="skillTags" aria-label="Skills unlocked">
      {item.steps
        .split(/[,\n]/)
        .map((v) => v.trim())
        .filter(Boolean)
        .map((v, i) => (
          <span key={i}>{v}</span>
        ))}
    </div>
  )
}
export function DirectoryCount({ count }: { count: number }) {
  return (
    <div className="memberCount">
      <Users />
      <strong>{count}</strong>
      <h2>Community {count === 1 ? 'member' : 'members'}</h2>
    </div>
  )
}
