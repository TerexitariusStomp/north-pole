import { GithubMark } from "@/components/github-mark";
import { t } from "@/lib/i18n";
import { SOURCE_CODE_URL } from "@/lib/source-code";

export function SourceCodeLink() {
  return (
    <a
      href={SOURCE_CODE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t.login.sourceCode}
      title={t.login.sourceCode}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-secondary-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <GithubMark aria-hidden className="size-5" />
    </a>
  );
}
