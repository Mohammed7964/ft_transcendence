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
const CONTACT_EMAIL = import.meta.env.VITE_PRIVACY_EMAIL ?? "privacy@autoestate.ai";

const highlights: HighlightProps[] = [
  {
    imgSrc: Public.icons.chatIcon,
    header: "Only what we need",
    paragraph: "We collect the data required to run your account and qualify leads.",
  },
  {
    imgSrc: Public.icons.ai,
    header: "No selling of data",
    paragraph: "We never sell personal data from agencies or their leads.",
  },
  {
    imgSrc: Public.icons.tasks,
    header: "You stay in control",
    paragraph: "Access, correct, export, or delete your data whenever you want.",
  },
];

const sections: PolicySection[] = [
  {
    id: "roles",
    title: "Who is responsible for your data",
    body: [
      "Auto Estate AI provides software that lets real estate agencies talk to leads on WhatsApp. For agency account data, we are the data controller.",
      "For lead data collected through your WhatsApp conversations, your agency is the controller and Auto Estate AI processes it on your agency's behalf and on its instructions.",
    ],
  },
  {
    id: "collect",
    title: "What we collect",
    body: ["Depending on how you use Auto Estate AI, we collect:"],
    list: [
      "Account data: name, email, profile photo, agency name, and your role on the team.",
      "Lead data: WhatsApp phone number, name, messages, budget, property preferences, and visit availability.",
      "Property data: listings, prices, photos, and documents your agency uploads.",
      "Booking data: visit dates, times, and status.",
      "Usage data: pages viewed, device type, browser, and IP address.",
    ],
  },
  {
    id: "use",
    title: "How we use it",
    body: ["We use your data to:"],
    list: [
      "Run the WhatsApp assistant and reply to leads on your behalf.",
      "Qualify leads and book property visits automatically.",
      "Send follow-ups you have enabled.",
      "Secure accounts and prevent abuse.",
      "Improve reliability and features of the product.",
    ],
  },
  {
    id: "ai",
    title: "How the AI uses messages",
    body: [
      "Lead messages and your property data are sent to our AI providers to generate replies and qualify leads. We only send what is needed for that task.",
      "We do not use your leads' conversations to train public AI models. Leads are told they are chatting with an automated assistant.",
    ],
  },
  {
    id: "google",
    title: "Signing in with Google",
    body: [
      "If you sign in with Google, we receive your name, email address, and profile picture. We never see your Google password and we do not access your Gmail, Drive, or contacts.",
      "If you cancel on Google's consent screen, no account is created and nothing is stored.",
    ],
  },
  {
    id: "share",
    title: "Who we share it with",
    body: ["We share data only with:"],
    list: [
      "Meta, through the WhatsApp Business Platform, to send and receive messages.",
      "AI, hosting, email, and storage providers that process data for us under contract.",
      "Authorities, when the law requires it.",
      "A future buyer of our business, with notice to you first.",
    ],
  },
  {
    id: "retention",
    title: "How long we keep it",
    body: [
      "We keep account and lead data while your agency account is active. After you delete your account, we remove personal data within 30 days, except records we must keep for legal or fraud-prevention reasons.",
    ],
  },
  {
    id: "security",
    title: "Security",
    body: [
      "Data is encrypted in transit, passwords are hashed, and access is limited by team role. No system is perfectly secure, so contact us right away if you suspect unauthorized access.",
    ],
  },
  {
    id: "rights",
    title: "Your rights",
    body: ["You can ask us to:"],
    list: [
      "Give you a copy of your data.",
      "Correct data that is wrong.",
      "Delete your account and personal data.",
      "Stop certain uses, such as automated follow-ups.",
    ],
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: [
      "When we change this policy, we update the date at the top. For significant changes, we notify you by email or in the app before they take effect.",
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

export const PrivacyPolicy = () => {
  return (
    <div>
      {/* Header */}
      <section className="mx-auto flex max-w-4xl flex-col items-center px-6 pb-8 pt-16 text-center sm:px-8 sm:pt-20">
        <h1 className="mb-6 text-4xl font-extrabold leading-[1.15] tracking-[-0.02em] text-(--color-heading) sm:text-5xl">
          Privacy <span className="text-(--color-primary)">Policy</span>
        </h1>

        <p className="mx-auto mb-4 max-w-xl text-base leading-[1.6] text-(--color-body) sm:text-lg">
          How Auto Estate AI collects, uses, and protects data for agencies and
          their leads.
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

      {/* Policy content */}
      <section className={`bg-white ${sectionSpacing}`}>
        <div className="mx-auto max-w-3xl">
          <h2 className={`mb-12 ${sectionTitle}`}>The Details</h2>

          {/* Table of contents */}
          <nav
            aria-label="Policy sections"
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
          <h2 className={`mb-4 ${sectionTitle}`}>Questions About Your Data?</h2>

          <p className="mx-auto mb-8 max-w-xl text-base leading-[1.6] text-(--color-body) sm:text-lg">
            Email us and we will reply within 30 days.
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
