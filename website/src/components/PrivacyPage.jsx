import { CREATORS } from '../data/siteData.js';

const inlineLinkClass =
  'font-semibold text-[#0f1115] underline decoration-black/30 underline-offset-4 transition-colors hover:text-[#b45309] hover:decoration-[#b45309]';

function Section({ title, children }) {
  return (
    <>
      <h2 className="mt-7 mb-2 font-serif text-[22px] font-bold tracking-[-0.015em] text-[#0f1115] sm:text-[24px]">
        {title}
      </h2>
      <p className="mb-3.5 text-[15.5px] leading-[1.7] text-[#525965] sm:text-[16.5px]">
        {children}
      </p>
    </>
  );
}

export default function PrivacyPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-[780px] px-4 pt-6 pb-12 sm:px-7 sm:pt-8 sm:pb-16">
      <span className="inline-flex items-center gap-2 text-[13px] font-extrabold tracking-[0.1em] uppercase text-[#b45309]">
        UPDATED 19 DECEMBER 2026
      </span>
      <h1 className="mt-3.5 mb-4 font-serif text-[clamp(2.6rem,8vw,3.4rem)] font-bold leading-[1.08] tracking-[-0.02em] text-[#0f1115]">
        Privacy &amp; materials
      </h1>
      <p className="mb-9 text-[18px] sm:text-[19px] leading-[1.72] text-[#0f1115]">
        Made by{' '}
        <a className={inlineLinkClass} href={CREATORS[0].linkedin} target="_blank" rel="noreferrer">
          {CREATORS[0].name}
        </a>{' '}
        and{' '}
        <a className={inlineLinkClass} href={CREATORS[1].linkedin} target="_blank" rel="noreferrer">
          {CREATORS[1].name}
        </a>
        . You can visit us on LinkedIn. We built AKTU Notes as a side project to help fellow
        students. Education should be free.
      </p>

      <Section title="Zero device permissions and personal data">
        The Android app asks for zero runtime permissions to access your device data — it never
        requests access to your storage, photos, media, camera, microphone, contacts, or location,
        and explicitly blocks external storage and screen-overlay permissions in its app manifest.
        The app does not hold or collect any personal phone data.
      </Section>

      <Section title="Your account and sign-in">
        When you create an account, the service stores your name, email, authentication records and
        sessions. Email passwords are stored as hashes. Google sign-in uses OAuth and provides the
        account information needed to sign you in; your Google password is not shared with us.
        Verification and password-reset emails are delivered through Resend.
      </Section>

      <Section title="How your information is used">
        Account information is used to sign you in, verify your email, secure sessions and provide
        PDF access. Authentication may record technical information such as IP address and user
        agent. The app does not include advertising or sell personal information. Hosting and
        authentication providers process information needed to operate the service.
      </Section>

      <Section title="Downloads and reading history">
        Downloaded PDFs, reading positions and bookmarks are stored in app-private storage on your
        device, scoped to your account. Guest reading data is isolated per session and cleared before
        the next guest session starts. Signing out removes that account’s local PDFs and saved
        reading data. Signing out does not delete your server account. Removing a download deletes
        its offline PDF; reading positions and bookmarks remain until you sign out. Offline access
        requires an unexpired session; after expiry, sign in online again.
      </Section>

      <Section title="Storage and account deletion">
        The backend uses MongoDB for account and catalogue records; PDF files are stored separately
        in Google Drive / cloud document storage and streamed through the backend. Account records remain unless removed. Sessions and verification records have
        expiry rules. To request account deletion or ask about your data, email{' '}
        <a className={inlineLinkClass} href="mailto:hnkhbno@gmail.com">
          hnkhbno@gmail.com
        </a>{' '}
        from your account email address. There is currently no in-app account-deletion control.
      </Section>

      <Section title="This website and its preview">
        The landing page has no sign-in form, analytics scripts or advertising. Its interactive
        phone preview uses sample content and simulated sign-in. Do not enter personal information
        in the preview. Manrope fonts are bundled locally, while Source Serif 4 is requested via
        Google Fonts with local system serif fallbacks. Your static hosting provider may also
        maintain standard request logs.
      </Section>

      <Section title="Contributions and public credit">
        The contribution link opens your email app. If you contact us, we receive what you send,
        such as your name, material link and sharing permission. Approved contributions can earn
        points under the rules shown on the landing page. We publish your contributor name only with
        your permission. Contact us to change or remove public credit. This static website does not
        accept uploads or automatically award points.
      </Section>

      <Section title="Study materials and ownership">
        AKTU Notes is not affiliated with AKTU. The website preview uses fictional
        placeholder collection names (Multi Atmos, CodeConcept, Bitvise Learning) and original
        illustrative pages; it provides no third-party PDFs. Contributions must be original work,
        public-domain material, or shared under a licence or permission allowing redistribution.
        Paid material is accepted only when the author or rights holder authorises free
        redistribution. Rights to third-party study materials remain with their respective authors
        and owners. For corrections or removal requests, email{' '}
        <a className={inlineLinkClass} href="mailto:hnkhbno@gmail.com">
          hnkhbno@gmail.com
        </a>{' '}
        with the material’s title, your relationship to the rights holder and the requested action.
      </Section>

      <Section title="AKTU circulars and external links">
        The notification center reads a public announcement feed synced from AKTU’s official
        circulars portal and caches notices locally in a separate database without student account
        data. Official Result, Admit Card, ERP, Fee, and Syllabus links open AKTU’s own websites
        directly inside the app or your browser.
      </Section>

      <Section title="Open code and questions">
        You can inspect the app and backend code in the{' '}
        <a className={inlineLinkClass} href="https://github.com/itisansh/aktu-notes">
          public GitHub repository
        </a>
        . Security measures reduce risks but cannot guarantee absolute security. For privacy
        questions, contact{' '}
        <a className={inlineLinkClass} href="mailto:hnkhbno@gmail.com">
          hnkhbno@gmail.com
        </a>
        . This policy should be updated when the app’s data practices change.
      </Section>
    </main>
  );
}
