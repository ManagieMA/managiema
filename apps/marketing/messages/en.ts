import type fr from './fr'

const en: typeof fr = {
  meta: {
    home: {
      title: 'managie.ma — Stock and sales management for Moroccan shops',
      description:
        'managie.ma brings your stock, sales, invoices and suppliers into one dashboard, in French, Arabic and English.',
    },
    tools: {
      title: 'Tools — managie.ma',
      description:
        'Stock, sales and invoices, customers and suppliers, reports: discover the four tools of managie.ma for Moroccan shops.',
    },
    pricing: {
      title: 'Pricing — managie.ma',
      description:
        'Simple prices in dirhams: Essential is free, Pro is 299 DH per month, Business is 799 DH per month.',
    },
    about: {
      title: 'About — managie.ma',
      description: 'managie.ma is a stock and sales management app built for shops in Morocco.',
    },
    contact: {
      title: 'Contact — managie.ma',
      description: 'A question about managie.ma? Write to contact@managie.ma or send us a message.',
    },
    privacy: {
      title: 'Privacy policy — managie.ma',
      description: 'How managie.ma handles your personal data.',
    },
    terms: {
      title: 'Terms of use — managie.ma',
      description: 'Terms of use for the managie.ma app and website.',
    },
    notFound: {
      title: 'Page not found — managie.ma',
      description: 'This page does not exist.',
    },
  },

  nav: {
    home: 'Home',
    tools: 'Tools',
    pricing: 'Pricing',
    about: 'About',
    contact: 'Contact',
    demo: 'Open the demo',
    openMenu: 'Open the menu',
    closeMenu: 'Close the menu',
    language: 'Language',
    main: 'Main navigation',
    mobile: 'Mobile navigation',
  },

  common: {
    skip: 'Skip to content',
    learnMore: 'Learn more',
    backToTools: 'Back to tools',
    sampleData: 'Sample data',
    demoNote: 'The demo opens in your browser. No installation is needed.',
    email: 'contact@managie.ma',
    whatsapp: '[PLACEHOLDER: WhatsApp number]',
    loading: 'Loading…',
    required: 'This field is required.',
    invalidEmail: 'Enter a valid email address.',
    invalidMessage: 'Enter a message of at least 10 characters.',
    formSent: 'Your email app will open with your message.',
    formError: 'Fix the marked fields before you send your message.',
    errorSummary: 'The form has errors.',
    toolIcons: 'Icons',
    monthly: 'Monthly',
    annual: 'Annual',
  },

  home: {
    overline: 'Stock management for Moroccan shops',
    title: 'Know what is in stock. Sell without running out.',
    lead: 'managie.ma brings your stock, sales, invoices and suppliers into one dashboard, built for shops in Morocco.',
    ctaPrimary: 'Open the demo',
    ctaSecondary: 'Explore the tools',
    trust: ['No installation', 'No bank card', 'Français · العربية · English'],
    mockup: {
      title: 'Dashboard',
      sidebar: ['Home', 'Stock', 'Sales', 'Customers'],
      stockValue: 'Stock value',
      salesToday: 'Sales today',
      alerts: 'Stock alerts',
      alertsHint: 'To reorder',
      tableTitle: 'Items below threshold',
      colItem: 'Item',
      colQty: 'Stock',
      colMin: 'Threshold',
      colStatus: 'Status',
      statusLow: 'Reorder',
      statusOk: 'OK',
      total: 'Total',
      type: 'Type',
      city: 'City',
      chartTitle: 'Best sellers',
      invoicesTitle: 'Recent invoices',
      invoices: { paid: 'Paid', pending: 'Pending', late: 'Late' },
      contactsTitle: 'Customers and suppliers',
      contacts: { client: 'Customer', supplier: 'Supplier' },
    },
    toolsOverline: 'The tools',
    toolsTitle: 'Four tools, one screen',
    toolsLead:
      'Everything you need to run your stock and follow your sales, without scattered spreadsheets.',
    howOverline: 'How it works',
    howTitle: 'Up and running in three steps',
    howLead: 'From your first product to your first decision, it takes three moves.',
    steps: [
      {
        title: 'Build your catalogue',
        text: 'Add your products, their prices and your suppliers.',
      },
      { title: 'Sell and track', text: 'Every sale and every movement updates your stock.' },
      {
        title: 'Decide with reports',
        text: 'Spot shortages and best sellers, then reorder at the right time.',
      },
    ],
    deep: [
      {
        tool: 'stock',
        overline: 'Stock',
        title: 'Alerts reach you before you run out.',
        lead: 'Every item has its own threshold. When stock drops below it, the item moves to the top of the list with the quantity to order.',
        bullets: [
          'One threshold per item, set in seconds.',
          'Low items appear first on the dashboard.',
          'Your stock value stays current, from the counter to the storeroom.',
        ],
        link: 'See the Stock tool',
      },
      {
        tool: 'sales',
        overline: 'Sales and invoices',
        title: 'From sales to invoices, without retyping.',
        lead: 'Record a sale and find it in your invoices and reports. You always know what is paid and what is still pending.',
        bullets: [
          'A sale recorded in seconds.',
          'Paid, pending or late invoices in one place.',
          'Every customer and supplier keeps their history.',
        ],
        link: 'See the Sales and invoices tool',
      },
    ],
    pricingOverline: 'Pricing',
    pricingTitle: 'Simple prices, in dirhams',
    pricingLead: 'Start for free. Move to a higher plan when your shop grows.',
    pricingLink: 'Compare all plans',
    faqOverline: 'FAQ',
    faqTitle: 'What you want to know',
    faq: [
      {
        q: 'What is managie.ma?',
        a: 'managie.ma is a stock and sales management app for shops in Morocco. It brings stock, sales, invoices, customers and suppliers into one dashboard.',
      },
      {
        q: 'Who is managie.ma for?',
        a: 'Shops, grocery stores, wholesalers and other businesses that want to track stock and sales without spreadsheets.',
      },
      {
        q: 'How do I start?',
        a: 'Open the demo, add your products and suppliers, then record your first sale. The demo runs in your browser with no installation.',
      },
      {
        q: 'Which languages does the app support?',
        a: 'The interface is available in French, Arabic and English. The Arabic version reads right to left.',
      },
      {
        q: 'How much does managie.ma cost?',
        a: 'The Essential plan is free. Pro costs 299 DH per month and Business costs 799 DH per month. All prices are in Moroccan dirhams.',
      },
      {
        q: 'Where is my data stored?',
        a: 'App data is stored in Supabase, a PostgreSQL database. [PLACEHOLDER: hosting, encryption and security measures]',
      },
      {
        q: 'How do I get help?',
        a: 'Write to contact@managie.ma or send a WhatsApp message to [PLACEHOLDER: WhatsApp number].',
      },
      {
        q: 'Can I cancel my subscription?',
        a: '[PLACEHOLDER: cancellation and refund terms]',
      },
    ],
    ctaTitle: 'Ready to see your stock clearly?',
    ctaText: 'Open the demo, add your products and record your first sale.',
    ctaButton: 'Open the demo',
    ctaContact: 'A question? Write to us at',
  },

  toolsIndex: {
    overline: 'The tools',
    title: 'Every managie.ma tool',
    lead: 'Four tools that work together: stock, sales, partners and reports.',
    note: 'Each tool is part of the same app. Open the demo to try them with sample data.',
  },

  toolPages: {
    stock: {
      name: 'Live stock',
      tagline: 'Track every item, its quantity and its value, from the counter to the storeroom.',
      lead: 'Know at any time what you have on the shelf and in the storeroom, what it is worth, and what to reorder.',
      whatTitle: 'What the Stock tool does',
      what: 'Stock updates with every sale and every movement. You see the quantity and value of each item, and thresholds flag what is missing.',
      bullets: [
        'Quantity and value kept current for every item.',
        'Threshold alerts before you run out.',
        'Stock movements recorded in one place.',
      ],
      howTitle: 'How to use it',
      steps: [
        {
          title: 'Add your products',
          text: 'Name, price, quantity and supplier: your catalogue is ready in minutes.',
        },
        {
          title: 'Set your thresholds',
          text: 'For each item, enter the quantity below which you need to reorder.',
        },
        {
          title: 'Track day to day',
          text: 'The dashboard shows low items and the value of your stock.',
        },
      ],
      relatedTitle: 'Related tools',
      cta: 'Open the demo',
    },
    sales: {
      name: 'Sales and invoices',
      tagline: 'Record your sales and see which invoices are paid, pending or late.',
      lead: 'Every sale updates your stock and joins your invoices. You know what is collected and what still needs follow-up.',
      whatTitle: 'What the Sales and invoices tool does',
      what: 'Record a sale in seconds. The invoice follows, with its status: paid, pending or late.',
      bullets: [
        'Sales recorded in seconds.',
        'Status for every invoice: paid, pending or late.',
        'Stock updates with every sale.',
      ],
      howTitle: 'How to use it',
      steps: [
        {
          title: 'Record the sale',
          text: 'Pick the items and the quantity. The total is calculated for you.',
        },
        {
          title: 'Track the invoice',
          text: 'Paid, pending or late: each invoice shows its status.',
        },
        {
          title: 'Find the history',
          text: 'Every sale stays linked to its customer and the item sold.',
        },
      ],
      relatedTitle: 'Related tools',
      cta: 'Open the demo',
    },
    customers: {
      name: 'Customers and suppliers',
      tagline: 'Keep your partners’ contact details and the history of their orders.',
      lead: 'One address book for your customers and suppliers, with the history of what you sold or ordered.',
      whatTitle: 'What the Customers and suppliers tool does',
      what: 'No more scattered phone numbers. Every customer and supplier has a record linked to your sales and your stock.',
      bullets: [
        'One record per customer and per supplier.',
        'History of sales and orders.',
        'Contact details ready in one click.',
      ],
      howTitle: 'How to use it',
      steps: [
        {
          title: 'Add a contact',
          text: 'Name, phone, email and type: customer or supplier.',
        },
        {
          title: 'Link your operations',
          text: 'Attach sales and products to the right record.',
        },
        {
          title: 'Find the history',
          text: 'See what each partner bought or supplied.',
        },
      ],
      relatedTitle: 'Related tools',
      cta: 'Open the demo',
    },
    reports: {
      name: 'Clear reports',
      tagline: 'Spot your best sellers, the value of your stock and the items to reorder.',
      lead: 'A dashboard that answers everyday questions: what sells, what is missing, and how much my stock is worth.',
      whatTitle: 'What the Reports tool does',
      what: 'Reports bring stock value, threshold alerts and best sellers onto one screen.',
      bullets: [
        'Stock value at a glance.',
        'A ranking of your best sellers.',
        'Low items to reorder first.',
      ],
      howTitle: 'How to use it',
      steps: [
        {
          title: 'Sell and record',
          text: 'Numbers fill in from your sales and stock movements.',
        },
        {
          title: 'Open the dashboard',
          text: 'Stock value, alerts and best sellers in one place.',
        },
        {
          title: 'Act at the right time',
          text: 'Reorder low items and focus your buying on what sells.',
        },
      ],
      relatedTitle: 'Related tools',
      cta: 'Open the demo',
    },
  },

  plans: {
    featuredBadge: 'Most popular',
    items: {
      essentiel: {
        name: 'Essential',
        text: 'To start with a single shop.',
        features: ['1 shop', '50 products', '1 user', 'Stock alerts'],
        cta: 'Start for free',
      },
      pro: {
        name: 'Pro',
        text: 'For shops that want to move faster.',
        features: [
          '3 shops',
          'Unlimited products',
          '5 users',
          'Sales, invoices and reports',
          'WhatsApp support',
        ],
        cta: 'Try Pro',
      },
      business: {
        name: 'Business',
        text: 'For brands with several points of sale.',
        features: [
          'Unlimited shops',
          'Unlimited users',
          'Accounting export',
          'Team training',
          'Dedicated support',
        ],
        cta: 'Choose Business',
      },
    },
  },

  billing: {
    monthly: 'Monthly',
    annual: 'Annual',
    perMonth: 'MAD / month',
    annualPlaceholder: '[PLACEHOLDER: annual price]',
    note: 'Price per month, in Moroccan dirhams (MAD). [PLACEHOLDER: commitment terms]',
  },

  pricing: {
    overline: 'Pricing',
    featureLabel: 'Feature',
    title: 'Simple prices, in dirhams',
    lead: 'A free plan to start, two plans to grow. All prices are in Moroccan dirhams (MAD).',
    compareTitle: 'Compare plans',
    compareRows: [
      { label: 'Shops', values: ['1', '3', 'Unlimited'] },
      { label: 'Products', values: ['50', 'Unlimited', 'Unlimited'] },
      { label: 'Users', values: ['1', '5', 'Unlimited'] },
    ],
    compareNote: 'Each plan lists its features above.',
    notesTitle: 'Billing questions',
    notes: [
      { q: 'How do I pay?', a: '[PLACEHOLDER: accepted payment methods]' },
      { q: 'Can I pay yearly?', a: '[PLACEHOLDER: annual pricing and terms]' },
      { q: 'How do I cancel?', a: '[PLACEHOLDER: cancellation and refund terms]' },
      { q: 'Is VAT included?', a: '[PLACEHOLDER: VAT and invoicing details]' },
    ],
    ctaTitle: 'Not sure which plan fits?',
    ctaText: 'Write to contact@managie.ma. We help you choose.',
    ctaButton: 'Contact us',
  },

  about: {
    overline: 'About',
    title: 'A clear tool for Moroccan shops.',
    lead: 'managie.ma is a stock and sales management app designed for shops, grocery stores, wholesalers and retail chains in Morocco.',
    whatTitle: 'What we build',
    what: 'An app that brings stock, sales, invoices, customers and suppliers into one dashboard. The interface is available in French, Arabic and English.',
    principlesTitle: 'Three principles',
    principles: [
      {
        title: 'Simple',
        text: 'A shop should be able to use it without long training. Every screen keeps to what matters.',
      },
      {
        title: 'Precise',
        text: 'Accurate quantities, a reliable stock value, clear thresholds. You decide on current numbers.',
      },
      {
        title: 'Built for Morocco',
        text: 'Prices in dirhams and an Arabic interface that reads right to left, alongside French and English.',
      },
    ],
    infoTitle: 'Company information',
    info: [
      { label: 'Legal name', value: '[PLACEHOLDER: legal company name]' },
      { label: 'Trade register (RC)', value: '[PLACEHOLDER: RC number]' },
      { label: 'ICE', value: '[PLACEHOLDER: ICE number]' },
      { label: 'Head office', value: 'Casablanca, Morocco' },
      { label: 'Contact', value: 'contact@managie.ma' },
    ],
    ctaTitle: 'See the app in action',
    ctaText: 'The demo opens directly in your browser, with sample data.',
    ctaButton: 'Open the demo',
  },

  contact: {
    overline: 'Contact',
    title: 'Let’s talk about your shop.',
    lead: 'A question about the app, pricing or setup? Write to us or send us a message.',
    emailLabel: 'Email',
    whatsappLabel: 'WhatsApp',
    locationLabel: 'Location',
    location: 'Casablanca, Morocco',
    hoursLabel: 'Response time',
    hours: '[PLACEHOLDER: response time]',
    formTitle: 'Send a message',
    name: 'Name',
    namePlaceholder: 'Your name',
    email: 'Email',
    emailPlaceholder: 'you@example.ma',
    message: 'Message',
    messagePlaceholder: 'Tell us about your shop and what you need.',
    submit: 'Send the message',
    submitting: 'Opening your email app…',
    privacyNote: 'We use your details only to reply to your message.',
    mailSubject: 'Message from managie.ma',
    mailIntro: 'Name',
    mailOnly: 'This form opens your email app. No message is stored on our servers.',
    rateLimited: 'Too many attempts. Please try again in a few minutes.',
    honeypot: 'Do not fill this field',
    serverError:
      'Could not prepare the message right now. Email us directly at contact@managie.ma.',
  },

  legal: {
    privacy: {
      overline: 'Legal',
      title: 'Privacy policy',
      intro:
        'This page explains how managie.ma handles your personal data. [PLACEHOLDER: approved legal text]',
      sections: [
        {
          title: 'Data we collect',
          body: '[PLACEHOLDER: data collected, purposes and legal bases]',
        },
        {
          title: 'Storage and security',
          body: 'App data is stored in Supabase. [PLACEHOLDER: hosting, retention period and security measures]',
        },
        {
          title: 'Cookies and analytics',
          body: 'This site uses no advertising trackers. [PLACEHOLDER: cookies used and analytics tool]',
        },
        {
          title: 'Your rights',
          body: '[PLACEHOLDER: rights of access, correction and deletion, and the contact to use them]',
        },
        {
          title: 'Contact',
          body: 'For any question, write to contact@managie.ma.',
        },
      ],
    },
    terms: {
      overline: 'Legal',
      title: 'Terms of use',
      intro: '[PLACEHOLDER: legal text of the terms of use]',
      sections: [
        { title: 'Purpose', body: '[PLACEHOLDER: purpose and scope of the terms]' },
        {
          title: 'Accounts and access',
          body: '[PLACEHOLDER: account creation, access and responsibility]',
        },
        {
          title: 'Subscriptions and payment',
          body: 'Plans and their monthly prices are listed on the Pricing page. [PLACEHOLDER: payment, renewal and termination terms]',
        },
        {
          title: 'Responsibilities',
          body: '[PLACEHOLDER: responsibilities of the publisher and the user]',
        },
        { title: 'Governing law', body: '[PLACEHOLDER: governing law and competent jurisdiction]' },
      ],
    },
  },

  notFound: {
    overline: 'Error 404',
    title: 'This page does not exist.',
    text: 'The link may be old, or the address has a typo. Go back home or explore the tools.',
    home: 'Back to home',
    tools: 'See the tools',
  },

  footer: {
    desc: 'managie.ma helps Moroccan shops track their stock, sales and invoices from one simple, fast dashboard.',
    productTitle: 'Product',
    companyTitle: 'Company',
    legalTitle: 'Legal',
    contactTitle: 'Contact',
    how: 'How it works',
    demo: 'Open the demo',
    privacy: 'Privacy',
    terms: 'Terms of use',
    socialLabel: 'Social media',
    social: ['[PLACEHOLDER: LinkedIn URL]', '[PLACEHOLDER: Instagram URL]'],
    copyright: '© {year} managie.ma. All rights reserved.',
    location: 'Casablanca, Morocco',
    language: 'Language',
  },
}

export default en
