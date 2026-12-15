import type { PlanId, ToolSlug } from '../content'

export type Step = { title: string; text: string }
export type FaqItem = { q: string; a: string }

export type ToolCopy = {
  name: string
  tagline: string
  lead: string
  whatTitle: string
  what: string
  bullets: string[]
  howTitle: string
  steps: Step[]
  relatedTitle: string
  cta: string
}

export type PlanCopy = {
  name: string
  text: string
  features: string[]
  cta: string
}

export type LegalCopy = {
  overline: string
  title: string
  intro: string
  sections: { title: string; body: string }[]
}

const fr = {
  meta: {
    home: {
      title: 'managie.ma — Gestion de stock et de ventes pour les commerces au Maroc',
      description:
        'managie.ma réunit votre stock, vos ventes, vos factures et vos fournisseurs dans un seul tableau de bord, en français, en arabe et en anglais.',
    },
    tools: {
      title: 'Les outils — managie.ma',
      description:
        'Stock, ventes et factures, clients et fournisseurs, rapports : découvrez les quatre outils de managie.ma pour les commerces au Maroc.',
    },
    pricing: {
      title: 'Tarifs — managie.ma',
      description:
        'Des prix simples en dirhams : Essentiel gratuit, Pro à 299 DH par mois, Business à 799 DH par mois.',
    },
    about: {
      title: 'À propos — managie.ma',
      description:
        'managie.ma est une application de gestion de stock et de ventes conçue pour les commerces au Maroc.',
    },
    contact: {
      title: 'Contact — managie.ma',
      description:
        'Une question sur managie.ma ? Écrivez-nous à contact@managie.ma ou envoyez-nous un message.',
    },
    privacy: {
      title: 'Politique de confidentialité — managie.ma',
      description: 'Comment managie.ma traite vos données personnelles.',
    },
    terms: {
      title: 'Conditions d’utilisation — managie.ma',
      description: 'Conditions d’utilisation de l’application et du site managie.ma.',
    },
    notFound: {
      title: 'Page introuvable — managie.ma',
      description: 'Cette page n’existe pas.',
    },
  },

  nav: {
    home: 'Accueil',
    tools: 'Outils',
    pricing: 'Tarifs',
    about: 'À propos',
    contact: 'Contact',
    demo: 'Ouvrir la démo',
    openMenu: 'Ouvrir le menu',
    closeMenu: 'Fermer le menu',
    language: 'Langue',
    main: 'Navigation principale',
    mobile: 'Navigation mobile',
  },

  common: {
    skip: 'Aller au contenu',
    learnMore: 'En savoir plus',
    backToTools: 'Retour aux outils',
    sampleData: 'Données d’exemple',
    demoNote: 'La démo s’ouvre dans votre navigateur, sans installation.',
    email: 'contact@managie.ma',
    whatsapp: '[PLACEHOLDER: numéro WhatsApp]',
    loading: 'Chargement…',
    required: 'Ce champ est obligatoire.',
    invalidEmail: 'Saisissez une adresse e-mail valide.',
    invalidMessage: 'Saisissez un message d’au moins 10 caractères.',
    formSent: 'Votre logiciel de messagerie va s’ouvrir avec votre message.',
    formError: 'Corrigez les champs signalés avant d’envoyer votre message.',
    errorSummary: 'Le formulaire contient des erreurs.',
    toolIcons: 'Icônes',
    monthly: 'Mensuel',
    annual: 'Annuel',
  },

  home: {
    overline: 'Gestion de stock pour les commerces marocains',
    title: 'Sachez ce que vous avez en stock. Vendez sans rupture.',
    lead: 'managie.ma réunit votre stock, vos ventes, vos factures et vos fournisseurs dans un seul tableau de bord, pensé pour les commerces au Maroc.',
    ctaPrimary: 'Ouvrir la démo',
    ctaSecondary: 'Découvrir les outils',
    trust: ['Sans installation', 'Sans carte bancaire', 'Français · العربية · English'],
    mockup: {
      title: 'Tableau de bord',
      sidebar: ['Accueil', 'Stock', 'Ventes', 'Clients'],
      stockValue: 'Valeur du stock',
      salesToday: 'Ventes du jour',
      alerts: 'Alertes de stock',
      alertsHint: 'À réapprovisionner',
      tableTitle: 'Articles sous le seuil',
      colItem: 'Article',
      colQty: 'Stock',
      colMin: 'Seuil',
      colStatus: 'Statut',
      statusLow: 'À commander',
      statusOk: 'OK',
      total: 'Total',
      type: 'Type',
      city: 'Ville',
      chartTitle: 'Meilleures ventes',
      invoicesTitle: 'Factures récentes',
      invoices: { paid: 'Payée', pending: 'En attente', late: 'En retard' },
      contactsTitle: 'Clients et fournisseurs',
      contacts: { client: 'Client', supplier: 'Fournisseur' },
    },
    toolsOverline: 'Les outils',
    toolsTitle: 'Quatre outils, un seul écran',
    toolsLead:
      'Tout ce qu’il faut pour tenir votre stock et suivre vos ventes, sans tableurs éparpillés.',
    howOverline: 'Comment ça marche',
    howTitle: 'Opérationnel en trois étapes',
    howLead: 'De votre premier produit à votre première décision, tout tient en trois gestes.',
    steps: [
      {
        title: 'Créez votre catalogue',
        text: 'Ajoutez vos produits, leurs prix et vos fournisseurs.',
      },
      { title: 'Vendez et suivez', text: 'Chaque vente et chaque mouvement met le stock à jour.' },
      {
        title: 'Décidez avec les rapports',
        text: 'Repérez les ruptures et les meilleures ventes, puis commandez au bon moment.',
      },
    ],
    deep: [
      {
        tool: 'stock' as ToolSlug,
        overline: 'Stock',
        title: 'Vos alertes arrivent avant la rupture.',
        lead: 'Chaque article a son seuil. Quand le stock passe en dessous, l’article remonte en tête de liste avec la quantité à commander.',
        bullets: [
          'Un seuil par article, réglé en quelques secondes.',
          'Les articles bas remontent en premier sur le tableau de bord.',
          'La valeur de votre stock reste à jour, du comptoir à la réserve.',
        ],
        link: 'Voir l’outil Stock',
      },
      {
        tool: 'sales' as ToolSlug,
        overline: 'Ventes et factures',
        title: 'Des ventes aux factures, sans ressaisie.',
        lead: 'Enregistrez une vente, et retrouvez-la dans vos factures et vos rapports. Vous savez toujours ce qui est payé et ce qui reste en attente.',
        bullets: [
          'Une vente enregistrée en quelques secondes.',
          'Factures payées, en attente ou en retard, au même endroit.',
          'Chaque client et chaque fournisseur garde son historique.',
        ],
        link: 'Voir l’outil Ventes et factures',
      },
    ],
    pricingOverline: 'Tarifs',
    pricingTitle: 'Des prix simples, en dirhams',
    pricingLead:
      'Commencez gratuitement. Passez à l’offre supérieure quand votre commerce grandit.',
    pricingLink: 'Comparer les offres en détail',
    faqOverline: 'Questions fréquentes',
    faqTitle: 'Ce que vous voulez savoir',
    faq: [
      {
        q: 'Qu’est-ce que managie.ma ?',
        a: 'managie.ma est une application de gestion de stock et de ventes pour les commerces au Maroc. Elle réunit le stock, les ventes, les factures, les clients et les fournisseurs dans un seul tableau de bord.',
      },
      {
        q: 'À qui s’adresse managie.ma ?',
        a: 'Aux boutiques, épiceries, grossistes et autres commerces qui veulent suivre leur stock et leurs ventes sans tableur.',
      },
      {
        q: 'Comment commencer ?',
        a: 'Ouvrez la démo, ajoutez vos produits et leurs fournisseurs, puis enregistrez votre première vente. La démo fonctionne dans votre navigateur, sans installation.',
      },
      {
        q: 'Dans quelles langues l’application est-elle disponible ?',
        a: 'L’interface existe en français, en arabe et en anglais. La version arabe s’affiche de droite à gauche.',
      },
      {
        q: 'Combien coûte managie.ma ?',
        a: 'L’offre Essentiel est gratuite. L’offre Pro coûte 299 DH par mois et l’offre Business 799 DH par mois. Tous les prix sont en dirhams marocains.',
      },
      {
        q: 'Où sont stockées mes données ?',
        a: 'Les données de l’application sont enregistrées dans Supabase, une base de données PostgreSQL. [PLACEHOLDER: hébergement, chiffrement et mesures de sécurité]',
      },
      {
        q: 'Comment obtenir de l’aide ?',
        a: 'Écrivez-nous à contact@managie.ma ou par WhatsApp au [PLACEHOLDER: numéro WhatsApp].',
      },
      {
        q: 'Puis-je annuler mon abonnement ?',
        a: '[PLACEHOLDER: conditions d’annulation et de remboursement]',
      },
    ],
    ctaTitle: 'Prêt à voir votre stock en clair ?',
    ctaText: 'Ouvrez la démo, ajoutez vos produits et enregistrez votre première vente.',
    ctaButton: 'Ouvrir la démo',
    ctaContact: 'Une question ? Écrivez-nous à',
  },

  toolsIndex: {
    overline: 'Les outils',
    title: 'Tous les outils de managie.ma',
    lead: 'Quatre outils qui travaillent ensemble : le stock, les ventes, les partenaires et les rapports.',
    note: 'Chaque outil fait partie de la même application. Ouvrez la démo pour les essayer avec des données d’exemple.',
  },

  toolPages: {
    stock: {
      name: 'Stock en temps réel',
      tagline: 'Suivez chaque article, sa quantité et sa valeur, du comptoir à la réserve.',
      lead: 'Sachez à tout moment ce que vous avez en rayon et en réserve, ce que cela vaut, et ce qu’il faut recommander.',
      whatTitle: 'Ce que fait l’outil Stock',
      what: 'Le stock se met à jour à chaque vente et à chaque mouvement. Vous voyez la quantité et la valeur de chaque article, et les seuils vous signalent ce qui manque.',
      bullets: [
        'Quantité et valeur à jour pour chaque article.',
        'Alertes de seuil avant la rupture.',
        'Mouvements de stock enregistrés au même endroit.',
      ],
      howTitle: 'Comment l’utiliser',
      steps: [
        {
          title: 'Ajoutez vos produits',
          text: 'Nom, prix, quantité et fournisseur : votre catalogue est prêt en quelques minutes.',
        },
        {
          title: 'Fixez vos seuils',
          text: 'Pour chaque article, indiquez la quantité en dessous de laquelle il faut commander.',
        },
        {
          title: 'Suivez au quotidien',
          text: 'Le tableau de bord affiche les articles bas et la valeur de votre stock.',
        },
      ],
      relatedTitle: 'Outils liés',
      cta: 'Ouvrir la démo',
    } satisfies ToolCopy,
    sales: {
      name: 'Ventes et factures',
      tagline:
        'Enregistrez vos ventes et sachez quelles factures sont payées, en attente ou en retard.',
      lead: 'Chaque vente met votre stock à jour et rejoint vos factures. Vous savez ce qui est encaissé et ce qui reste à suivre.',
      whatTitle: 'Ce que fait l’outil Ventes et factures',
      what: 'Enregistrez une vente en quelques secondes. La facture suit, avec son statut : payée, en attente ou en retard.',
      bullets: [
        'Ventes enregistrées en quelques secondes.',
        'Statut de chaque facture : payée, en attente ou en retard.',
        'Le stock se met à jour à chaque vente.',
      ],
      howTitle: 'Comment l’utiliser',
      steps: [
        {
          title: 'Enregistrez la vente',
          text: 'Choisissez les articles et la quantité. Le total se calcule tout seul.',
        },
        {
          title: 'Suivez la facture',
          text: 'Payée, en attente ou en retard : chaque facture affiche son statut.',
        },
        {
          title: 'Retrouvez l’historique',
          text: 'Chaque vente reste liée au client et à l’article vendu.',
        },
      ],
      relatedTitle: 'Outils liés',
      cta: 'Ouvrir la démo',
    } satisfies ToolCopy,
    customers: {
      name: 'Clients et fournisseurs',
      tagline: 'Gardez les coordonnées de vos partenaires et l’historique de leurs commandes.',
      lead: 'Un répertoire unique pour vos clients et vos fournisseurs, avec l’historique de ce que vous avez vendu ou commandé.',
      whatTitle: 'Ce que fait l’outil Clients et fournisseurs',
      what: 'Fini les numéros éparpillés. Chaque client et chaque fournisseur a sa fiche, liée à vos ventes et à votre stock.',
      bullets: [
        'Une fiche par client et par fournisseur.',
        'Historique des ventes et des commandes.',
        'Coordonnées prêtes à retrouver en un clic.',
      ],
      howTitle: 'Comment l’utiliser',
      steps: [
        {
          title: 'Ajoutez un contact',
          text: 'Nom, téléphone, e-mail et type : client ou fournisseur.',
        },
        {
          title: 'Liez vos opérations',
          text: 'Associez ventes et produits à la bonne fiche.',
        },
        {
          title: 'Retrouvez l’historique',
          text: 'Consultez ce que chaque partenaire a acheté ou fourni.',
        },
      ],
      relatedTitle: 'Outils liés',
      cta: 'Ouvrir la démo',
    } satisfies ToolCopy,
    reports: {
      name: 'Rapports clairs',
      tagline:
        'Repérez vos meilleures ventes, la valeur de votre stock et les articles à commander.',
      lead: 'Un tableau de bord qui répond aux questions du quotidien : qu’est-ce qui se vend, qu’est-ce qui manque, combien vaut mon stock ?',
      whatTitle: 'Ce que fait l’outil Rapports',
      what: 'Les rapports rassemblent la valeur du stock, les alertes de seuil et les meilleures ventes sur un seul écran.',
      bullets: [
        'Valeur du stock en un coup d’œil.',
        'Classement de vos meilleures ventes.',
        'Articles bas à recommander en priorité.',
      ],
      howTitle: 'Comment l’utiliser',
      steps: [
        {
          title: 'Vendez et enregistrez',
          text: 'Les chiffres se remplissent à partir de vos ventes et de vos mouvements de stock.',
        },
        {
          title: 'Ouvrez le tableau de bord',
          text: 'Valeur du stock, alertes et meilleures ventes au même endroit.',
        },
        {
          title: 'Agissez au bon moment',
          text: 'Commandez les articles bas et concentrez vos achats sur ce qui se vend.',
        },
      ],
      relatedTitle: 'Outils liés',
      cta: 'Ouvrir la démo',
    } satisfies ToolCopy,
  } as Record<ToolSlug, ToolCopy>,

  plans: {
    featuredBadge: 'Le plus choisi',
    items: {
      essentiel: {
        name: 'Essentiel',
        text: 'Pour démarrer avec une seule boutique.',
        features: ['1 boutique', '50 produits', '1 utilisateur', 'Alertes de stock'],
        cta: 'Commencer gratuitement',
      },
      pro: {
        name: 'Pro',
        text: 'Pour les commerces qui veulent aller plus vite.',
        features: [
          '3 boutiques',
          'Produits illimités',
          '5 utilisateurs',
          'Ventes, factures et rapports',
          'Support par WhatsApp',
        ],
        cta: 'Essayer Pro',
      },
      business: {
        name: 'Business',
        text: 'Pour les enseignes avec plusieurs points de vente.',
        features: [
          'Boutiques illimitées',
          'Utilisateurs illimités',
          'Export comptable',
          'Formation de l’équipe',
          'Accompagnement dédié',
        ],
        cta: 'Choisir Business',
      },
    } satisfies Record<PlanId, PlanCopy>,
  },

  billing: {
    monthly: 'Mensuel',
    annual: 'Annuel',
    perMonth: 'DH / mois',
    annualPlaceholder: '[PLACEHOLDER: prix annuel]',
    note: 'Prix par mois, en dirhams marocains (DH). [PLACEHOLDER: conditions d’engagement]',
  },

  pricing: {
    overline: 'Tarifs',
    featureLabel: 'Fonction',
    title: 'Des prix simples, en dirhams',
    lead: 'Un palier gratuit pour démarrer, deux offres pour grandir. Tous les prix sont en dirhams marocains (DH).',
    compareTitle: 'Comparer les offres',
    compareRows: [
      { label: 'Boutiques', values: ['1', '3', 'Illimitées'] },
      { label: 'Produits', values: ['50', 'Illimités', 'Illimités'] },
      { label: 'Utilisateurs', values: ['1', '5', 'Illimités'] },
    ],
    compareNote: 'Chaque offre détaille ses fonctions ci-dessus.',
    notesTitle: 'Questions sur la facturation',
    notes: [
      { q: 'Comment payer ?', a: '[PLACEHOLDER: moyens de paiement acceptés]' },
      {
        q: 'Peut-on payer à l’année ?',
        a: '[PLACEHOLDER: tarifs et conditions du paiement annuel]',
      },
      { q: 'Comment annuler ?', a: '[PLACEHOLDER: conditions d’annulation et de remboursement]' },
      {
        q: 'La TVA est-elle incluse ?',
        a: '[PLACEHOLDER: mentions TVA et facturation]',
      },
    ],
    ctaTitle: 'Pas sûr de l’offre qu’il vous faut ?',
    ctaText: 'Écrivez-nous à contact@managie.ma. Nous vous aidons à choisir.',
    ctaButton: 'Nous contacter',
  },

  about: {
    overline: 'À propos',
    title: 'Un outil clair pour les commerces marocains.',
    lead: 'managie.ma est une application de gestion de stock et de ventes conçue pour les boutiques, épiceries, grossistes et enseignes au Maroc.',
    whatTitle: 'Ce que nous construisons',
    what: 'Une application qui réunit le stock, les ventes, les factures, les clients et les fournisseurs dans un seul tableau de bord. L’interface est disponible en français, en arabe et en anglais.',
    principlesTitle: 'Trois principes',
    principles: [
      {
        title: 'Simple',
        text: 'Un commerce doit pouvoir s’en servir sans formation longue. Chaque écran va à l’essentiel.',
      },
      {
        title: 'Précis',
        text: 'Des quantités justes, une valeur de stock fiable, des seuils clairs. Vous décidez sur des chiffres à jour.',
      },
      {
        title: 'Adapté au Maroc',
        text: 'Des prix en dirhams et une interface arabe de droite à gauche, à côté du français et de l’anglais.',
      },
    ],
    infoTitle: 'Informations sur l’entreprise',
    info: [
      { label: 'Raison sociale', value: '[PLACEHOLDER: raison sociale]' },
      { label: 'RC', value: '[PLACEHOLDER: numéro RC]' },
      { label: 'ICE', value: '[PLACEHOLDER: numéro ICE]' },
      { label: 'Siège', value: 'Casablanca, Maroc' },
      { label: 'Contact', value: 'contact@managie.ma' },
    ],
    ctaTitle: 'Voir l’application en action',
    ctaText: 'La démo s’ouvre directement dans votre navigateur, avec des données d’exemple.',
    ctaButton: 'Ouvrir la démo',
  },

  contact: {
    overline: 'Contact',
    title: 'Parlons de votre commerce.',
    lead: 'Une question sur l’application, les tarifs ou la mise en place ? Écrivez-nous ou envoyez-nous un message.',
    emailLabel: 'E-mail',
    whatsappLabel: 'WhatsApp',
    locationLabel: 'Localisation',
    location: 'Casablanca, Maroc',
    hoursLabel: 'Délai de réponse',
    hours: '[PLACEHOLDER: délai de réponse]',
    formTitle: 'Envoyer un message',
    name: 'Nom',
    namePlaceholder: 'Votre nom',
    email: 'E-mail',
    emailPlaceholder: 'vous@exemple.ma',
    message: 'Message',
    messagePlaceholder: 'Décrivez votre commerce et votre besoin.',
    submit: 'Envoyer le message',
    submitting: 'Ouverture de votre messagerie…',
    privacyNote: 'Vos informations servent uniquement à répondre à votre message.',
    mailSubject: 'Message depuis managie.ma',
    mailIntro: 'Nom',
    mailOnly:
      'Ce formulaire ouvre votre application e-mail. Aucun message n’est stocké sur nos serveurs.',
    rateLimited: 'Trop de tentatives. Réessayez dans quelques minutes.',
    honeypot: 'Ne remplissez pas ce champ',
    serverError:
      'Impossible de préparer le message pour le moment. Écrivez-nous directement à contact@managie.ma.',
  },

  legal: {
    privacy: {
      overline: 'Légal',
      title: 'Politique de confidentialité',
      intro:
        'Cette page décrit comment managie.ma traite vos données personnelles. [PLACEHOLDER: texte juridique validé]',
      sections: [
        {
          title: 'Données collectées',
          body: '[PLACEHOLDER: données collectées, finalités et bases légales]',
        },
        {
          title: 'Stockage et sécurité',
          body: 'Les données de l’application sont enregistrées dans Supabase. [PLACEHOLDER: hébergement, durée de conservation et mesures de sécurité]',
        },
        {
          title: 'Cookies et mesure d’audience',
          body: 'Ce site n’utilise aucun outil de suivi publicitaire. [PLACEHOLDER: cookies utilisés et outil de mesure d’audience]',
        },
        {
          title: 'Vos droits',
          body: '[PLACEHOLDER: droits d’accès, de rectification et de suppression, et contact pour les exercer]',
        },
        {
          title: 'Contact',
          body: 'Pour toute question, écrivez à contact@managie.ma.',
        },
      ],
    } satisfies LegalCopy,
    terms: {
      overline: 'Légal',
      title: 'Conditions d’utilisation',
      intro: '[PLACEHOLDER: texte juridique des conditions d’utilisation]',
      sections: [
        { title: 'Objet', body: '[PLACEHOLDER: objet et champ d’application des conditions]' },
        {
          title: 'Comptes et accès',
          body: '[PLACEHOLDER: création de compte, accès et responsabilité]',
        },
        {
          title: 'Abonnements et paiement',
          body: 'Les offres et leurs prix mensuels sont indiqués sur la page Tarifs. [PLACEHOLDER: conditions de paiement, renouvellement et résiliation]',
        },
        {
          title: 'Responsabilités',
          body: '[PLACEHOLDER: responsabilités de l’éditeur et de l’utilisateur]',
        },
        {
          title: 'Droit applicable',
          body: '[PLACEHOLDER: droit applicable et juridiction compétente]',
        },
      ],
    } satisfies LegalCopy,
  },

  notFound: {
    overline: 'Erreur 404',
    title: 'Cette page n’existe pas.',
    text: 'Le lien est peut-être ancien, ou l’adresse contient une erreur. Retournez à l’accueil ou découvrez les outils.',
    home: 'Retour à l’accueil',
    tools: 'Voir les outils',
  },

  footer: {
    desc: 'managie.ma aide les commerces marocains à suivre leur stock, leurs ventes et leurs factures depuis un tableau de bord simple et rapide.',
    productTitle: 'Produit',
    companyTitle: 'Entreprise',
    legalTitle: 'Légal',
    contactTitle: 'Contact',
    how: 'Comment ça marche',
    demo: 'Ouvrir la démo',
    privacy: 'Confidentialité',
    terms: 'Conditions d’utilisation',
    socialLabel: 'Réseaux sociaux',
    social: ['[PLACEHOLDER: URL LinkedIn]', '[PLACEHOLDER: URL Instagram]'],
    copyright: '© {year} managie.ma. Tous droits réservés.',
    location: 'Casablanca, Maroc',
    language: 'Langue',
  },
}

export default fr
