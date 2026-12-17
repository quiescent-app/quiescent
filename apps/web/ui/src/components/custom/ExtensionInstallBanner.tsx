import { ArrowUpRight, BookmarkPlus } from "lucide-react";

import { chromeStoreUrl } from "@/utils/chromeWebStore";

export function ExtensionInstallBanner() {
  return (
    <section className="extension-banner" aria-labelledby="extension-banner-title">
      <div className="extension-banner__icon" aria-hidden="true">
        <BookmarkPlus size={21} strokeWidth={1.6} />
      </div>
      <div className="extension-banner__copy">
        <h2 id="extension-banner-title">Save articles from Chrome</h2>
        <p>Install the Quiescent extension, then click Save on an article to add it here.</p>
      </div>
      <div className="extension-banner__actions">
        <a className="extension-banner__button" href={chromeStoreUrl} target="_blank" rel="noopener noreferrer">
          Add to Chrome
          <ArrowUpRight size={16} aria-hidden="true" />
          <span className="sr-only"> (opens the Chrome Web Store in a new tab)</span>
        </a>
        <p>
          Already installed? <button type="button" aria-label="Refresh this page" onClick={() => window.location.reload()}>Refresh</button>
        </p>
      </div>
    </section>
  );
}
