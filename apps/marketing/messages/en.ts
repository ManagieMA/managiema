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
    notices: {
      title: 'Legal notices — managie.ma',
      description: 'Legal information for the managie.ma website.',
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
    whatsapp: '',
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
    trust: ['No installation', 'No bank card', 'Alerts before stock runs out'],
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
        a: 'Your business data is stored on our servers in a PostgreSQL database, linked to your account and your business. Each business has its own isolated space. You can export your data as JSON and CSV from the app. The demo uses a shared space that resets every day.',
      },
      {
        q: 'How do I get help?',
        a: 'Write to contact@managie.ma.',
      },
      {
        q: 'Can I cancel my subscription?',
        a: 'Online payment is not active yet and no automatic charge is made. Write to contact@managie.ma with any question about the plans.',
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
    featuredBadge: 'Pro plan',
    items: {
      essentiel: {
        name: 'Essential',
        text: 'To start with a single shop.',
        features: [
          'Stock and inventory',
          'Checkout and sales',
          'Customers and credit',
          'Invoices and credit notes',
          'Alerts and WhatsApp orders',
          'Reports and CSV/JSON exports',
          'Email support',
        ],
        cta: 'Start for free',
      },
      pro: {
        name: 'Pro',
        text: 'For shops that invoice and track customer credit.',
        features: [
          'All current features',
          'Stock, checkout and sales',
          'Invoices, credit notes and credit',
          'Alerts and WhatsApp orders',
          'Reports and CSV/JSON exports',
          'Email support',
        ],
        cta: 'Try Pro',
      },
      business: {
        name: 'Business',
        text: 'For businesses that want to grow with support.',
        features: [
          'All current features',
          'Stock, checkout and sales',
          'Invoices, credit notes and credit',
          'Alerts and WhatsApp orders',
          'Reports and CSV/JSON exports',
          'Email support',
        ],
        cta: 'Choose Business',
      },
    },
  },

  billing: {
    monthly: 'Monthly',
    annual: 'Annual',
    perMonth: 'MAD / month',
    note: 'Monthly prices in Moroccan dirhams (MAD). Online payment is not active yet. Plan-specific limits are not enforced yet: all current features are available on every plan.',
  },

  pricing: {
    overline: 'Pricing',
    featureLabel: 'Feature',
    title: 'Simple prices, in dirhams',
    lead: 'A free plan to start, two plans to grow. All prices are in Moroccan dirhams (MAD).',
    compareTitle: 'Compare plans',
    compareRows: [
      { label: 'Stock, checkout and sales', values: ['Included', 'Included', 'Included'] },
      { label: 'Customers and credit', values: ['Included', 'Included', 'Included'] },
      { label: 'Invoices and credit notes', values: ['Included', 'Included', 'Included'] },
      { label: 'Alerts and WhatsApp orders', values: ['Included', 'Included', 'Included'] },
      { label: 'Reports and CSV/JSON exports', values: ['Included', 'Included', 'Included'] },
      { label: 'Email support', values: ['Included', 'Included', 'Included'] },
    ],
    compareNote:
      'Every feature listed is available in the app on every plan. Plan-specific limits and features are not enforced yet; final terms will be published before paid plans open.',
    notesTitle: 'Billing questions',
    notes: [
      {
        q: 'How do I pay?',
        a: 'Online payment is not active yet. Write to contact@managie.ma to try managie.ma or prepare a setup.',
      },
      {
        q: 'Can I pay yearly?',
        a: 'Annual billing is not offered yet. Only monthly prices are shown.',
      },
      {
        q: 'How do I cancel?',
        a: 'No subscription is activated automatically. To stop, write to contact@managie.ma.',
      },
      {
        q: 'Is VAT included?',
        a: 'VAT and invoicing terms will be confirmed before commercial launch. Write to us for a quote.',
      },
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
      { label: 'Head office', value: 'Casablanca, Morocco' },
      { label: 'Contact', value: 'contact@managie.ma' },
      { label: 'Legal information', value: 'Company name, RC and ICE to be published before commercial launch.' },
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
    hours: '',
    formTitle: 'Send a message',
    name: 'Name',
    namePlaceholder: 'Your name',
    email: 'Email',
    emailPlaceholder: 'you@example.ma',
    message: 'Message',
    messagePlaceholder: 'Tell us about your shop and what you need.',
    submit: 'Send the message',
    submitting: 'Opening your email app…',
    privacyNote: 'Your name, email address and message are used only to prepare this message in your email app.',
    mailSubject: 'Message from managie.ma',
    mailIntro: 'Name',
    mailOnly: 'This form validates your message and then opens your email app with a ready-to-send draft. The message is not stored in our database.',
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
        'This policy explains how managie.ma handles data in the current version of the app and website. It remains a draft to be reviewed by a lawyer and completed with the publisher’s legal details before commercial launch.',
      sections: [
        {
          title: 'Account and business data',
          body: 'Creating an account requires your name, email address and a password. Your business data (products, stock, sales, customers, suppliers, invoices and settings) is stored on our servers in a PostgreSQL database and linked to your account and business. It is accessed through a hosted HTTPS API, with each business isolated from the others.',
        },
        {
          title: 'Local storage and offline mode',
          body: 'In the browser, session tokens are kept in sessionStorage (cleared when the tab closes) and preferences (language, theme, selected business) in local storage. Pending and rejected commands are queued in browser local storage or IndexedDB, or in the mobile app storage, until they sync. Clearing this local data may remove commands not sent yet.',
        },
        {
          title: 'Contact form and email',
          body: 'The contact form sends your name, email address and message to our /api/contact endpoint, which validates it and rate-limits requests, then opens your email app with a mailto link. The message is not recorded in our database by this form; it only reaches us if you send it from your email app. Hosting technical logs may contain connection data (IP address, date, user agent).',
        },
        {
          title: 'Cookies and analytics',
          body: 'The site and app use no advertising trackers and no non-essential cookies in this version.',
        },
        {
          title: 'Your rights',
          body: 'You can ask for access, correction or deletion of your data by writing to contact@managie.ma. You can also delete your account from the app Settings (the shared demo account cannot be deleted). Full procedures, including any CNDP declaration where required, will be published before commercial launch.',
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
      intro:
        'These terms cover use of the managie.ma app and website in their current version. They must be reviewed by a lawyer before commercial launch.',
      sections: [
        {
          title: 'Purpose',
          body: 'managie.ma provides a stock, sales, invoicing and customer credit tool for shops. Access requires an online account; a free demo with sample data is available.',
        },
        {
          title: 'Accounts and access',
          body: 'Creating an account requires a name, a valid email address and a password of at least 10 characters. You are responsible for keeping your credentials confidential and for use of your account. Data is stored on our servers per business and accessible from your connected devices.',
        },
        {
          title: 'Subscriptions and payment',
          body: 'Plans and monthly prices are listed on the Pricing page. Online payment is not active yet; no automatic charge is made. Final payment, renewal and termination terms will be stated before paid plans open.',
        },
        {
          title: 'Data and deletion',
          body: 'You can export your data from the app and request deletion of your account from Settings. Demo data is shared and reset automatically; it cannot be deleted manually.',
        },
        {
          title: 'Responsibilities',
          body: 'The publisher provides the app as is and does not guarantee that it is free of errors. You remain responsible for checking your accounting and tax data and for your legal obligations.',
        },
        {
          title: 'Governing law',
          body: 'Moroccan law applies. The competent courts will be stated in the version approved before commercial launch.',
        },
      ],
    },
    notices: {
      overline: 'Legal',
      title: 'Legal notices',
      intro:
        'Legal notices for the managie.ma website. Full publisher identification will be published here before commercial launch.',
      sections: [
        {
          title: 'Publisher',
          body: 'The publisher’s legal details (company name, RC, ICE) are not published yet; they will be added before commercial launch. Contact: contact@managie.ma.',
        },
        {
          title: 'Hosting',
          body: 'Hosting provider details (name, address and phone) will be published here before commercial launch.',
        },
        {
          title: 'Intellectual property',
          body: 'The managie.ma name, logos and site content are reserved to their owner.',
        },
        {
          title: 'Contact',
          body: 'contact@managie.ma',
        },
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
    notices: 'Legal notices',
    socialLabel: 'Social media',
    social: [],
    copyright: '© {year} managie.ma. All rights reserved.',
    location: 'Casablanca, Morocco',
    language: 'Language',
  },
}

export default en
