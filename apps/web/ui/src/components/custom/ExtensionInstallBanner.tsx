import { Download, Puzzle } from "lucide-react";

import { chromeStoreUrl } from "@/utils/chromeWebStore";

export function ExtensionInstallBanner() {
  return (
    <section className="extension-banner" aria-labelledby="extension-banner-title">
      <div className="extension-banner__icon" aria-hidden="true">
        <Puzzle size={30} strokeWidth={1.8} />
      </div>
      <div className="extension-banner__copy">
        <p className="extension-banner__eyebrow">Final step to use Quiescent</p>
        <h2 id="extension-banner-title">Install the extension to start saving</h2>
        <p>Quiescent saves what you read through its Chrome extension. Add it once, then click Save on any article to send it here.</p>
      </div>
      <div className="extension-banner__actions">
        <a className="extension-banner__button" href={chromeStoreUrl} target="_blank" rel="noopener noreferrer">
          <Download size={20} strokeWidth={2.2} aria-hidden="true" />
          Add to Chrome, it’s free
          <span className="sr-only"> (opens the Chrome Web Store in a new tab)</span>
        </a>
        <p>
          Already added? <button type="button" onClick={() => window.location.reload()}>Refresh this page</button>
        </p>
      </div>
    </section>
  );
}
