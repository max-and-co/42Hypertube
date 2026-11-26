import NextLink from "next/link";
import type { ComponentProps } from "react";

// Next prefetches every link that scrolls into view. When the visitor leaves
// the page before a prefetch ends, the browser aborts it and Next prints
// "Failed to fetch RSC payload" as a console error (Firefox also warns about
// the aborted script). The subject forbids any console error (V.1), so pages
// are fetched when a link is followed, not before.
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
