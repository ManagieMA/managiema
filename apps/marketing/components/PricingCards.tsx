import Link from 'next/link'
import { centimes } from '@managie/domain'
import { featuredPlan, formatMoney, href, planIds, planPrices, type Locale } from '../content'
import type { Messages } from '../lib/messages'
import { IconCheck } from './Icons'

type Props = { locale: Locale; messages: Messages }

export function PricingCards({ locale, messages }: Props) {
  const p = messages.plans
  const b = messages.billing
  return (
    <div>
      <div className="pricing-grid" style={{ marginTop: 28 }}>
        {planIds.map((id) => {
          const plan = p.items[id]
          const featured = id === featuredPlan
          const price = planPrices[id]
          return (
            <article key={id} className={featured ? 'plan-card featured' : 'plan-card'}>
              {featured ? <span className="badge plan-badge">{p.featuredBadge}</span> : null}
              <h3 className="plan-name">{plan.name}</h3>
              <p className="plan-desc">{plan.text}</p>
              <div className="plan-price">
                <span className="plan-amount">{formatMoney(centimes(price * 100), locale)}</span>
                <span className="plan-unit">{b.perMonth}</span>
              </div>
              <ul className="plan-features">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <span className="check-icon" aria-hidden="true">
                      <IconCheck />
                    </span>
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <Link
                href={href(locale, '/contact')}
                className={featured ? 'btn btn-primary' : 'btn btn-secondary'}
              >
                {plan.cta}
              </Link>
            </article>
          )
        })}
      </div>
      <p className="billing-note">{b.note}</p>
    </div>
  )
}
