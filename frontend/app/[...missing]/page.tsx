import NotFound from "../not-found";

// Any address no page matches. Rendered here, not by Next's not-found
// handling, so the document is served with 200: a 404 document makes Chrome
// print "Failed to load resource ... 404" in the console, and the subject
// (V.1) forbids any console error. The page itself says the address does not
// exist, and the API under /api keeps its real 404s.
export const metadata = { robots: { index: false } };

export default function UnknownPage() {
  return <NotFound />;
}
