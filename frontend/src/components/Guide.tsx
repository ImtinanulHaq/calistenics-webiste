import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, useSite } from '../services/api'
import type { Item } from '../types'
import { Diagram } from './Illustration'

const groups = ['Push', 'Pull', 'Legs', 'Core']
const anchor = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const education = new Map([
  ['History and development', 'park'],
  ['Training principles', 'pull-up'],
  ['Benefits', 'l-sit'],
  ['Gym training and calisthenics', 'squat'],
  ['Starting and progressing', 'incline'],
  ['Safety and recovery', 'warm-up'],
])

function Lines({ lines }: { lines: string[] }) {
  return (
    <>
      {lines.map((line, i) => {
        const [label, ...text] = line.split(' | ')
        return text.length ? (
          <div className="fact" key={i}>
            <strong>{label}</strong>
            <span>{text.join(' | ')}</span>
          </div>
        ) : (
          <p key={i}>{line}</p>
        )
      })}
    </>
  )
}

function Chapter({ chapter, nutrition }: { chapter: string; nutrition: boolean }) {
  const [main, ...entries] = chapter.split('\n### ')
  const [heading, ...intro] = main.split('\n')
  const { hash } = useLocation()
  const image = education.get(heading)
  return (
    <section className="chapter" id={anchor(heading)}>
      <h2>{heading}</h2>
      {image && <Diagram pose={image} label={heading} />}
      <Lines lines={intro} />
      {entries.map((text, i) => {
        const [name, ...body] = text.split('\n')
        const diet = nutrition && heading === 'Goal-based diet guidance'
        return (
          <details key={i} id={anchor(name)} open={hash === '#' + anchor(name) || undefined}>
            <summary>{name}</summary>
            <Lines lines={body} />
            {diet && (
              <a className="action" href="#nutrition-safety">
                Nutrition safety ↑
              </a>
            )}
          </details>
        )
      })}
    </section>
  )
}

export default function Guide({ item }: { item: Item }) {
  const { items } = useSite()
  const { hash } = useLocation()
  const [group, set] = useState('Push')
  const { data, isError, refetch } = useQuery({
    queryKey: ['reading', item.id],
    queryFn: ({ signal }) =>
      api<Item>('content/' + item.kind + '/' + item.slug, undefined, 'GET', signal),
    staleTime: 0,
    gcTime: 0,
    retry: 1,
  })
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [data, hash])
  if (isError)
    return (
      <p role="alert">
        The guide could not load.{' '}
        <button className="action" onClick={() => refetch()}>
          Try again
        </button>
      </p>
    )
  if (!data) return <p role="status">Loading guide…</p>
  if (!data.guide) return null
  const chapters = data.guide.replace(/^## /, '').split('\n## ')
  const nutrition = item.slug === 'nutrition'
  const exercise = chapters.filter((c) => groups.includes(c.split('\n')[0]))
  const goal = item.kind === 'programs' && item.category === 'Goal'
  const diet = ['strength-development', 'calisthenics-skill-development'].includes(item.slug)
    ? 'calisthenics-performance'
    : item.slug
  return (
    <article className="handbook">
      <p className="eyebrow">Last reviewed · 28 December 2026</p>
      {nutrition && (
        <nav aria-label="Nutrition topics">
          {chapters.map((c, i) => (
            <a key={i} href={'#' + anchor(c.split('\n')[0])}>
              {c.split('\n')[0]}
            </a>
          ))}
        </nav>
      )}
      {chapters.map((chapter, i) => {
        const heading = chapter.split('\n')[0]
        if (exercise.includes(chapter)) {
          if (chapter !== exercise[0]) return null
          return (
            <section key={i}>
              <h2>Exercise library</h2>
              <div className="exerciseSwitch" role="group" aria-label="Movement pattern">
                {exercise
                  .map((c) => c.split('\n')[0])
                  .map((g) => (
                    <button key={g} type="button" aria-pressed={group === g} onClick={() => set(g)}>
                      {g}
                    </button>
                  ))}
              </div>
              <Chapter
                key={group}
                chapter={exercise.find((c) => c.startsWith(group + '\n')) || exercise[0]}
                nutrition={false}
              />
            </section>
          )
        }
        return (
          <div key={i}>
            <Chapter chapter={chapter} nutrition={nutrition} />
            {i === 0 && item.kind === 'programs' && item.steps && (
              <>
                <h2>Weekly plan</h2>
                <ol className="trainingWeek">
                  {item.steps.split('\n').map((line, j) => {
                    const [day, ...session] = line.split(' · ')
                    return (
                      <li key={j}>
                        <strong>{day}</strong>
                        {session.map((s, k) => (
                          <p key={k}>{s}</p>
                        ))}
                      </li>
                    )
                  })}
                </ol>
                {goal && (
                  <>
                    <h3>Choose your exercise level</h3>
                    <nav>
                      {items
                        .filter((i) => i.kind === 'programs' && i.category !== 'Goal')
                        .map((p) => (
                          <Link key={p.id} to={'/programs/' + p.slug}>
                            {p.title}
                          </Link>
                        ))}
                    </nav>
                  </>
                )}
                {items.some((x) => x.kind === 'pages' && x.slug === 'nutrition') && (
                  <Link className="action" to={goal ? '/nutrition#' + diet : '/nutrition'}>
                    Nutrition and sample meals →
                  </Link>
                )}
              </>
            )}
            {heading === 'Common mistakes' && (
              <Link className="action" to="/skills">
                Explore other skills →
              </Link>
            )}
          </div>
        )
      })}
    </article>
  )
}
