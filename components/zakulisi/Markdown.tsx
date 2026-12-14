import ReactMarkdown, { type Components } from "react-markdown";
import { slugify } from "@/lib/zakulisi/text";

/**
 * Text návodu v Markdownu. Bezpečně: HTML ve zdroji se zahodí (skipHtml), odkazy čistí
 * výchozí urlTransform (žádné javascript:), obrázky nejsou povolené (v1 jen text).
 * Nadpisy ## dostanou id podle headingsOf(), aby fungoval obsah po straně.
 */

type HastNode = { type: string; value?: string; children?: HastNode[] };
const textOf = (node: HastNode | undefined): string =>
  !node ? "" : node.type === "text" ? node.value ?? "" : (node.children ?? []).map(textOf).join("");

const ALLOWED = ["h1", "h2", "h3", "h4", "p", "a", "ul", "ol", "li", "strong", "em", "blockquote", "hr", "br", "code", "pre"];

const components: Components = {
  h1: ({ node: _node, ...props }) => <h2 {...props} />,
  h2: ({ node, ...props }) => <h2 id={slugify(textOf(node as HastNode))} {...props} />,
  a: ({ node: _node, href = "", ...props }) => {
    const external = /^https?:\/\//.test(href) && !/^https:\/\/vevit\.art(\/|$)/.test(href);
    return external ? (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props} />
    ) : (
      <a href={href} {...props} />
    );
  },
};

export default function Markdown({ source }: { source: string }) {
  return (
    <div className="zk-md">
      <ReactMarkdown skipHtml allowedElements={ALLOWED} unwrapDisallowed components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
