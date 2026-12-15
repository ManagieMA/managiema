import { createRoot } from 'react-dom/client'
import { Icon } from './icons'
import { Logo } from './Logo'
import './landing.css'

const features = [
  {
    icon: 'layers',
    title: 'Stock en temps réel',
    text: 'Suivez chaque article, sa quantité et sa valeur, du comptoir à la réserve.',
  },
  {
    icon: 'alert',
    title: 'Alertes de seuil',
    text: 'Sachez quoi commander avant la rupture. Les articles bas remontent en premier.',
  },
  {
    icon: 'receipt',
    title: 'Ventes et factures',
    text: 'Enregistrez vos ventes et suivez les factures payées, en attente ou en retard.',
  },
  {
    icon: 'truck',
    title: 'Clients et fournisseurs',
    text: 'Gardez les coordonnées de vos partenaires et l’historique de leurs commandes.',
  },
  {
    icon: 'chart',
    title: 'Rapports clairs',
    text: 'Vos meilleures ventes et la valeur du stock en un coup d’œil.',
  },
  {
    icon: 'globe',
    title: 'Trois langues',
    text: 'Travaillez en français, en anglais ou en arabe, avec un affichage adapté.',
  },
]

const steps = [
  {
    n: '01',
    title: 'Créez votre catalogue',
    text: 'Ajoutez vos produits, leurs prix et vos fournisseurs.',
  },
  {
    n: '02',
    title: 'Vendez et suivez',
    text: 'Chaque vente et chaque mouvement met le stock à jour.',
  },
  {
    n: '03',
    title: 'Décidez avec les rapports',
    text: 'Repérez les ruptures et les meilleures ventes, puis commandez au bon moment.',
  },
]

const plans = [
  {
    name: 'Essentiel',
    price: '0',
    period: 'DH / mois',
    text: 'Pour démarrer avec une seule boutique.',
    featured: false,
    items: ['1 boutique', '50 produits', '1 utilisateur', 'Alertes de stock'],
  },
  {
    name: 'Pro',
    price: '299',
    period: 'DH / mois',
    text: 'Pour les commerces qui veulent aller plus vite.',
    featured: true,
    items: ['3 boutiques', 'Produits illimités', '5 utilisateurs', 'Ventes, factures et rapports', 'Support par WhatsApp'],
  },
  {
    name: 'Business',
    price: '799',
    period: 'DH / mois',
    text: 'Pour les enseignes avec plusieurs points de vente.',
    featured: false,
    items: ['Boutiques illimitées', 'Utilisateurs illimités', 'Export comptable', 'Formation de l’équipe', 'Accompagnement dédié'],
  },
]

function Preview() {
  return (
    <div className="lp-preview" aria-hidden="true">
      <div className="lp-preview-bar">
        <span className="lp-dot" />
        <span className="lp-dot" />
        <span className="lp-dot" />
        <span className="lp-preview-url">managie.ma/app</span>
      </div>
      <div className="lp-preview-body">
        <div className="lp-preview-kpis">
          <div className="lp-mini-card">
            <span>Valeur du stock</span>
            <strong>12 363 DH</strong>
            <em>+4,2 % cette semaine</em>
          </div>
          <div className="lp-mini-card">
            <span>Alertes de stock</span>
            <strong>6</strong>
            <em className="warn">À réapprovisionner</em>
          </div>
        </div>
        <div className="lp-mini-card">
          <span>Alertes de stock</span>
          {[
            ['Sucre Cosumar 1kg', 20],
            ['Yaourt Jaouda x8', 26],
            ['Eau Sidi Ali 1.5L', 32],
          ].map(([name, width]) => (
            <div className="lp-alert-row" key={name as string}>
              <b>{name}</b>
              <i>
                <u style={{ width: `${width}%` }} />
              </i>
              <em>Commander</em>
            </div>
          ))}
        </div>
        <div className="lp-mini-card">
          <span>Meilleures ventes</span>
          {[
            ['Coca-Cola 1.5L', 92],
            ['Thé Sultan 200g', 73],
            ['Farine Marion 10kg', 58],
          ].map(([name, width]) => (
            <div className="lp-bar-row" key={name as string}>
              <b>{name}</b>
              <i>
                <u style={{ width: `${width}%` }} />
              </i>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Landing() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <a className="lp-logo" href="/" aria-label="managie.ma">
          <Logo size={24} />
        </a>
        <nav className="lp-links" aria-label="Navigation du site">
          <a href="#fonctionnalites">Fonctionnalités</a>
          <a href="#etapes">Comment ça marche</a>
          <a href="#tarifs">Tarifs</a>
          <a href="#contact">Contact</a>
        </nav>
        <a className="lp-btn" href="/app">
          Ouvrir la démo
        </a>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-text">
            <span className="lp-badge">
              <span className="lp-badge-dot" />
              Gestion de stock pour les commerces marocains
            </span>
            <h1>
              Gérez votre stock.
              <br />
              Vendez <span>plus sereinement.</span>
            </h1>
            <p>
              managie.ma aide les commerces marocains à suivre leur stock, leurs ventes et leurs
              factures depuis un tableau de bord simple et rapide.
            </p>
            <div className="lp-cta">
              <a className="lp-btn lg" href="/app">
                Essayer la démo gratuite
                <Icon name="arrowUp" size={16} className="lp-arrow" />
              </a>
              <a className="lp-btn ghost lg" href="#tarifs">
                Voir les tarifs
              </a>
            </div>
            <ul className="lp-trust">
              <li>
                <Icon name="check" size={15} /> Sans installation
              </li>
              <li>
                <Icon name="check" size={15} /> Prix en dirham (DH)
              </li>
              <li>
                <Icon name="check" size={15} /> Français · English · العربية
              </li>
            </ul>
          </div>
          <div className="lp-hero-visual">
            <div className="lp-glow" />
            <Preview />
          </div>
        </section>

        <section className="lp-strip" aria-label="Points clés">
          <div>
            <strong>100 %</strong>
            <span>pensé pour le Maroc</span>
          </div>
          <div>
            <strong>3</strong>
            <span>langues, dont l’arabe</span>
          </div>
          <div>
            <strong>0 DH</strong>
            <span>pour commencer</span>
          </div>
          <div>
            <strong>24 h</strong>
            <span>pour être opérationnel</span>
          </div>
        </section>

        <section className="lp-section" id="fonctionnalites">
          <p className="lp-eyebrow">Fonctionnalités</p>
          <h2>Tout ce qu’il faut pour tenir votre stock</h2>
          <p className="lp-lead">
            Un seul outil pour le stock, les ventes et les partenaires de votre commerce.
          </p>
          <div className="lp-grid">
            {features.map((feature) => (
              <article className="lp-card" key={feature.title}>
                <span className="lp-icon">
                  <Icon name={feature.icon} size={20} />
                </span>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section lp-steps" id="etapes">
          <p className="lp-eyebrow">Comment ça marche</p>
          <h2>Opérationnel en trois étapes</h2>
          <div className="lp-grid three">
            {steps.map((step) => (
              <article className="lp-card step" key={step.n}>
                <span className="lp-step-n">{step.n}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section" id="tarifs">
          <p className="lp-eyebrow">Tarifs</p>
          <h2>Des prix simples, en dirham</h2>
          <p className="lp-lead">Annulez quand vous voulez. Le premier palier est gratuit pour toujours.</p>
          <div className="lp-plans">
            {plans.map((plan) => (
              <article className={`lp-plan${plan.featured ? ' featured' : ''}`} key={plan.name}>
                {plan.featured ? <span className="lp-plan-tag">Le plus choisi</span> : null}
                <h3>{plan.name}</h3>
                <p className="lp-plan-price">
                  <strong>{plan.price}</strong>
                  <span>{plan.period}</span>
                </p>
                <p className="lp-plan-text">{plan.text}</p>
                <ul>
                  {plan.items.map((item) => (
                    <li key={item}>
                      <Icon name="check" size={15} /> {item}
                    </li>
                  ))}
                </ul>
                <a className={`lp-btn${plan.featured ? '' : ' ghost'} full`} href="/app">
                  {plan.featured ? 'Essayer Pro' : 'Essayer la démo'}
                </a>
              </article>
            ))}
          </div>
        </section>

        <section className="lp-band">
          <div>
            <h2>Prêt à simplifier votre stock ?</h2>
            <p>Essayez la démo maintenant. Aucune carte bancaire n’est demandée.</p>
          </div>
          <a className="lp-btn light lg" href="/app">
            Ouvrir la démo
            <Icon name="arrowUp" size={16} className="lp-arrow" />
          </a>
        </section>
      </main>

      <footer className="lp-footer" id="contact">
        <div className="lp-footer-top">
          <div>
            <Logo size={22} />
            <p>
              Gestion de stock et de ventes pour les commerces marocains. Conçu à Casablanca, au
              service des boutiques, épiceries et grossistes du Royaume.
            </p>
          </div>
          <div className="lp-footer-cols">
            <div>
              <h4>Produit</h4>
              <a href="#fonctionnalites">Fonctionnalités</a>
              <a href="#etapes">Comment ça marche</a>
              <a href="#tarifs">Tarifs</a>
              <a href="/app">Ouvrir la démo</a>
            </div>
            <div>
              <h4>Contact</h4>
              <a href="mailto:contact@managie.ma">contact@managie.ma</a>
              <span>Casablanca, Maroc</span>
              <span>AR · EN · FR</span>
            </div>
          </div>
        </div>
        <div className="lp-footer-bottom">
          <span>MANAGIE.MA © 2026</span>
          <span>Fait au Maroc, pour les commerçants marocains.</span>
        </div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Landing />)
