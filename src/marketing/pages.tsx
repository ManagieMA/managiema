import {
  appHref,
  href,
  tools,
  toolIcons,
  type ToolSlug,
} from './content'
import { useApp } from './context'
import {
  Accordion,
  Badge,
  ContactForm,
  Cta,
  DashboardMockup,
  FinalCta,
  PageHero,
  PlanCards,
  Reveal,
  SectionHead,
  StepsGrid,
  ToolCard,
  ToolVisual,
  ToolsBento,
} from './components'
import { Icon } from './icons'
import { BrandMark } from './Logo'

export function HomePage() {
  const { t, locale } = useApp()
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <Reveal>
              <span className="hero-mark" aria-hidden="true">
                <BrandMark animated />
              </span>
              <Badge>{t.home.overline}</Badge>
              <h1>{t.home.title}</h1>
              <p className="lead">{t.home.lead}</p>
              <div className="hero-ctas">
                <Cta to={appHref} native size="lg" arrow>
                  {t.home.ctaPrimary}
                </Cta>
                <Cta to={href(locale, '/tools')} variant="secondary" size="lg">
                  {t.home.ctaSecondary}
                </Cta>
              </div>
              <ul className="trust">
                {t.home.trust.map((item) => (
                  <li key={item}>
                    <Icon name="check" size={16} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
          <Reveal className="hero-visual" delay={120}>
            <div className="arch-back" aria-hidden="true" />
            <div className="arch-frame">
              <DashboardMockup />
            </div>
          </Reveal>
        </div>
      </section>

      <ToolsBento />

      <section className="section section-mist" id="how">
        <div className="container">
          <SectionHead overline={t.home.howOverline} title={t.home.howTitle} lead={t.home.howLead} />
          <StepsGrid steps={t.home.steps} />
        </div>
      </section>

      <section className="section" id="deep">
        <div className="container deep-list">
          {t.home.deep.map((dive, i) => (
            <div className={`deep-row${i % 2 === 1 ? ' alt' : ''}`} key={dive.title}>
              <Reveal className="deep-copy">
                <Badge>{dive.overline}</Badge>
                <h2>{dive.title}</h2>
                <p className="section-lead">{dive.lead}</p>
                <ul className="check-list">
                  {dive.bullets.map((bullet) => (
                    <li key={bullet}>
                      <span className="check-dot" aria-hidden="true">
                        <Icon name="check" size={16} />
                      </span>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
                <a className="text-link" href={href(locale, `/tools/${dive.tool}`)}>
                  <span>{dive.link}</span>
                  <Icon name="arrow-right" size={16} className="arrow-dir" />
                </a>
              </Reveal>
              <Reveal className="deep-art" delay={100}>
                <ToolVisual slug={dive.tool} />
              </Reveal>
            </div>
          ))}
        </div>
      </section>

      <section className="section section-mist" id="pricing">
        <div className="container">
          <SectionHead
            overline={t.home.pricingOverline}
            title={t.home.pricingTitle}
            lead={t.home.pricingLead}
          />
          <PlanCards />
          <Reveal className="center-cta">
            <a className="text-link" href={href(locale, '/pricing')}>
              <span>{t.home.pricingLink}</span>
              <Icon name="arrow-right" size={16} className="arrow-dir" />
            </a>
          </Reveal>
        </div>
      </section>

      <section className="section" id="faq">
        <div className="container faq-grid">
          <SectionHead overline={t.home.faqOverline} title={t.home.faqTitle} />
          <Reveal delay={80}>
            <Accordion items={t.home.faq} />
          </Reveal>
        </div>
      </section>

      <FinalCta
        title={t.home.ctaTitle}
        text={t.home.ctaText}
        button={t.home.ctaButton}
        contact={t.home.ctaContact}
      />
    </>
  )
}

export function ToolsPage() {
  const { t, locale } = useApp()
  return (
    <>
      <PageHero overline={t.toolsIndex.overline} title={t.toolsIndex.title} lead={t.toolsIndex.lead} />
      <section className="section">
        <div className="container">
          <div className="bento">
            {tools.map((slug, i) => (
              <ToolCard key={slug} slug={slug} delay={i * 60} />
            ))}
          </div>
          <Reveal className="tools-note">
            <p>{t.toolsIndex.note}</p>
            <Cta to={appHref} native size="md" arrow>
              {t.toolPages[tools[0]].cta}
            </Cta>
          </Reveal>
        </div>
      </section>
      <FinalCta title={t.home.ctaTitle} text={t.home.ctaText} button={t.home.ctaButton} />
    </>
  )
}

export function ToolPage({ slug }: { slug: ToolSlug }) {
  const { t, locale } = useApp()
  const copy = t.toolPages[slug]
  const related = tools.filter((item) => item !== slug).slice(0, 2)
  return (
    <>
      <PageHero overline={t.toolsIndex.overline} title={copy.name} lead={copy.lead}>
        <a className="text-link back-link" href={href(locale, '/tools')}>
          <Icon name="arrow-left" size={16} className="arrow-dir-flip" />
          <span>{t.common.backToTools}</span>
        </a>
      </PageHero>

      <section className="section">
        <div className="container tool-detail-grid">
          <Reveal className="deep-copy">
            <span className="icon-tile">
              <Icon name={toolIcons[slug]} size={24} />
            </span>
            <h2>{copy.whatTitle}</h2>
            <p className="section-lead">{copy.what}</p>
            <ul className="check-list">
              {copy.bullets.map((bullet) => (
                <li key={bullet}>
                  <span className="check-dot" aria-hidden="true">
                    <Icon name="check" size={16} />
                  </span>
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal className="deep-art" delay={100}>
            <ToolVisual slug={slug} />
          </Reveal>
        </div>
      </section>

      <section className="section section-mist">
        <div className="container">
          <SectionHead overline={copy.name} title={copy.howTitle} />
          <StepsGrid steps={copy.steps} />
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="related-title">{copy.relatedTitle}</h2>
          <div className="related-grid">
            {related.map((item, i) => (
              <ToolCard key={item} slug={item} delay={i * 60} />
            ))}
          </div>
          <Reveal className="center-cta">
            <Cta to={appHref} native size="lg" arrow>
              {copy.cta}
            </Cta>
          </Reveal>
        </div>
      </section>

      <FinalCta title={t.home.ctaTitle} text={t.home.ctaText} button={t.home.ctaButton} />
    </>
  )
}

export function PricingPage() {
  const { t, locale } = useApp()
  return (
    <>
      <PageHero overline={t.pricing.overline} title={t.pricing.title} lead={t.pricing.lead} />
      <section className="section section-tight">
        <div className="container">
          <PlanCards />

          <Reveal className="compare-block">
            <h2>{t.pricing.compareTitle}</h2>
            <div className="table-scroll" role="region" aria-label={t.pricing.compareTitle} tabIndex={0}>
              <table className="compare-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">{t.pricing.compareTitle}</span>
                    </th>
                    {(['essentiel', 'pro', 'business'] as const).map((id) => (
                      <th scope="col" key={id}>
                        {t.plans.items[id].name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.pricing.compareRows.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>
                      {row.values.map((value, i) => (
                        <td key={i} className="num">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="compare-note">{t.pricing.compareNote}</p>
          </Reveal>
        </div>
      </section>

      <section className="section section-mist">
        <div className="container faq-grid">
          <SectionHead overline={t.pricing.overline} title={t.pricing.notesTitle} />
          <Reveal delay={80}>
            <Accordion items={t.pricing.notes} />
          </Reveal>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <Reveal className="pricing-help">
            <h2>{t.pricing.ctaTitle}</h2>
            <p className="section-lead">{t.pricing.ctaText}</p>
            <Cta to={href(locale, '/contact')} variant="primary" size="lg" arrow>
              {t.pricing.ctaButton}
            </Cta>
          </Reveal>
        </div>
      </section>

      <FinalCta title={t.home.ctaTitle} text={t.home.ctaText} button={t.home.ctaButton} />
    </>
  )
}

export function AboutPage() {
  const { t, locale } = useApp()
  const principleIcons = ['store', 'shield', 'globe'] as const
  return (
    <>
      <PageHero overline={t.about.overline} title={t.about.title} lead={t.about.lead} />
      <section className="section">
        <div className="container about-grid">
          <Reveal className="about-what">
            <h2>{t.about.whatTitle}</h2>
            <p className="section-lead">{t.about.what}</p>
          </Reveal>
          <Reveal className="about-info" delay={80}>
            <h2>{t.about.infoTitle}</h2>
            <dl className="info-list">
              {t.about.info.map((row) => (
                <div className="info-row" key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>
      </section>

      <section className="section section-mist">
        <div className="container">
          <SectionHead overline={t.about.overline} title={t.about.principlesTitle} />
          <div className="principles">
            {t.about.principles.map((item, i) => (
              <Reveal key={item.title} delay={i * 60}>
                <article className="principle-card">
                  <span className="icon-tile">
                    <Icon name={principleIcons[i]} size={24} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <Reveal className="pricing-help">
            <h2>{t.about.ctaTitle}</h2>
            <p className="section-lead">{t.about.ctaText}</p>
            <div className="hero-ctas">
              <Cta to={appHref} native size="lg" arrow>
                {t.about.ctaButton}
              </Cta>
              <Cta to={href(locale, '/contact')} variant="secondary" size="lg">
                {t.nav.contact}
              </Cta>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  )
}

export function ContactPage() {
  const { t } = useApp()
  const m = t.contact
  return (
    <>
      <PageHero overline={m.overline} title={m.title} lead={m.lead} />
      <section className="section">
        <div className="container contact-grid">
          <Reveal className="contact-info">
            <ul className="contact-list">
              <li>
                <span className="icon-tile">
                  <Icon name="mail" size={22} />
                </span>
                <div>
                  <h2>{m.emailLabel}</h2>
                  <a href={`mailto:${t.common.email}`}>{t.common.email}</a>
                </div>
              </li>
              <li>
                <span className="icon-tile">
                  <Icon name="message" size={22} />
                </span>
                <div>
                  <h2>{m.whatsappLabel}</h2>
                  <p className="placeholder-text">{t.common.whatsapp}</p>
                </div>
              </li>
              <li>
                <span className="icon-tile">
                  <Icon name="store" size={22} />
                </span>
                <div>
                  <h2>{m.locationLabel}</h2>
                  <p>{m.location}</p>
                </div>
              </li>
              <li>
                <span className="icon-tile">
                  <Icon name="clock" size={22} />
                </span>
                <div>
                  <h2>{m.hoursLabel}</h2>
                  <p className="placeholder-text">{m.hours}</p>
                </div>
              </li>
            </ul>
          </Reveal>
          <Reveal delay={80}>
            <ContactForm />
          </Reveal>
        </div>
      </section>
    </>
  )
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const { t, locale } = useApp()
  const copy = t.legal[kind]
  return (
    <>
      <PageHero overline={copy.overline} title={copy.title} />
      <section className="section section-tight">
        <div className="container legal-layout">
          <Reveal className="legal-body">
            <p className="lead">{copy.intro}</p>
            {copy.sections.map((section) => (
              <section className="legal-section" key={section.title}>
                <h2>{section.title}</h2>
                <p>{section.body}</p>
              </section>
            ))}
            <p className="legal-switch">
              {kind === 'privacy' ? (
                <a className="text-link" href={href(locale, '/legal/terms')}>
                  <span>{t.footer.terms}</span>
                  <Icon name="arrow-right" size={16} className="arrow-dir" />
                </a>
              ) : (
                <a className="text-link" href={href(locale, '/legal/privacy')}>
                  <span>{t.footer.privacy}</span>
                  <Icon name="arrow-right" size={16} className="arrow-dir" />
                </a>
              )}
            </p>
          </Reveal>
        </div>
      </section>
    </>
  )
}

export function NotFoundPage() {
  const { t, locale } = useApp()
  return (
    <section className="not-found">
      <div className="container not-found-inner">
        <svg className="nf-art" viewBox="0 0 300 280" aria-hidden="true" focusable="false" fill="none">
          <path d="M40 280V130a110 110 0 0 1 220 0v150H40Z" fill="var(--blue-50)" />
          <path
            d="M78 280V140a72 72 0 0 1 144 0v140H78Z"
            fill="var(--white)"
            stroke="var(--blue-200)"
            strokeWidth="2"
          />
          <path
            d="M150 106a26 26 0 0 1 52 0v42"
            stroke="var(--saffron)"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M98 148v-42a26 26 0 0 1 52 0v42"
            stroke="var(--ink)"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <Reveal className="not-found-copy">
          <Badge>{t.notFound.overline}</Badge>
          <h1>{t.notFound.title}</h1>
          <p className="lead">{t.notFound.text}</p>
          <div className="hero-ctas">
            <Cta to={href(locale)} size="lg" arrow>
              {t.notFound.home}
            </Cta>
            <Cta to={href(locale, '/tools')} variant="secondary" size="lg">
              {t.notFound.tools}
            </Cta>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
