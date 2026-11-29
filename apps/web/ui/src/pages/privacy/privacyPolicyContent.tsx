const supportEmail = "quiescent.support@gmail.com";

export const policySections = [
  {
    id: "what-we-collect",
    title: "What we collect",
    content: (
      <>
        <p>Quiescent collects:</p>
        <ul>
          <li><strong>Your email address and password</strong> to create your account and sign you in. We store a hash of your password. We also store your display name and profile photo if you provide them.</li>
          <li><strong>The title and link of articles you save</strong>, plus article text when it is provided.</li>
          {/* <li><strong>Where you stopped reading</strong>, so each item opens where you left off.</li>
          <li><strong>How you use Quiescent, to improve it</strong>: events such as "article saved" or "item opened", with IDs, counts, durations and the website's domain. These events never contain the text of what you read, highlight or write.</li> */}
        </ul>
      </>
    ),
  },
  {
    id: "extension",
    title: "What the extension reads",
    content: <p>When you open the Quiescent extension, it reads the title and URL of the active tab. If you're signed in, it sends the URL to check whether the page is already in your library. When you save the page, it sends its title and URL to add it to your library.</p>,
  },
  {
    id: "how-we-use-data",
    title: "How we use it",
    content: <p>We use this information to run your account, manage your profile, and keep track of the articles you save.</p>,
  },
  {
    id: "sharing",
    title: "Who we share it with",
    content: <p><strong>We never sell your data</strong>, and we don't use it for advertising. We share it only with service providers that help us run Quiescent (such as hosting and profile photo storage), under contracts that let them use it only for that, or when the law requires it.</p>,
  },
  {
    id: "deletion",
    title: "Keeping it and deleting it",
    content: <p>We keep your data while you have an account. Signing out removes your session from that computer; your library is kept. To delete your account and everything in it, email <a href={`mailto:${supportEmail}`}>{supportEmail}</a>. We delete it, or remove anything that identifies you, within 30 days.</p>,
  },
  {
    id: "security",
    title: "Security",
    content: <p>Your data is encrypted in transit. Access inside Quiescent is limited to the people who need it to run the service.</p>,
  },
  {
    id: "policy-changes",
    title: "Changes to this policy",
    content: <p>If we change what we collect or how we use it, we'll publish the updated policy with a new date.</p>,
  },
  {
    id: "contact",
    title: "Contact",
    content: <p>Questions about your data: <a href={`mailto:${supportEmail}`}>{supportEmail}</a></p>,
  },
];

export const policyIntroduction = (
  <>
    <p className="privacy-date">Effective <time dateTime="2026-11-18">November 18, 2026</time></p>
    <p>Quiescent is a reading app: a website (quiescent.app) and a Chrome extension that save articles to your library so you can read them later. This policy explains what we collect, why, and the choices you have.</p>
  </>
);
