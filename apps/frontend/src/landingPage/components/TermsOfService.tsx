import { Link } from "react-router-dom";
import { Public } from "../../const";

interface PolicySection {
  id: string;
  title: string;
  body: string[];
  list?: string[];
}

interface HighlightProps {
  imgSrc: string;
  header: string;
  paragraph: string;
}

const LAST_UPDATED = "December 4, 2026";
const CONTACT_EMAIL =
  import.meta.env.VITE_LEGAL_EMAIL ?? "legal@autoestate.ai";

const highlights: HighlightProps[] = [
  {
    imgSrc: Public.icons.profileLead,
    header: "Your agency, your leads",
    paragraph: "You own your property data and the leads you collect.",
  },
  {
    imgSrc: Public.icons.chatIcon,
    header: "Follow WhatsApp rules",
    paragraph: "Message only people who agreed to hear from you.",
  },
  {
    imgSrc: Public.icons.ai,
    header: "Review the AI",
    paragraph: "The assistant is automated, so check important details.",
  },
];

const sections: PolicySection[] = [
  {
    id: "agreement",
    title: "Agreeing to these terms",
    body: [
      "By creating an account or using Auto Estate AI, you agree to these Terms of Service and our Privacy Policy. If you use the service for an agency, you confirm you have the authority to accept these terms for that agency.",
      "If you do not agree, do not use the service.",
    ],
  },
  {
    id: "service",
    title: "What Auto Estate AI does",
    body: [
      "Auto Estate AI is software that talks to your leads on WhatsApp, collects their information, qualifies their interest, and books property visits for your agency.",
      "We may add, change, or remove features. We will tell you in advance about changes that significantly affect how you use the service.",
    ],
  },
  {
    id: "accounts",
    title: "Your account",
    body: ["You are responsible for everything that happens under your account. You agree to:"],
    list: [
      "Give accurate information and keep it up to date.",
      "Keep your login details secure and not share them.",
      "Tell us right away if you suspect unauthorized access.",
      "Make sure team members you invite follow these terms.",
    ],
  },
  {
    id: "whatsapp",
    title: "WhatsApp and lead consent",
    body: [
      "You must follow the WhatsApp Business and Meta commercial policies when using the service. Meta can restrict or suspend a WhatsApp number, and we are not responsible for those decisions.",
    ],
    list: [
      "Only message people who have contacted you or agreed to be contacted.",
      "Respect opt-out requests and stop messaging those people.",
      "Do not use the service for spam, bulk unsolicited messages, or misleading offers.",
      "Follow the privacy and marketing laws that apply to your leads.",
    ],
  },
  {
    id: "ai",
    title: "Using the AI assistant",
    body: [
      "The assistant replies using your property data and your settings. AI can make mistakes, including giving wrong prices, availability, or details.",
      "You are responsible for the accuracy of the property data you upload and for reviewing leads and bookings before you rely on them. The assistant does not give legal, financial, or investment advice.",
    ],
  },
  {
    id: "acceptable-use",
    title: "What you must not do",
    body: ["You agree not to:"],
    list: [
      "Break any law or use the service for fraud or discrimination.",
      "Upload listings you have no right to advertise.",
      "Harass, threaten, or deceive leads.",
      "Reverse engineer, scrape, or resell the service.",
      "Interfere with the security or performance of the service.",
    ],
  },
  {
    id: "content",
    title: "Your data and our software",
    body: [
      "You keep ownership of your property data, lead data, and messages. You give us permission to process them only to provide the service, as described in our Privacy Policy.",
      "Auto Estate AI, including its software, design, and branding, belongs to us. These terms do not give you any ownership of it, only the right to use it while your account is active.",
    ],
  },
  {
    id: "payment",
    title: "Plans and payment",
    body: [
      "Some features may require a paid plan. Prices, billing periods, and what each plan includes are shown when you subscribe. Unless stated otherwise, plans renew automatically and fees are not refundable for the period already started.",
      "We will tell you before any price change takes effect.",
    ],
  },
  {
    id: "termination",
    title: "Ending your account",
    body: [
      "You can stop using the service and delete your account at any time. We may suspend or end your access if you break these terms, put other users at risk, or if Meta or the law requires it.",
      "After your account ends, we handle your data as described in our Privacy Policy.",
    ],
  },
  {
    id: "disclaimer",
    title: "Service availability",
    body: [
      "We work to keep the service running, but we provide it as is and as available. We do not promise it will be uninterrupted or error free, or that it will produce a specific number of leads or bookings.",
      "Parts of the service depend on third parties such as WhatsApp and AI providers, and outages on their side are outside our control.",
    ],
  },
  {
    id: "liability",
    title: "Limits on our liability",
    body: [
      "To the extent the law allows, Auto Estate AI is not liable for indirect or consequential losses, such as lost sales, lost profits, or lost leads.",
      "Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim. Nothing in these terms limits liability that cannot be limited by law.",
    ],
  },
  {
    id: "law",
    title: "Governing law",
    body: [
      "These terms are governed by the laws of Morocco. Disputes will be handled by the courts of souk sebt, unless the law where you live says otherwise.",
    ],
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: [
      "When we change these terms, we update the date at the top. For significant changes, we notify you by email or in the app before they take effect. If you keep using the service after that date, you accept the new terms.",
    ],
  },
];

// Same shared rhythm as the landing page
const sectionSpacing = "px-6 py-20 sm:py-24 lg:py-28";
const sectionTitle =
  "text-center text-2xl font-extrabold text-slate-900 sm:text-3xl";

const HighlightCard = ({ imgSrc, header, paragraph }: HighlightProps) => (
  <div className="rounded-2xl bg-white p-6 shadow-md transition-all duration-200 hover:-translate-y-1 hover:shadow-lg">
    <img src={imgSrc} alt="" className="mb-5 h-8 w-8" />
    <h3 className="mb-2 text-lg font-bold text-slate-900">{header}</h3>
    <p className="text-sm leading-6 text-slate-600">{paragraph}</p>
  </div>
);

const PolicyBlock = ({ id, title, body, list }: PolicySection) => (
  <div id={id} className="scroll-mt-24">
    <h3 className="mb-3 text-xl font-bold text-slate-900">{title}</h3>

    {body.map((text) => (
      <p key={text} className="mb-3 text-base leading-7 text-slate-600">
        {text}
      </p>
    ))}

    {list && (
      <ul className="mb-3 space-y-2">
        {list.map((item) => (
          <li
            key={item}
            className="flex items-start gap-2 text-base leading-7 text-slate-600"
          >
            <span className="mt-0.5 text-(--color-primary)">✓</span>
            {item}
          </li>
        ))}
      </ul>
    )}
  </div>
);

export const TermsOfService = () => {
  return (
    <div>
      {/* Header */}
      <section className="mx-auto flex max-w-4xl flex-col items-center px-6 pb-8 pt-16 text-center sm:px-8 sm:pt-20">
        <h1 className="mb-6 text-4xl font-extrabold leading-[1.15] tracking-[-0.02em] text-(--color-heading) sm:text-5xl">
          Terms of <span className="text-(--color-primary)">Service</span>
        </h1>

        <p className="mx-auto mb-4 max-w-xl text-base leading-[1.6] text-(--color-body) sm:text-lg">
          The rules for using Auto Estate AI to turn WhatsApp leads into booked
          visits.
        </p>

        <p className="text-sm text-(--color-muted)">
          Last updated: {LAST_UPDATED}
        </p>
      </section>

      {/* Highlights */}
      <section className="px-6 pb-20">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {highlights.map((item) => (
            <HighlightCard key={item.header} {...item} />
          ))}
        </div>
      </section>

      {/* Terms content */}
      <section className={`bg-white ${sectionSpacing}`}>
        <div className="mx-auto max-w-3xl">
          <h2 className={`mb-12 ${sectionTitle}`}>The Details</h2>

          {/* Table of contents */}
          <nav
            aria-label="Terms sections"
            className="mb-12 rounded-2xl bg-slate-50 p-6 shadow-md"
          >
            <h3 className="mb-3 text-lg font-bold text-slate-900">
              On this page
            </h3>
            <ul className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
              {sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="text-sm leading-7 text-slate-600 transition-colors duration-200 hover:text-(--color-primary)"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="#contact"
                  className="text-sm leading-7 text-slate-600 transition-colors duration-200 hover:text-(--color-primary)"
                >
                  Contact us
                </a>
              </li>
            </ul>
          </nav>

          <div className="space-y-10">
            {sections.map((s) => (
              <PolicyBlock key={s.id} {...s} />
            ))}
          </div>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className={sectionSpacing}>
        <div className="mx-auto max-w-2xl text-center">
          <h2 className={`mb-4 ${sectionTitle}`}>Questions About These Terms?</h2>

          <p className="mx-auto mb-8 max-w-xl text-base leading-[1.6] text-(--color-body) sm:text-lg">
            Email us and we will get back to you. You can also read how we
            handle data in our{" "}
            <Link
              to="/privacy-policy"
              className="font-semibold text-(--color-primary) hover:underline"
            >
              Privacy Policy
            </Link>
            .
          </p>

          <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
            <a href={`mailto:${CONTACT_EMAIL}`}>
              <button className="w-full rounded-lg bg-(--color-primary) px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-(--color-primary-hover) hover:shadow-md sm:w-auto">
                {CONTACT_EMAIL}
              </button>
            </a>

            <Link to="/">
              <button className="w-full rounded-lg border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition-all duration-200 hover:border-slate-300 hover:bg-slate-50 sm:w-auto">
                Back to Home
              </button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
