import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Texto con formato (Markdown) de la IA. No admite HTML: se muestra como texto, sin riesgo. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-2.5 text-[14.5px] leading-relaxed [&_h1]:text-lg [&_h1]:font-bold [&_h2]:mt-2 [&_h2]:text-[16px] [&_h2]:font-semibold [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_code]:rounded [&_code]:bg-[#f1f1f5] [&_code]:px-1 [&_table]:w-full [&_table]:text-sm [&_td]:border [&_td]:border-line [&_td]:px-2 [&_th]:border [&_th]:border-line [&_th]:px-2 [&_blockquote]:border-l-4 [&_blockquote]:border-indigo-200 [&_blockquote]:pl-3 [&_a]:text-indigo-700 [&_a]:underline">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
