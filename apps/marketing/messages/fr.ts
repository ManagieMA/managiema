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
    notices: {
      title: 'Mentions légales — managie.ma',
      description: 'Informations légales du site managie.ma.',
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
    whatsapp: '',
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
    trust: ['Sans installation', 'Sans carte bancaire', 'Alertes avant rupture de stock'],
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
        a: 'Les données de votre commerce sont enregistrées sur nos serveurs dans une base de données PostgreSQL, rattachées à votre compte et à votre commerce. Chaque commerce dispose d’un espace isolé. Vous pouvez exporter vos données en JSON et en CSV depuis l’application. La démo utilise un espace partagé, réinitialisé chaque jour.',
      },
      {
        q: 'Comment obtenir de l’aide ?',
        a: 'Écrivez-nous à contact@managie.ma.',
      },
      {
        q: 'Puis-je annuler mon abonnement ?',
        a: 'Le paiement en ligne n’est pas encore activé et aucun prélèvement automatique n’a lieu. Écrivez à contact@managie.ma pour toute question sur les offres.',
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
    featuredBadge: 'Offre Pro',
    items: {
      essentiel: {
        name: 'Essentiel',
        text: 'Pour démarrer avec une seule boutique.',
        features: [
          'Stock et inventaire',
          'Caisse et ventes',
          'Clients et crédit',
          'Factures et avoirs',
          'Alertes et commandes WhatsApp',
          'Rapports et exports CSV/JSON',
          'Support par e-mail',
        ],
        cta: 'Commencer gratuitement',
      },
      pro: {
        name: 'Pro',
        text: 'Pour les commerces qui facturent et suivent leur crédit.',
        features: [
          'Toutes les fonctions actuelles',
          'Stock, caisse et ventes',
          'Factures, avoirs et crédit',
          'Alertes et commandes WhatsApp',
          'Rapports et exports CSV/JSON',
          'Support par e-mail',
        ],
        cta: 'Essayer Pro',
      },
      business: {
        name: 'Business',
        text: 'Pour les enseignes qui veulent accompagner leur croissance.',
        features: [
          'Toutes les fonctions actuelles',
          'Stock, caisse et ventes',
          'Factures, avoirs et crédit',
          'Alertes et commandes WhatsApp',
          'Rapports et exports CSV/JSON',
          'Support par e-mail',
        ],
        cta: 'Choisir Business',
      },
    } satisfies Record<PlanId, PlanCopy>,
  },

  billing: {
    monthly: 'Mensuel',
    annual: 'Annuel',
    perMonth: 'DH / mois',
    note: 'Prix mensuels en dirhams marocains (DH). Le paiement en ligne n’est pas encore activé. Les limites propres à chaque offre ne sont pas encore appliquées : toutes les fonctions actuelles sont disponibles sur chaque offre.',
  },

  pricing: {
    overline: 'Tarifs',
    featureLabel: 'Fonction',
    title: 'Des prix simples, en dirhams',
    lead: 'Un palier gratuit pour démarrer, deux offres pour grandir. Tous les prix sont en dirhams marocains (DH).',
    compareTitle: 'Comparer les offres',
    compareRows: [
      { label: 'Stock, caisse et ventes', values: ['Inclus', 'Inclus', 'Inclus'] },
      { label: 'Clients et crédit', values: ['Inclus', 'Inclus', 'Inclus'] },
      { label: 'Factures et avoirs', values: ['Inclus', 'Inclus', 'Inclus'] },
      { label: 'Alertes et commandes WhatsApp', values: ['Inclus', 'Inclus', 'Inclus'] },
      { label: 'Rapports et exports CSV/JSON', values: ['Inclus', 'Inclus', 'Inclus'] },
      { label: 'Support par e-mail', values: ['Inclus', 'Inclus', 'Inclus'] },
    ],
    compareNote:
      'Toutes les fonctions listées sont disponibles dans l’application pour chaque offre. Les limites et fonctions propres à chaque offre ne sont pas encore appliquées ; les conditions définitives seront publiées avant l’ouverture des offres payantes.',
    notesTitle: 'Questions sur la facturation',
    notes: [
      {
        q: 'Comment payer ?',
        a: 'Le paiement en ligne n’est pas encore activé. Écrivez à contact@managie.ma pour tester managie.ma ou préparer une mise en place.',
      },
      {
        q: 'Peut-on payer à l’année ?',
        a: 'Le paiement annuel n’est pas encore proposé. Seuls les tarifs mensuels sont affichés.',
      },
      {
        q: 'Comment annuler ?',
        a: 'Aucun abonnement n’est activé automatiquement. Pour arrêter, écrivez à contact@managie.ma.',
      },
      {
        q: 'La TVA est-elle incluse ?',
        a: 'Les conditions de TVA et de facturation seront confirmées avant l’ouverture commerciale. Écrivez-nous pour un devis.',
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
      { label: 'Siège', value: 'Casablanca, Maroc' },
      { label: 'Contact', value: 'contact@managie.ma' },
      { label: 'Informations légales', value: 'Raison sociale, RC et ICE à publier avant le lancement commercial.' },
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
    hours: '',
    formTitle: 'Envoyer un message',
    name: 'Nom',
    namePlaceholder: 'Votre nom',
    email: 'E-mail',
    emailPlaceholder: 'vous@exemple.ma',
    message: 'Message',
    messagePlaceholder: 'Décrivez votre commerce et votre besoin.',
    submit: 'Envoyer le message',
    submitting: 'Ouverture de votre messagerie…',
    privacyNote: 'Votre nom, votre e-mail et votre message servent uniquement à préparer ce message dans votre application de messagerie.',
    mailSubject: 'Message depuis managie.ma',
    mailIntro: 'Nom',
    mailOnly:
      'Ce formulaire vérifie votre message puis ouvre votre application e-mail avec un brouillon prêt à envoyer. Le message n’est pas enregistré dans notre base de données.',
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
        'Cette politique décrit comment managie.ma traite les données dans la version actuelle de l’application et du site. Elle reste à faire valider par un juriste et à compléter avec les informations légales de l’éditeur avant le lancement commercial.',
      sections: [
        {
          title: 'Compte et données du commerce',
          body: 'La création d’un compte demande votre nom, votre adresse e-mail et un mot de passe. Les données de votre commerce (produits, stock, ventes, clients, fournisseurs, factures et paramètres) sont enregistrées sur nos serveurs dans une base de données PostgreSQL et rattachées à votre compte et à votre commerce. L’accès se fait par une API hébergée en HTTPS, avec isolation des données de chaque commerce.',
        },
        {
          title: 'Stockage local et mode hors ligne',
          body: 'Dans le navigateur, les jetons de session sont gardés dans le sessionStorage (effacés à la fermeture de l’onglet) et les préférences (langue, thème, commerce sélectionné) dans le stockage local. Les commandes en attente et rejetées sont mises en file dans le stockage local ou IndexedDB du navigateur, ou dans le stockage de l’application mobile, le temps de les synchroniser. Effacer ces données locales peut supprimer les commandes non encore envoyées.',
        },
        {
          title: 'Formulaire de contact et e-mail',
          body: 'Le formulaire de contact envoie votre nom, votre adresse e-mail et votre message à notre point d’entrée /api/contact, qui vérifie la demande et limite les requêtes, puis rouvre votre application de messagerie avec un lien mailto. Le message n’est pas enregistré dans notre base par ce formulaire ; il ne nous parvient que si vous l’envoyez depuis votre messagerie. Les journaux techniques de l’hébergeur peuvent contenir des données de connexion (adresse IP, date, agent utilisateur).',
        },
        {
          title: 'Cookies et mesure d’audience',
          body: 'Le site et l’application n’utilisent aucun outil de suivi publicitaire ni cookie non essentiel dans cette version.',
        },
        {
          title: 'Vos droits',
          body: 'Vous pouvez demander l’accès, la rectification ou la suppression de vos données en écrivant à contact@managie.ma. Vous pouvez aussi supprimer votre compte depuis les paramètres de l’application (le compte de démonstration partagé ne peut pas être supprimé). Les modalités complètes, y compris la déclaration auprès de la CNDP si nécessaire, seront publiées avant le lancement commercial.',
        },
        {
          title: 'Contact',
          body: 'Pour toute question, écrivez à contact@managie.ma.',
        },
      ],
    },
    terms: {
      overline: 'Légal',
      title: 'Conditions d’utilisation',
      intro:
        'Ces conditions encadrent l’utilisation de l’application et du site managie.ma dans leur version actuelle. Elles doivent être validées par un juriste avant le lancement commercial.',
      sections: [
        {
          title: 'Objet',
          body: 'managie.ma propose un outil de gestion de stock, de ventes, de facturation et de crédit client pour les commerces. L’accès se fait par un compte en ligne ; une démonstration gratuite avec des données d’exemple est disponible.',
        },
        {
          title: 'Comptes et accès',
          body: 'La création d’un compte demande un nom, une adresse e-mail valide et un mot de passe d’au moins 10 caractères. Vous êtes responsable de la confidentialité de vos identifiants et de l’usage fait de votre compte. Les données sont conservées sur nos serveurs par commerce et accessibles depuis vos appareils connectés.',
        },
        {
          title: 'Abonnements et paiement',
          body: 'Les offres et leurs prix mensuels sont indiqués sur la page Tarifs. Le paiement en ligne n’est pas encore activé ; aucun prélèvement automatique n’a lieu. Les conditions définitives de paiement, renouvellement et résiliation seront précisées avant l’ouverture des offres payantes.',
        },
        {
          title: 'Données et suppression',
          body: 'Vous pouvez exporter vos données depuis l’application et demander la suppression de votre compte depuis les paramètres. Les données de démonstration sont partagées et réinitialisées automatiquement ; elles ne peuvent pas être supprimées manuellement.',
        },
        {
          title: 'Responsabilités',
          body: 'L’éditeur fournit l’application en l’état et ne garantit pas l’absence d’erreurs. Vous restez responsable de la vérification de vos données comptables et fiscales et de vos obligations légales.',
        },
        {
          title: 'Droit applicable',
          body: 'Le droit marocain s’applique. Les juridictions compétentes seront précisées dans la version validée avant le lancement commercial.',
        },
      ],
    },
    notices: {
      overline: 'Légal',
      title: 'Mentions légales',
      intro:
        'Mentions légales du site managie.ma. Les informations d’identification complètes de l’éditeur seront publiées ici avant le lancement commercial.',
      sections: [
        {
          title: 'Éditeur',
          body: 'Les informations légales de l’éditeur (raison sociale, RC, ICE) ne sont pas encore publiées ; elles seront ajoutées avant le lancement commercial. Contact : contact@managie.ma.',
        },
        {
          title: 'Hébergement',
          body: 'Les coordonnées de l’hébergeur (nom, adresse et téléphone) seront publiées ici avant le lancement commercial.',
        },
        {
          title: 'Propriété intellectuelle',
          body: 'Le nom managie.ma, les logos et le contenu du site sont réservés à leur titulaire.',
        },
        {
          title: 'Contact',
          body: 'contact@managie.ma',
        },
      ],
    },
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
    notices: 'Mentions légales',
    socialLabel: 'Réseaux sociaux',
    social: [] as string[],
    copyright: '© {year} managie.ma. Tous droits réservés.',
    location: 'Casablanca, Maroc',
    language: 'Langue',
  },
}

export default fr
